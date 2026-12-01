import { Injectable, Logger } from '@nestjs/common';
import Decimal from 'decimal.js';
import { downFromPct } from '@installment/shared';
import type { ProductCategory } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { calcBcInstallment } from '../../utils/installment-calc.util';
import { productReadinessWhere } from '../../utils/product-readiness.util';
import { readBoolFlag } from '../../utils/config.util';
import { resolveBcConfigForCategory } from '../../utils/bc-installment-config.util';
import { commissionPctForCategory, loadGfinSettings } from '../gfin-config/gfin-settings.util';
import { isInstallmentPriceLabel } from '../../utils/product-price-sync.util';
import { loadTemplateTerms, templateRate1Down } from '../../utils/pricing-template-terms.util';
import { loadShopTemplateTerms, modelDownFloor } from './shop-template-terms.util';
import { InstallmentPreviewDto } from './dto/installment-preview.dto';
import {
  computeShopGfinQuote,
  resolveShopGfinPlan,
  toGfinFactorRow,
  toGfinMappingRows,
  toGfinRuleRows,
} from './shop-gfin-quote.util';

export interface PreviewResult {
  available: boolean;
  reason?: string;
  errors?: string[];
  provider?: 'BC' | 'GFIN';
  monthlyPayment?: number;
  downAmount?: number;
  totalWithVat?: number;
  financedAmount?: number;
  months?: number;
  /** BC only — the minimum down payment, in percent. */
  minDownPct?: number;
  /**
   * งวดที่เลือกได้ของผู้ให้ผ่อนนั้น (ตัวเลือกจำนวนงวดของเว็บ shop) — BC: งวดที่ตั้งค่าดอกเบี้ยมีอัตรา ·
   * GFIN: งวดที่มีเรท GFIN ของคอมหมวดนี้ ไม่เกินเพดานงวดของกติกา OVER (แค่จำนวนงวด ไม่มีเรท/เพดานราคา)
   */
  allowedMonths?: number[];
  /** GFIN only — งวดตั้งต้นของเครื่อง: งวดเรท 2 ของราคากลาง ไม่มีแล้วเพดานกติกา OVER (ตัวเดียวกับใบเสนอราคาพนักงาน) */
  defaultMonths?: number;
  /** ดาวน์ที่ส่งมาต่ำกว่าขั้นต่ำของเรทนั้น → คิดที่ขั้นต่ำ (มีเฉพาะเมื่อ true · สเปค 2026-11-30) — หน้าเว็บใช้ทำป้าย "ดาวน์ขั้นต่ำ" */
  atMinimum?: boolean;
  /** ดาวน์ขั้นต่ำเป็นบาท — BC: ค่าที่มากกว่าระหว่างดาวน์รายรุ่นของราคากลางกับขั้นต่ำ % (คำตอบ BC ที่ถึงเครื่องคิด ทั้ง available และ invalid) · GFIN: ดาวน์ขั้นต่ำของเรท 2 */
  minDownAmount?: number;
}

/**
 * ผลที่ส่งออก storefront (HTTP) — เรท 2 (GFIN) ไม่ส่งยอดจัด/ยอดรวม: คำตอบเดียวก็ได้
 * financedAmount ÷ (1 − ดาวน์%) = ราคาที่ส่งไฟแนนซ์ · ผลของ service เองไม่ถูกแก้ (ผู้เรียกในระบบได้ครบ) ·
 * BC / ไม่พร้อม คงเดิมทุกฟิลด์
 *
 * ยังไม่ปิดทั้งหมด: ผู้เรียกที่ขอเรท 2 สองครั้งด้วยดาวน์ % ต่างกันยังคำนวณราคานั้นกลับได้จากเงินดาวน์สองค่า —
 * ปิดได้ด้วยการจำกัดดาวน์ % ของเรท 2 ซึ่งเปลี่ยนพฤติกรรมเครื่องคิด (รอเจ้าของตัดสิน)
 * ดาวน์เรท 2 แบบบาท (สเปค 2026-11-30): ยอดจัด = ราคาขายเรท 2 − ดาวน์ ⇒ ค่างวดสองค่าที่ดาวน์ต่างกันก็คำนวณ
 * ราคาขายเรท 2 กลับได้ในทำนองเดียวกัน (ระดับเดียวกับข้อข้างบน — ตัดสินพร้อมกัน) · เครื่องฟรีดาวน์ตั้งแต่สเปค 2026-12-01:
 * ยอดจัด = ราคาส่ง × (1 − ดาวน์ขั้นต่ำ%) − ดาวน์ ⇒ ได้ราคาส่งกลับแทนราคาขาย (ค่างวดแผนขั้นต่ำเผยค่านี้อยู่แล้ว ไม่ใช่การรั่วใหม่)
 */
export function toStorefrontPreview(result: PreviewResult): PreviewResult {
  if (result.provider !== 'GFIN') return result;
  const safe = { ...result };
  delete safe.financedAmount;
  delete safe.totalWithVat;
  return safe;
}

@Injectable()
export class InstallmentPreviewService {
  private readonly logger = new Logger(InstallmentPreviewService.name);

  constructor(private prisma: PrismaService) {}

  async preview(dto: InstallmentPreviewDto): Promise<PreviewResult> {
    // Fix round 1/5 (Important): preview ต้องกัน [DEMO] เหมือน catalog/reserve/bot — เดิม
    // excludeDemo ตายตัว false ทำให้เปิด flag แล้ว catalog ซ่อน + reserve ปฏิเสธ แต่ preview
    // ยัง quote ได้ (รูรั่ว PII surface ที่ brief เตือนไว้ — ลูกค้าขอใบเสนอราคาเครื่อง [DEMO] ได้)
    const excludeDemo = await readBoolFlag(this.prisma, 'shop_hide_demo_products', false);
    const product = await this.prisma.product.findFirst({
      // B0 §2.3: quote ได้เฉพาะเครื่องที่พร้อมขายบนเว็บจริง (เดิมเช็คแค่ deletedAt)
      where: { id: dto.productId, ...productReadinessWhere({ excludeDemo }) },
      include: { prices: { where: { deletedAt: null } } },
    });
    if (!product) {
      return { available: false, reason: 'product_not_found' };
    }

    const installmentPriceRaw =
      product.installmentPrice ??
      product.prices.find((p) => p.label === 'ราคาผ่อน BESTCHOICE')?.amount ??
      product.prices.find((p) => isInstallmentPriceLabel(p.label))?.amount ??
      null;

    if (dto.provider === 'BC') {
      if (!installmentPriceRaw) return { available: false, reason: 'no_installment_price' };
      if (dto.months === undefined) return { available: false, reason: 'months_required' };
      return this.previewBc(product, new Decimal(installmentPriceRaw.toString()), { ...dto, months: dto.months });
    }

    // สเปค 2026-11-19 ข้อ 3.2: เรท 2 คิดจากราคาขาย GFIN ของเครื่อง · ว่าง = ราคาผ่อน BESTCHOICE (พฤติกรรมเดิม)
    // ราคานี้เป็นแค่ input ของการคำนวณฝั่ง server — ไม่ถูกส่งกลับในผลลัพธ์
    const gfinSaleRaw =
      product.financePrice != null && product.financePrice.gt(0)
        ? product.financePrice
        : installmentPriceRaw;
    if (!gfinSaleRaw) return { available: false, reason: 'no_installment_price' };
    return this.previewGfin(product, new Decimal(gfinSaleRaw.toString()), dto);
  }

  private async previewBc(
    product: {
      id: string;
      brand: string | null;
      model: string;
      storage: string | null;
      category: ProductCategory;
      deviceOrigin: 'THAI' | 'IMPORTED' | null;
      warrantyExpired: boolean | null;
      warrantyExpireDate: Date | null;
    },
    installmentPrice: Decimal,
    dto: InstallmentPreviewDto & { months: number },
  ): Promise<PreviewResult> {
    const resolved = await resolveBcConfigForCategory(this.prisma, product.category);
    if (!resolved.found) return { available: false, reason: 'no_interest_config' };

    const config = resolved.config!;
    // สเปค 2026-11-30: ดาวน์ที่ส่งมาต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ + atMinimum (เดิมตอบ invalid) —
    // ช่องเงินดาวน์ของหน้ารายละเอียดรับค่าต่ำกว่าขั้นต่ำเรท 1 ได้แล้ว (ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท)
    // ขั้นต่ำเรท 1 = ค่าที่มากกว่าระหว่างดาวน์รายรุ่นของราคากลาง กับขั้นต่ำ % ปัดขึ้นหลักร้อย (สเปค 2026-11-30 ดาวน์รายรุ่น)
    const pctFloor = downFromPct(installmentPrice, config.minDownPct);
    const terms = await loadShopTemplateTerms(
      this.prisma,
      [{ ...product, brand: product.brand ?? '' }],
      this.logger,
    );
    const modelDown = templateRate1Down(terms?.get(product.id), installmentPrice);
    const modelFloor = modelDownFloor(installmentPrice, pctFloor, modelDown);
    const floorAmount = modelFloor ?? pctFloor;

    const requestedAmount =
      dto.customDownAmount !== undefined ? new Decimal(dto.customDownAmount) : undefined;
    const requestedPct = dto.downPct !== undefined ? new Decimal(dto.downPct) : undefined;
    const belowPct =
      requestedAmount !== undefined
        ? requestedAmount.lt(pctFloor)
        : requestedPct !== undefined && requestedPct.lt(config.minDownPct);
    const requestedBaht =
      requestedAmount ??
      (requestedPct !== undefined ? downFromPct(installmentPrice, requestedPct) : undefined);
    const belowModel =
      modelFloor !== null && requestedBaht !== undefined && requestedBaht.lt(modelFloor);
    const atMinimum = belowPct || belowModel;
    // ไม่ส่งดาวน์ หรือต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ (ขั้นต่ำรายรุ่นส่งเป็นบาท · ขั้นต่ำ % ให้เครื่องคิดใช้ % ของ config)
    const useFloor = atMinimum || requestedBaht === undefined;
    const result = calcBcInstallment({
      installmentPrice,
      months: dto.months,
      downPct: useFloor ? undefined : requestedPct,
      customDownAmount: useFloor ? (modelFloor ?? undefined) : requestedAmount,
      config,
    });

    // The floor travels with every BC answer — valid or not — so the UI can
    // enforce it in the input instead of hardcoding a percentage that silently
    // goes stale the day the owner edits the rate table.
    const minDownPct = config.minDownPct.mul(100).toNumber();
    const minDownAmount = floorAmount.toNumber();
    const allowedMonths = [...config.allowedMonths];

    if (!result.isValid) {
      return {
        available: false,
        reason: 'invalid',
        errors: result.errors,
        minDownPct,
        minDownAmount,
        allowedMonths,
      };
    }

    return {
      available: true,
      provider: 'BC',
      minDownPct,
      minDownAmount,
      allowedMonths,
      monthlyPayment: result.monthlyPayment.toNumber(),
      downAmount: result.downAmount.toNumber(),
      totalWithVat: result.totalWithVat.toNumber(),
      financedAmount: result.financedAmount.toNumber(),
      months: dto.months,
      ...(atMinimum ? { atMinimum: true } : {}),
    };
  }

  private async previewGfin(
    product: {
      id: string;
      brand: string | null;
      model: string;
      storage: string | null;
      category: ProductCategory;
      deviceOrigin: 'THAI' | 'IMPORTED' | null;
      warrantyExpired: boolean | null;
      warrantyExpireDate: Date | null;
    },
    installmentPrice: Decimal,
    dto: InstallmentPreviewDto,
  ): Promise<PreviewResult> {
    // เรท 2 ขึ้นกับ (จำนวนงวด, %คอมที่ร้านเลือก) — เว็บร้านใช้คอมตั้งต้นตามหมวด (มือถือ 15 · iPad 5)
    const settings = await loadGfinSettings(this.prisma);
    const commissionPct = commissionPctForCategory(settings, product.category);

    const [mappings, rules, factorMonths] = await Promise.all([
      this.prisma.gfinModelMapping.findMany({
        where: { deletedAt: null, isActive: true },
      }),
      this.prisma.gfinOverpriceRule.findMany({
        where: { deletedAt: null, isActive: true },
      }),
      this.prisma.gfinRateFactor.findMany({
        where: { shopCommissionPct: commissionPct, deletedAt: null, isActive: true },
        select: { months: true },
      }),
    ]);

    // งวดตั้งต้น = งวดเรท 2 ของราคากลาง ไม่มีแล้วเพดานของรุ่น (สูตรเดียวกับหน้า "ราคาและเรทผ่อน" / บอท / สติกเกอร์)
    const terms = (
      await loadTemplateTerms(this.prisma, [{ ...product, brand: product.brand ?? '' }])
    ).get(product.id);
    const templateMonths =
      terms?.rate2TermMonths && terms.rate2TermMonths > 0 ? terms.rate2TermMonths : null;

    const plan = resolveShopGfinPlan({
      product,
      settings,
      mappings: toGfinMappingRows(mappings),
      rules: toGfinRuleRows(rules),
      factorMonths: factorMonths.map((f) => f.months),
      templateMonths,
      requestedMonths: dto.months,
    });
    if (!plan.ok) {
      return plan.allowedMonths
        ? {
            available: false,
            reason: plan.reason,
            allowedMonths: plan.allowedMonths,
            defaultMonths: plan.defaultMonths,
          }
        : { available: false, reason: plan.reason };
    }
    const termInfo = { allowedMonths: plan.allowedMonths, defaultMonths: plan.defaultMonths };

    const factor = await this.prisma.gfinRateFactor.findFirst({
      where: { months: plan.months, shopCommissionPct: commissionPct, deletedAt: null, isActive: true },
    });

    // สเปค 2026-11-30: เว็บ shop ส่งเงินดาวน์เป็นบาท (customDownAmount) — ดาวน์เรท 2 = เท่าที่ส่ง ปัดขึ้นหลักร้อย ·
    // เว็บรุ่นเก่าส่ง % ของเรท 1 — ต่ำกว่าขั้นต่ำเรท 2 ยกขึ้นเป็นขั้นต่ำ · ทั้งสองแบบตัดสินใน computeShopGfinQuote
    const quote = computeShopGfinQuote(plan, {
      product,
      salePrice: installmentPrice,
      settings,
      factor: factor ? toGfinFactorRow(factor) : null,
      downPct: dto.downPct !== undefined ? new Decimal(dto.downPct) : undefined,
      downAmount: dto.customDownAmount,
    });
    if (!quote.ok) {
      return quote.errors
        ? { available: false, reason: quote.reason, errors: quote.errors, ...termInfo }
        : { available: false, reason: quote.reason, ...termInfo };
    }

    return {
      available: true,
      provider: 'GFIN',
      monthlyPayment: quote.monthlyPayment,
      downAmount: quote.downAmount,
      financedAmount: quote.financedAmount,
      months: quote.months,
      ...termInfo,
      minDownAmount: quote.minDownAmount,
      ...(quote.atMinimum ? { atMinimum: true } : {}),
      // ราคาส่ง / ส่วนลดดาวน์ไม่ออกเว็บร้าน
    };
  }
}
