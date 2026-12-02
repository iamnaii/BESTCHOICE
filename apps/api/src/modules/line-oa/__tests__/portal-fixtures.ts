/**
 * ตัวสร้างแถวทดสอบของหน้า "สัญญาของฉัน" (LINE + หน้าร้าน) — DB spec ของ CRM ก้อน 3 ใช้ร่วมกัน
 * เขียนแถวจริง: ผู้เรียกต้องตรวจชื่อฐานด้วย `assertTestDatabase()` ก่อน · `cleanup()` ลบตามลำดับ FK
 */
import { ContractStatus, LineChannelType, Prisma, PrismaClient, SaleType } from '@prisma/client';

const DAY = 86_400_000;
export const dec = (v: string) => new Prisma.Decimal(v);

export interface PortalFixture {
  tag: string;
  userId: string;
  branchId: string;
  customer(
    name: string,
    opts?: { phone?: string | null; withLine?: boolean },
  ): Promise<{ id: string; line: string | null }>;
  contract(
    customerId: string,
    status?: ContractStatus,
    extra?: Partial<Prisma.ContractUncheckedCreateInput>,
  ): Promise<{ id: string; contractNumber: string }>;
  installment(
    contractId: string,
    installmentNo: number,
    extra?: Partial<Prisma.PaymentUncheckedCreateInput>,
  ): Promise<string>;
  receipt(contractId: string, extra?: Partial<Prisma.ReceiptUncheckedCreateInput>): Promise<string>;
  eDocument(contractId: string, documentType: string, fileUrl: string): Promise<string>;
  sale(
    customerId: string,
    saleType: SaleType,
    extra?: Partial<Prisma.SaleUncheckedCreateInput>,
  ): Promise<string>;
  /** แถวที่สเปคสร้างเองนอกตัวช่วย (เช่น session) ต้องลบเองก่อนเรียก */
  cleanup(): Promise<void>;
}

export async function createPortalFixture(
  prisma: PrismaClient,
  tag: string,
): Promise<PortalFixture> {
  const ids = {
    customers: [] as string[],
    products: [] as string[],
    contracts: [] as string[],
    payments: [] as string[],
    receipts: [] as string[],
    eDocuments: [] as string[],
    sales: [] as string[],
    links: [] as string[],
  };
  const userId = (
    await prisma.user.create({
      data: { email: `${tag}@test.local`, password: 'x', name: `staff ${tag}`, role: 'OWNER' },
    })
  ).id;
  const branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
  let seq = 0;
  const now = Date.now();

  async function product(): Promise<string> {
    const p = await prisma.product.create({
      data: {
        name: `spec ${tag} ${++seq}`,
        brand: 'Apple',
        model: 'iPhone 13',
        storage: '128GB',
        category: 'PHONE_USED',
        costPrice: dec('10000.00'),
        branchId,
        imeiSerial: `${tag}-${seq}`,
      },
    });
    ids.products.push(p.id);
    return p.id;
  }

  return {
    tag,
    userId,
    branchId,
    async customer(name, opts = {}) {
      const c = await prisma.customer.create({
        data: { name: `ทดสอบ ${name} ${tag}`, phone: opts.phone ?? null },
      });
      ids.customers.push(c.id);
      if (opts.withLine === false) return { id: c.id, line: null };
      const line = `U${tag}-${ids.customers.length}`;
      const link = await prisma.customerLineLink.create({
        data: { customerId: c.id, lineUserId: line, channel: LineChannelType.FINANCE },
      });
      ids.links.push(link.id);
      return { id: c.id, line };
    },
    async contract(customerId, status = 'ACTIVE', extra = {}) {
      const productId = await product();
      const row = await prisma.contract.create({
        data: {
          contractNumber: `${tag}-C${++seq}`,
          customerId,
          productId,
          branchId,
          salespersonId: userId,
          planType: 'STORE_WITH_INTEREST',
          sellingPrice: dec('18000.00'),
          downPayment: dec('0.00'),
          interestRate: dec('0.0500'),
          totalMonths: 12,
          interestTotal: dec('6000.00'),
          financedAmount: dec('18000.00'),
          monthlyPayment: dec('1515.83'),
          status,
          deviceReceivedAt: new Date(now - 2 * DAY),
          shopWarrantyStartDate: new Date(now - 2 * DAY),
          shopWarrantyEndDate: new Date(now + 58 * DAY),
          ...extra,
        },
      });
      ids.contracts.push(row.id);
      return { id: row.id, contractNumber: row.contractNumber };
    },
    async installment(contractId, installmentNo, extra = {}) {
      const row = await prisma.payment.create({
        data: {
          contractId,
          installmentNo,
          dueDate: new Date(now + (installmentNo - 1) * 30 * DAY),
          amountDue: dec('1515.83'),
          status: 'PENDING',
          ...extra,
        },
      });
      ids.payments.push(row.id);
      return row.id;
    },
    async receipt(contractId, extra = {}) {
      const row = await prisma.receipt.create({
        data: {
          receiptNumber: `RT-${tag}-${++seq}`,
          contractId,
          receiptType: 'INSTALLMENT',
          payerName: 'ลูกค้า',
          receiverName: 'ร้าน',
          amount: dec('1515.83'),
          paidDate: new Date(now - DAY),
          issuedById: userId,
          ...extra,
        },
      });
      ids.receipts.push(row.id);
      return row.id;
    },
    async eDocument(contractId, documentType, fileUrl) {
      const row = await prisma.eDocument.create({
        data: {
          contractId,
          documentType,
          fileUrl,
          fileHash: `h-${tag}-${++seq}`,
          createdById: userId,
        },
      });
      ids.eDocuments.push(row.id);
      return row.id;
    },
    async sale(customerId, saleType, extra = {}) {
      const productId = await product();
      const row = await prisma.sale.create({
        data: {
          saleNumber: `${tag}-S${++seq}`,
          saleType,
          customerId,
          productId,
          branchId,
          salespersonId: userId,
          sellingPrice: dec('9900.00'),
          netAmount: dec('9900.00'),
          shopWarrantyStartDate: new Date(now - 14 * DAY),
          shopWarrantyEndDate: new Date(now + 46 * DAY),
          ...extra,
        },
      });
      ids.sales.push(row.id);
      return row.id;
    },
    async cleanup() {
      await prisma.paymentLink.deleteMany({ where: { contractId: { in: ids.contracts } } });
      await prisma.receipt.deleteMany({ where: { id: { in: ids.receipts } } });
      await prisma.eDocument.deleteMany({ where: { id: { in: ids.eDocuments } } });
      await prisma.payment.deleteMany({ where: { id: { in: ids.payments } } });
      await prisma.sale.deleteMany({ where: { id: { in: ids.sales } } });
      await prisma.contract.deleteMany({ where: { id: { in: ids.contracts } } });
      await prisma.product.deleteMany({ where: { id: { in: ids.products } } });
      await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
      await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
      await prisma.branch.deleteMany({ where: { id: branchId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    },
  };
}
