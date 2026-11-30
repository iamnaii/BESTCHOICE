import { domainAccessClient, currentDomainAccess } from '../../employee-access/access-execution-context';
import { NotFoundException, BadRequestException, GoneException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreatePODto, UpdatePODto, UpdatePaymentDto, OrderPODto, ApprovePODto } from '../dto/create-po.dto';
import { generatePONumber } from '../../../utils/sequence.util';
import { loadVatRateDecimal } from '../../../utils/vat-rate.util';
import { PoQueryService } from './po-query.service';
import { SUPPLIER_TERMS_SELECT, computePoAmounts, resolvePaymentTerms, assertPoNetNotNegative } from './po-amounts.util';
import { DepositOutcomeInput, SupplierPaymentService } from './supplier-payment.service';
import { closeDepositRejectTodos } from './po-deposit-reject-todo';

export interface ClosePOShortInput {
  /** เหตุผลที่ปิดใบ (บังคับ) — ขึ้นในประวัติของใบ */
  reason: string;
  /** ผลของมัดจำค้าง (ถ้ามี) — กติกาเดียวกับยกเลิกใบ */
  deposit?: DepositOutcomeInput;
}

/**
 * วันที่คาดรับสินค้าต้องไม่ก่อนวันที่สั่งซื้อ — compared at day granularity (UTC).
 * `orderDate` is the DTO's ISO string on create, or the Date already stored on
 * the PO for update / order. A missing expectedDate is fine (nullable column).
 */
/**
 * ก้อน 2 (คำตัดสินเจ้าของ 2026-10-05): ทุกการจ่ายเงินผู้จัดจำหน่ายผ่านปุ่ม "บันทึกการจ่าย" (SupplierPaymentService) เท่านั้น —
 * สร้าง/อนุมัติใบสั่งซื้อไม่รับยอดจ่ายอีก (เดิม 2026-09-06 อนุมัติพร้อมจ่ายได้ แต่ยอดนั้นไม่เคยลงบัญชี)
 */
export function assertNoInlinePayment(dto: { paymentStatus?: string; paidAmount?: number } | undefined) {
  if (!dto) return;
  if ((dto.paymentStatus && dto.paymentStatus !== 'UNPAID') || (dto.paidAmount ?? 0) > 0) {
    throw new BadRequestException(
      'บันทึกการจ่ายเงินผู้จัดจำหน่ายผ่านปุ่ม "บันทึกการจ่าย" ในใบสั่งซื้อหลังอนุมัติ — ไม่รับยอดจ่ายตอนสร้างหรืออนุมัติใบ',
    );
  }
}

function assertExpectedNotBeforeOrder(expectedDate: string | undefined, orderDate: string | Date) {
  if (!expectedDate) return;
  const expected = new Date(expectedDate);
  const order = new Date(orderDate);
  if (Number.isNaN(expected.getTime()) || Number.isNaN(order.getTime())) return; // @IsDateString already rejects garbage
  if (expected.toISOString().slice(0, 10) < order.toISOString().slice(0, 10)) {
    throw new BadRequestException('วันที่คาดรับสินค้าต้องไม่ก่อนวันที่สั่งซื้อ');
  }
}

/**
 * Lifecycle mutations for purchase orders: create (VAT/net Decimal math +
 * PO-number $transaction), update, approve, reject, cancel, updatePayment.
 *
 * The non-create mutations validate via this.query.findOne() — the shared
 * read-validate helper owned by PoQueryService (was this.findOne() in the
 * monolith).
 *
 * Plain class (not @Injectable) — constructed internally by the
 * PurchaseOrdersService facade.
 */
export class PoLifecycleService {
  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(
    private basePrisma: PrismaService,
    private query: PoQueryService,
    private supplierPayments: SupplierPaymentService,
  ) {}

  async create(dto: CreatePODto, userId: string, userRole?: string, shopWorkspace=false) {
    assertExpectedNotBeforeOrder(dto.expectedDate, dto.orderDate);
    assertNoInlinePayment(dto);
    // Owner decision 2026-09-06: the OWNER does not approve their own PO — it is ordered at
    // once. A BRANCH_MANAGER's PO still starts DRAFT and waits for the owner (branch spend gate).
    const ownerCreated = currentDomainAccess()?.snapshot.isOwner ?? (userRole === 'OWNER');

    // Validate supplier exists & get credit terms
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: dto.supplierId },
      select: SUPPLIER_TERMS_SELECT,
    });
    if (!supplier || supplier.deletedAt) throw new NotFoundException('ไม่พบ Supplier');

    // Money math (Decimal end-to-end, VAT only for VAT suppliers) + credit terms + bank
    // snapshot (T5-C18) — shared with directReceive() via po-amounts.util so an auto-PO
    // books exactly what a normal PO does. VAT rate: D1.1.3.1 canonical-key-first loader
    // (VAT_RATE → legacy vat_pct/vat_rate → 0.07).
    const vatRate = await loadVatRateDecimal(this.prisma);
    const amounts = computePoAmounts(dto.items, {
      supplierHasVat: supplier.hasVat,
      vatRate,
      discount: dto.discount,
      discountAfterVat: dto.discountAfterVat,
    });
    assertPoNetNotNegative(amounts);
    const { totalAmount, discount, discountAfterVat, vatAmount, netAmount } = amounts;
    const orderDateObj = new Date(dto.orderDate);
    const { dueDate, bankAccountSnapshot, bankNameSnapshot } = resolvePaymentTerms(supplier, dto.paymentMethod, orderDateObj);

    // Use transaction to prevent PO number race condition
    return this.prisma.$transaction(async (tx) => {
      const managed = currentDomainAccess();
      let company = managed?.scope.company;
      if (!managed && dto.accessBranchId) {
        const branch = await tx.branch.findFirst({
          where: {
            id: dto.accessBranchId,
            isActive: true,
            deletedAt: null,
            company: { companyCode: 'SHOP', deletedAt: null, isActive: true },
          },
        });
        const caller = await tx.user.findFirst({
          where: { id: userId, isActive: true, deletedAt: null },
          select: { role: true, branchId: true },
        });
        if (
          !branch ||
          !caller ||
          (caller.role !== 'OWNER' &&
            (caller.role !== 'BRANCH_MANAGER' || caller.branchId !== branch.id))
        )
          throw new BadRequestException('สาขาของใบสั่งซื้อไม่ถูกต้อง');
        company = 'SHOP';
      } else if(!managed && shopWorkspace) {
        const shop=await tx.companyInfo.findFirst({where:{companyCode:'SHOP',isActive:true,deletedAt:null},select:{id:true}});
        if(!shop) throw new BadRequestException('ไม่พบส่วนงาน SHOP ที่เปิดใช้งาน');
        company='SHOP';
      }
      // Generate PO number inside transaction: PO-YYYY-MM-NNN format (monthly sequence)
      const poNumber = await generatePONumber(tx);

      return tx.purchaseOrder.create({
        data: {
          ...(ownerCreated ? { approvedById: userId, orderedAt: new Date() } : {}),
          poNumber,
          ...(company ? { accessCompanyCode: company, accessBranchId: dto.accessBranchId ?? null } : {}),
          supplierId: dto.supplierId,
          orderDate: orderDateObj,
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          dueDate,
          totalAmount,
          discount,
          discountAfterVat,
          vatAmount,
          netAmount,
          notes: dto.notes,
          stockCheckRef: dto.stockCheckRef || null,
          bankAccountSnapshot,
          bankNameSnapshot,
          createdById: userId,
          status: ownerCreated ? 'ORDERED' : 'DRAFT',
          // ก้อน 2: ยอดจ่ายมาจากตารางการจ่ายเท่านั้น — ใบใหม่เริ่มที่ยังไม่จ่ายเสมอ (paymentMethod = เงื่อนไขของผู้จัดจำหน่าย ใช้คิดวันครบกำหนด)
          paymentStatus: 'UNPAID',
          paymentMethod: dto.paymentMethod || null,
          paidAmount: 0,
          paymentNotes: dto.paymentNotes || null,
          attachments: dto.attachments || [],
          items: {
            create: dto.items.map((item) => ({
              brand: item.brand || null,
              model: item.model || null,
              color: item.color || null,
              storage: item.storage || null,
              category: item.category || null,
              accessoryType: item.accessoryType || null,
              accessoryBrand: item.accessoryBrand || null,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
            })),
          },
        },
        include: {
          supplier: { select: { id: true, name: true, hasVat: true } },
          items: true,
        },
      });
    });
  }

  async update(id: string, dto: UpdatePODto) {
    const po = await this.query.findOne(id);
    if (!['DRAFT', 'PENDING'].includes(po.status)) {
      throw new BadRequestException('แก้ไขได้เฉพาะ PO สถานะร่างหรือรอรับสินค้าเท่านั้น');
    }
    assertExpectedNotBeforeOrder(dto.expectedDate, po.orderDate);

    const data: Record<string, unknown> = {};
    if (dto.expectedDate) data.expectedDate = new Date(dto.expectedDate);
    if (dto.notes !== undefined) data.notes = dto.notes;

    return this.prisma.purchaseOrder.update({
      where: { id },
      data,
      include: { items: true },
    });
  }

  /**
   * Approve = order (owner decision 2026-09-06): DRAFT → ORDERED in one step. The separate
   * "กดสั่งซื้อ" click added no information (receiving was already allowed from APPROVED);
   * the one thing it did — confirm the expected date — moves into the approval body.
   * order() stays for any legacy APPROVED row.
   */
  async approve(id: string, userId: string, dto?: ApprovePODto) {
    const po = await this.query.findOne(id);
    if (po.status !== 'DRAFT') {
      throw new BadRequestException('อนุมัติได้เฉพาะ PO สถานะ DRAFT เท่านั้น (ต้องรอ Owner อนุมัติ)');
    }
    assertExpectedNotBeforeOrder(dto?.expectedDate, po.orderDate);
    // ก้อน 2: อนุมัติไม่รับยอดจ่ายอีก — จ่ายผ่านปุ่ม "บันทึกการจ่าย" หลังอนุมัติ (ลงบัญชีทุกครั้ง)
    assertNoInlinePayment(dto);

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: 'ORDERED',
        approvedById: userId,
        orderedAt: new Date(),
        ...(dto?.expectedDate ? { expectedDate: new Date(dto.expectedDate) } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: true,
      },
    });
  }

  async order(id: string, userId: string, dto: OrderPODto) {
    const po = await this.query.findOne(id);
    if (po.status !== 'APPROVED') {
      throw new BadRequestException('สั่งซื้อได้เฉพาะ PO ที่อนุมัติแล้ว (APPROVED) เท่านั้น');
    }
    assertExpectedNotBeforeOrder(dto.expectedDate, po.orderDate);
    return this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: 'ORDERED',
        orderedAt: new Date(),
        ...(dto.expectedDate ? { expectedDate: new Date(dto.expectedDate) } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: true,
      },
    });
  }

  async reject(id: string, userId: string, reason: string) {
    const po = await this.query.findOne(id);
    if (po.status !== 'DRAFT') {
      throw new BadRequestException('ปฏิเสธได้เฉพาะ PO สถานะ DRAFT เท่านั้น');
    }

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        approvedById: userId,
        rejectReason: reason,
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: true,
      },
    });
  }

  /**
   * ยกเลิกใบสั่งซื้อ — ก้อน 2 (คำตัดสินเจ้าของ 2026-10-05 ข้อ 6): ใบที่มีมัดจำค้างต้องบอกว่าได้คืนหรือไม่ได้คืน
   * (`outcome`) แล้วลงบัญชีปิดมัดจำใน tx เดียวกับเปลี่ยนสถานะ — ใบที่ไม่เคยมัดจำยกเลิกได้เหมือนเดิม
   */
  async cancel(id: string, userId: string, outcome?: DepositOutcomeInput) {
    const po = await this.query.findOne(id);
    // An ORDERED PO is still cancellable while nothing has been received — approve now
    // lands on ORDERED directly, so the old "cancellable APPROVED" window must not vanish.
    const nothingReceived = (po.items ?? []).every((i) => !i.receivedQty);
    const cancellable =
      ['DRAFT', 'APPROVED', 'PENDING'].includes(po.status) || (po.status === 'ORDERED' && nothingReceived);
    if (!cancellable) {
      throw new BadRequestException('ยกเลิกได้เฉพาะ PO ที่ยังไม่ได้รับสินค้าเท่านั้น');
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        // ล็อกแถวใบแล้วอ่านสถานะ/ของที่รับใหม่ใน tx — การรับของที่ commit ระหว่างอ่านกับเขียนต้องไม่ถูกเขียนทับเป็น CANCELLED
        // (ผู้ตรวจอิสระ 05/10 ข้อ 1ข: เดิมเช็คนอก tx)
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id} FOR UPDATE`;
        const fresh = await tx.purchaseOrder.findUnique({ where: { id }, select: { status: true, items: { select: { receivedQty: true } } } });
        const freshNothingReceived = (fresh?.items ?? []).every((i) => !i.receivedQty);
        const stillCancellable =
          !!fresh &&
          (['DRAFT', 'APPROVED', 'PENDING'].includes(fresh.status) || (fresh.status === 'ORDERED' && freshNothingReceived));
        if (!stillCancellable) {
          throw new BadRequestException('ใบสั่งซื้อเปลี่ยนสถานะระหว่างทำรายการ (มีการรับสินค้าแล้ว) — รีเฟรชแล้วลองใหม่');
        }
        const depositClosed = await this.supplierPayments.closeDepositsOnCancelInTx(tx, id, outcome, userId);
        const updated = await tx.purchaseOrder.update({
          where: { id },
          data: { status: 'CANCELLED' },
        });
        return { updated, depositClosed };
      },
      { timeout: 30_000 },
    );
    const accountingNotified = result.depositClosed?.periodClosed
      ? await this.supplierPayments.notifyPeriodClosed(result.depositClosed, userId)
      : false;
    return { ...result.updated, depositClosed: result.depositClosed, accountingNotified };
  }

  /**
   * ปิดใบ รับไม่ครบ (คำตัดสินเจ้าของ 2026-10-11 — เคาะตาม mockup 4 ข้อ): ใบที่รับของบางส่วนแล้วผู้จัดจำหน่ายไม่ส่งที่เหลือ
   *  1. OWNER / BRANCH_MANAGER ปิดได้ — เฉพาะใบสถานะ "รับบางส่วน" (PARTIALLY_RECEIVED)
   *  2. ปิดแล้วแก้ไม่ได้ — ของที่มาทีหลังต้องเปิดใบใหม่ (สถานะ CLOSED_SHORT ไม่อยู่ใน allow-list ของการรับของ/ยกเลิก)
   *  3. ยอดสุทธิของใบคงเดิม แต่เพดานจ่าย = มูลค่าของที่รับจริงตามบัญชี (supplierPaymentPosition capToBooked)
   *  4. ใบหายจากการ์ด "รับบางส่วน" / "เลยกำหนดส่ง" เอง (นับตามสถานะ)
   * มัดจำค้าง (ถ้ามี) ปิดด้วยกติกาเดียวกับยกเลิกใบ — ได้คืน / ไม่ได้คืน — ใน tx เดียวกัน · ต้องไม่มีเครื่องของใบนี้ค้างในคิวรอถ่ายรูป
   * (หน่วยเหล่านั้นยังไม่ลงบัญชี มัดจำที่ค้างอาจเป็นของมัน — ยืนยันรูปหรือตีกลับให้ครบก่อน) · งานตีกลับ (po-deposit-reject) ของใบปิดให้เอง
   */
  async closeShort(id: string, userId: string, input: ClosePOShortInput) {
    const reason = input.reason?.trim();
    if (!reason) throw new BadRequestException('กรุณาระบุเหตุผลที่ปิดใบ');
    const po = await this.query.findOne(id);
    if (po.status !== 'PARTIALLY_RECEIVED') {
      throw new BadRequestException('ปิดใบ รับไม่ครบ ได้เฉพาะใบที่รับสินค้าบางส่วนแล้ว (สถานะ "รับบางส่วน") — ใบที่ยังไม่ได้รับของใช้ปุ่มยกเลิก PO');
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        // ล็อกแถวใบแล้วอ่านสถานะใหม่ใน tx — การรับของ/ยกเลิกที่ commit ระหว่างอ่านกับเขียนต้องไม่ถูกเขียนทับ (กติกาเดียวกับ cancel)
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id} FOR UPDATE`;
        const fresh = await tx.purchaseOrder.findUnique({
          where: { id },
          select: { status: true, netAmount: true, items: { where: { deletedAt: null }, select: { quantity: true, receivedQty: true } } },
        });
        if (!fresh || fresh.status !== 'PARTIALLY_RECEIVED') {
          throw new BadRequestException('ใบสั่งซื้อเปลี่ยนสถานะระหว่างทำรายการ — รีเฟรชแล้วลองใหม่');
        }
        const photoPending = await tx.product.count({ where: { poId: id, status: 'PHOTO_PENDING', deletedAt: null } });
        if (photoPending > 0) {
          throw new BadRequestException(
            `มีเครื่องจากใบนี้รอถ่ายรูปอยู่ ${photoPending} ชิ้น — ยืนยันรูปเข้าคลังหรือกด "ไม่รับเข้าคลัง" ให้ครบก่อน จึงปิดใบได้`,
          );
        }
        const depositClosed = await this.supplierPayments.closeDepositsOnCancelInTx(tx, id, input.deposit, userId, new Date(), 'ปิดใบ');
        const unreceivedQty = fresh.items.reduce((sum, i) => sum + Math.max(i.quantity - i.receivedQty, 0), 0);
        const updated = await tx.purchaseOrder.update({
          where: { id },
          data: { status: 'CLOSED_SHORT', closedAt: new Date(), closedById: userId, closeReason: reason },
        });
        // เพดานจ่ายเปลี่ยนเป็นของที่รับจริงทันทีที่ปิด — คอลัมน์สรุป paidAmount/paymentStatus ต้องคิดใหม่ด้วยสถานะใหม่
        // (ไม่งั้นใบที่จ่ายค่าของที่รับครบแล้วยังค้างใน AP / การ์ดค้างจ่าย — ผู้ตรวจอิสระ 2026-10-11 ข้อ 2)
        await this.supplierPayments.refreshPoSummaryInTx(
          tx,
          id,
          await this.supplierPayments.positionInTx(tx, { id, netAmount: fresh.netAmount, status: 'CLOSED_SHORT' }),
        );
        // มัดจำค้างของใบเป็นศูนย์แล้วทุกกรณี (ไม่มี = null · มี = ปิดข้างบน) ⇒ งานตีกลับที่เปิดอยู่จบ
        const todosClosed = await closeDepositRejectTodos(tx, id);
        return { updated, depositClosed, unreceivedQty, todosClosed };
      },
      { timeout: 30_000 },
    );
    const accountingNotified = result.depositClosed?.periodClosed
      ? await this.supplierPayments.notifyPeriodClosed(result.depositClosed, userId)
      : false;
    return { ...result.updated, depositClosed: result.depositClosed, accountingNotified, unreceivedQty: result.unreceivedQty, todosClosed: result.todosClosed };
  }

  /**
   * ก้อน 2: เส้นทางเขียน paidAmount/paymentStatus ตรงถูกปิด (410) — ยอดจ่ายมาจากตารางการจ่ายผ่าน
   * `POST /purchase-orders/:id/payments` เท่านั้น. เก็บเมธอดไว้ให้ไคลเอนต์เก่าได้ข้อความชี้ทาง ไม่ใช่ 404 เงียบ ๆ
   */
  async updatePayment(_id: string, _dto: UpdatePaymentDto): Promise<never> {
    throw new GoneException(
      'เส้นทางนี้ถูกยกเลิกแล้ว — บันทึกการจ่ายเงินผู้จัดจำหน่ายผ่านปุ่ม "บันทึกการจ่าย" ในใบสั่งซื้อ (POST /purchase-orders/:id/payments)',
    );
  }
}
