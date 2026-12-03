import { alignWarrantyTermsDays } from '@installment/shared';
import { hydratePublicListingGalleries } from '../../../utils/public-listing-gallery.util';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { parseDeviceQuery, normalizeStorage } from '../../../utils/device-query-normalize.util';
import { SHOP_PHONE_CATEGORIES, DEMO_NAME_PREFIX } from '../../../utils/product-readiness.util';
import { shopBaseUrl } from '../../../utils/shop-base-url.util';
import { readBoolFlag, readStringFlag } from '../../../utils/config.util';
import { resolveShopWarrantyDays, SHOP_WARRANTY_DAYS_CONFIG_KEY } from '../../warranty/shop-warranty-policy';
import { partsHistoryLabel } from '../../../utils/product-disclosure.util';

export const SEARCH_PRODUCTS_TOOL = {
  name: 'search_products',
  description:
    'ค้นสต็อกจริงของ BESTCHOICE ด้วยคำพูดลูกค้าได้ตรง ๆ (ไทย/อังกฤษ/คำย่อ เช่น "ไอโฟน 15 โปรแม็กซ์ 256 สีดำ", "ip15"). ' +
    'คืนผลจัดกลุ่มตาม รุ่น+ความจุ+สภาพ พร้อมจำนวนเครื่อง ช่วงราคา และรายละเอียดรายเครื่อง ' +
    '(ราคาเงินสด/ราคาผ่อน/สี/แบต/ประกันร้าน/อุปกรณ์ที่แถม/ตำหนิ/สาขา/มีรูปไหม/ลิงก์เว็บ). ' +
    'เครื่องที่ติดจองอยู่จะมี reserved=true — บอกลูกค้าว่า "มีของแต่ติดจองชั่วคราว" ห้ามบอกว่าไม่มี. ' +
    'groups[].reservedCount = จำนวนเครื่องติดจองทั้งกลุ่ม (นับรวมแม้บางเครื่องจะไม่ได้อยู่ใน units[] เพราะแสดงได้จำกัด) — ใช้บอกจำนวนติดจองได้แม้ units[] จะไม่ครบทุกเครื่อง. ' +
    'priceMissingCount > 0 แปลว่ามีเครื่องตรงรุ่นแต่ยังไม่ได้ตั้งราคา — อย่าเดาราคาเอง ให้ใช้ get_installment_rates ตอบเรทกลางแทน. ' +
    'deviceOrigin ระบุเครื่องไทย THAI หรือเครื่องนอก IMPORTED; null = ยังไม่ระบุ ห้ามเดาเอง. warrantyTerms เป็นเงื่อนไขประกันรายเครื่อง. ' +
    'partsHistory = ประวัติอะไหล่/การซ่อมของเครื่อง (null = ยังไม่ได้บันทึก ห้ามเดาว่าเป็นของเดิม) — ถ้ามี ต้องแจ้งลูกค้าตามข้อความนี้ตรง ๆ. ' +
    'ห้าม quote ตัวเลขใด ๆ ที่ไม่ได้มาจากผลลัพธ์นี้.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'คำที่ลูกค้าพิมพ์มาเลย เช่น "ไอโฟน 15 โปรแม็กซ์ 256gb" หรือ "iPhone 13"',
      },
      maxPriceThb: { type: 'number', description: 'งบสูงสุดของลูกค้า (บาท) ถ้ามีบอก' },
      deviceOrigin: { type: 'string', enum: ['THAI', 'IMPORTED'], description: 'ประเภทเครื่องที่ลูกค้าต้องการ ถ้าระบุ' },
    },
    required: ['query'],
  },
};

/** จำนวนกลุ่มสูงสุดที่ส่งให้โมเดล — มากกว่านี้ข้อความจะยาวเกินอ่านในแชท */
const MAX_GROUPS = 5;
/** จำนวนเครื่องต่อกลุ่ม */
const MAX_UNITS_PER_GROUP = 3;
/** เพดาน candidate จาก DB ก่อนจัดกลุ่ม */
const CANDIDATE_TAKE = 40;

export const RESERVED_NOTE = 'ติดจองชั่วคราว';

export interface SearchProductUnit {
  deviceOrigin?: string | null;
  warrantyTerms?: string | null;
  /** ประวัติอะไหล่เป็นข้อความที่ลูกค้าอ่านได้ (เช่น "เปลี่ยนแบตใหม่ (ไม่ใช่แบตแท้ Apple) · …") — null = ยังไม่ได้บันทึก */
  partsHistory?: string | null;
  id: string;
  priceThb: number;
  installmentPriceThb: number | null;
  color: string | null;
  batteryHealth: number | null;
  shopWarrantyDays: number | null;
  accessories: string[] | null;
  cosmeticNotes: string | null;
  branchName: string | null;
  photoAvailable: boolean;
  photoUrl: string | null;
  webUrl: string | null;
  reserved: boolean;
  reservedNote?: string;
}

export interface SearchProductGroup {
  deviceOrigin?: string | null;
  brand: string;
  model: string;
  storage: string | null;
  condition: string;
  unitCount: number;
  minPrice: number;
  maxPrice: number;
  /**
   * จำนวนเครื่อง RESERVED ทั้งหมดในกลุ่ม — นับ**ก่อน**ตัด `units[]` เหลือ
   * `MAX_UNITS_PER_GROUP`. review round 1 [I2]: ถ้ากลุ่มมีเครื่องพร้อมขาย
   * ≥3 เครื่อง `.slice(0, MAX_UNITS_PER_GROUP)` จะตัดเครื่องติดจองออกจาก
   * `units[]` ไปเงียบ ๆ — ลูกค้าจะเข้าใจผิดว่า "หมด" ทั้งที่ยังมีของติดจองอยู่
   * (ขัดกับ spec §5 ที่สั่งชัดว่าต้องรู้ว่าติดจอง ไม่ใช่หายไป). field นี้ทำให้
   * บอทพูด "ติดจอง N เครื่อง" ได้เสมอแม้ unit นั้นจะโดน slice ทิ้งไปแล้วก็ตาม.
   * ไม่ใช่ตัวเลขเงิน — ไม่อยู่ใน GROUNDED_PRICE_KEYS โดยเจตนา (ดูคอมเมนต์ที่
   * price-grounding.util.ts และ fixture)
   */
  reservedCount: number;
  units: SearchProductUnit[];
}

export interface SearchProductsResult {
  query: { brand: string | null; model: string | null; storage: string | null; color: string | null };
  totalMatches: number;
  priceMissingCount: number;
  groups: SearchProductGroup[];
}

@Injectable()
export class SearchProductsTool {
  constructor(private readonly prisma: PrismaService) {}

  async run(input: { query: string; maxPriceThb?: number; deviceOrigin?: string }, scope?: { branchId: string }): Promise<SearchProductsResult> {
    const raw = String(input?.query ?? '').trim();
    const parsed = parseDeviceQuery(raw);
    const emptyResult: SearchProductsResult = {
      query: { brand: parsed.brand, model: parsed.model, storage: parsed.storage, color: parsed.color },
      totalMatches: 0,
      priceMissingCount: 0,
      groups: [],
    };
    if (!raw) return emptyResult;

    // คำที่ใช้ contains-match: รุ่นที่ parse ได้ก่อน แล้วค่อยคำดิบ (เผื่อ parse ไม่ออก
    // เช่นชื่อรุ่นแบรนด์อื่น) — dedupe + ตัดคำสั้นกว่า 2 ตัวอักษรทิ้ง
    const terms = [...new Set([parsed.model, parsed.brand, parsed.rest, raw])]
      .filter((t): t is string => !!t && t.trim().length >= 2)
      .map((t) => t.trim());
    if (terms.length === 0) return emptyResult;

    // QA blocker (Task 15, 2026-08-09): brief เดิมสั่งกรอง [DEMO] แบบ unconditional —
    // ขัดกับเว็บ storefront ที่อ่าน SystemConfig `shop_hide_demo_products` แล้วโชว์ [DEMO]
    // เมื่อ flag เป็น false/ไม่มีแถว (owner decision: โชว์จนกว่าจะเปิดร้านจริง — ดู
    // shop-catalog.service.ts + product-readiness.util.ts). prod catalog วันนี้เป็น
    // [DEMO] ล้วน — ถ้ากรองไม่มีเงื่อนไข บอทจะตอบ "ของหมด" กับเครื่องที่ลูกค้าเห็นอยู่บนเว็บ
    // จริง ๆ ขัด invariant ของเวฟ "บอทตอบได้เท่าเว็บ" — ใช้ flag เดียวกับเว็บเป๊ะ ๆ ตรงนี้
    const excludeDemo = await readBoolFlag(this.prisma, 'shop_hide_demo_products', false);

    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      ...(scope ? { branchId: scope.branchId } : {}),
      isOnlineVisible: true,
      // spec §5: บอทต้องเห็นเครื่องที่ติดจองด้วย เพื่อตอบว่า "มีของแต่ติดจอง"
      status: { in: ['IN_STOCK', 'RESERVED'] },
      // flag true → กรอง [DEMO] ทิ้ง (เหมือนเว็บ); false/ไม่มีแถว → รวม [DEMO] ในผลลัพธ์
      // (เหมือนเว็บ) — หมายเหตุ: tool นี้ไม่เคยส่ง Product.name (ที่มี prefix [DEMO])
      // ออกไปให้โมเดลอยู่แล้ว (ส่งแค่ brand/model column) จึงไม่มีความเสี่ยงที่บอทจะพูด
      // ชื่อ "[DEMO] ..." แปลก ๆ ไม่ว่า flag จะเป็นค่าไหน
      ...(excludeDemo ? { NOT: { name: { startsWith: DEMO_NAME_PREFIX } } } : {}),
      OR: terms.flatMap((t) => [
        { name: { contains: t, mode: 'insensitive' as const } },
        { brand: { contains: t, mode: 'insensitive' as const } },
        { model: { contains: t, mode: 'insensitive' as const } },
      ]),
      // เฉพาะมือถือ — อุปกรณ์เสริมชื่อ "ฟิล์ม iPhone 15" ก็ contains ผ่าน และ prod มี 575 ชิ้น
      // ราคา 0 ⇒ orderBy cashPrice asc + take 40 ทำให้อุปกรณ์เสริมกินโควตาจนมือถือหลุดหมด
      // (ตรวจ prod 2026-08-24: ค้น "iPhone 15" ได้อุปกรณ์เสริม 40/40 ชิ้น → บอทตอบ "ไม่มีของ"
      //  ทุกครั้งทั้งที่มีเครื่องจริง 29 เครื่อง) · ลูกค้าถามอุปกรณ์เสริมตอบผ่าน KB แยกอยู่แล้ว
      category: { in: [...SHOP_PHONE_CATEGORIES] },
      AND: [
        // มือสองต้องผ่าน QC ถึงจะเสนอลูกค้าได้ — ห่อใน AND เพราะ OR ระดับบนสุดถูกใช้เป็นคำค้นไปแล้ว
        // "ผ่าน QC" = มีเกรด **หรือ** มีผลตรวจแบต% (ทั้งคู่แปลว่ามีคนตรวจเครื่องแล้ว)
        // เดิมบังคับเกรดอย่างเดียว → มือสองบน prod 27/27 เครื่องไม่มีเกรด (ย้ายมาจาก Tooltify
        // ซึ่งเก็บ IMEI+แบต% แต่ไม่มีช่องเกรด) ถูกซ่อนหมด ทั้งที่ตรวจแล้วและตั้งราคาขายแล้ว
        // เจ้าของสั่งไว้ตั้งแต่ 2026-08-17 ว่าห้ามพูดคำว่า "เกรด" กับลูกค้า ให้บอกแบต% แทน
        // ⇒ แบต% คือหลักฐาน QC ที่ใช้จริงในการขาย · เครื่องที่ไม่มีทั้งสองอย่างยังถูกกันไว้เหมือนเดิม

        {
          OR: [
            { category: { not: 'PHONE_USED' } },
            { AND: [{ conditionGrade: { not: null } }, { conditionGrade: { not: '' } }] },
            { batteryHealth: { not: null } },
          ],
        },
      ],
      // ⚠️ ไม่มีเงื่อนไข gallery โดยเจตนา (spec §5): บังคับรูปแบบเว็บจะซ่อนสต็อก
      // ที่ขายได้จริงออกจากแชท — บอกความจริงผ่าน photoAvailable แทน
    };

    if (input.deviceOrigin === 'THAI' || input.deviceOrigin === 'IMPORTED') where.deviceOrigin = input.deviceOrigin;
    const rawRows = await this.prisma.product.findMany({
      where,
      take: CANDIDATE_TAKE,
      orderBy: [{ cashPrice: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        brand: true,
        model: true,
        storage: true,
        color: true,
        category: true,
        status: true,
        conditionGrade: true,
        cashPrice: true,
        installmentPrice: true,
        batteryHealth: true,
        shopWarrantyDays: true,
        deviceOrigin: true,
        warrantyTerms: true,
        partsHistory: true,
        partsHistoryNote: true,
        accessoriesIncluded: true,
        cosmeticNotes: true,
        gallery: true,
        branch: { select: { name: true } },
      },
    });

    const rows = await hydratePublicListingGalleries(this.prisma, rawRows);
    // narrowing hint แบบเดียวกับ get-installment-rates.tool: ถ้าลูกค้าระบุความจุ
    // และมีของตรงความจุนั้นจริง ค่อยแคบลง — ไม่งั้นคงชุดเดิมไว้ (ดีกว่าตอบว่าไม่มี)
    let candidates = rows;
    if (parsed.storage) {
      const bySize = rows.filter((r) => normalizeStorage(r.storage) === parsed.storage);
      if (bySize.length > 0) candidates = bySize;
    }
    if (parsed.color) {
      const byColor = candidates.filter((r) => (r.color ?? '').includes(parsed.color!));
      if (byColor.length > 0) candidates = byColor;
    }

    const priced = candidates.filter((r) => r.cashPrice != null && Number(r.cashPrice) > 0);
    const priceMissingCount = candidates.length - priced.length;

    const cap = input?.maxPriceThb;
    const inBudget =
      typeof cap === 'number' && Number.isFinite(cap)
        ? priced.filter((r) => Number(r.cashPrice) <= cap)
        : priced;

    const base = shopBaseUrl();
    const warrantyDefault = await readStringFlag(this.prisma, SHOP_WARRANTY_DAYS_CONFIG_KEY, '');
    const groups = new Map<string, SearchProductGroup>();
    for (const r of inBudget) {
      // ⚠️ category เป็นตัวตัดสินมือ 1/มือสองเสมอ — ห้ามใช้ "ไม่มีเกรด = NEW"
      // (prod 2026-08-24: มือสอง 27/27 เครื่องไม่มีเกรด → เคยถูกป้ายเป็นมือ 1 = บอกลูกค้าผิดประเภท)
      const condition =
        r.category === 'PHONE_USED'
          ? r.conditionGrade && r.conditionGrade.trim()
            ? r.conditionGrade
            : 'USED'
          : 'NEW';
      const storage = r.storage ? normalizeStorage(r.storage) : null;
      const key = `${r.brand}|${r.model}|${storage ?? ''}|${condition}|${r.deviceOrigin ?? ''}`;
      const priceThb = Number(r.cashPrice);
      const shopWarrantyDays = resolveShopWarrantyDays(r, warrantyDefault) ?? 0;
      const unit: SearchProductUnit = {
        id: r.id,
        priceThb,
        installmentPriceThb: r.installmentPrice != null ? Number(r.installmentPrice) : null,
        color: r.color ?? null,
        batteryHealth: r.batteryHealth ?? null,
        shopWarrantyDays,
        deviceOrigin: r.deviceOrigin ?? null,
        // ข้อ 1 ตามวันประกันร้านของเครื่อง (เจ้าของ 3 ธ.ค. 2569) — บอทไม่บอกลูกค้า 30 วันทั้งที่เครื่องประกัน 60
        warrantyTerms: r.warrantyTerms ? alignWarrantyTermsDays(r.warrantyTerms, shopWarrantyDays) : null,
        partsHistory: partsHistoryLabel(r.partsHistory, r.partsHistoryNote) || null,
        accessories: Array.isArray(r.accessoriesIncluded)
          ? (r.accessoriesIncluded as unknown[]).map((a) => String(a))
          : null,
        cosmeticNotes: r.cosmeticNotes ?? null,
        branchName: r.branch?.name ?? null,
        // ⚠️ ห้ามใช้ Product.photos — เป็น base64 data URL ส่งเข้า LINE/FB ไม่ได้
        photoAvailable: r.gallery.length > 0,
        photoUrl: r.gallery[0] ?? null,
        webUrl: base ? `${base}/api/shop/share/${r.id}` : null,
        reserved: r.status === 'RESERVED',
        ...(r.status === 'RESERVED' ? { reservedNote: RESERVED_NOTE } : {}),
      };

      const g = groups.get(key);
      if (g) {
        g.unitCount += 1;
        g.minPrice = Math.min(g.minPrice, priceThb);
        g.maxPrice = Math.max(g.maxPrice, priceThb);
        // นับ RESERVED ก่อน slice (I2) — g.units ยังไม่ถูกตัดตอนนี้ แต่ reservedCount
        // ต้องรอด แม้ตอน sort+slice ท้ายฟังก์ชันจะตัด unit ตัวนี้ทิ้งจาก units[] ก็ตาม
        if (r.status === 'RESERVED') g.reservedCount += 1;
        g.units.push(unit);
      } else {
        groups.set(key, {
          deviceOrigin: r.deviceOrigin ?? null,
          brand: r.brand,
          model: r.model,
          storage,
          condition,
          unitCount: 1,
          minPrice: priceThb,
          maxPrice: priceThb,
          reservedCount: r.status === 'RESERVED' ? 1 : 0,
          units: [unit],
        });
      }
    }

    // รุ่นที่ลูกค้าถามต้องมาก่อนเสมอ — เดิมเรียงราคาถูก→แพงล้วน ทำให้ถาม "iPhone 15"
    // แล้วได้ 12/13/14 ที่ถูกกว่ามาเต็ม 5 กลุ่ม ส่วน 15 ที่มีของจริงหลุดหาย (prod 2026-08-24)
    // relevance: ตรงรุ่นที่ parse ได้ = 0, ตระกูลเดียวกัน (ขึ้นต้นด้วยรุ่นนั้น) = 1, อื่น ๆ = 2
    const wanted = (parsed.model ?? '').toLowerCase().trim();
    const relevance = (model: string): number => {
      if (!wanted) return 0;
      const m = model.toLowerCase().trim();
      if (m === wanted) return 0;
      if (m.startsWith(wanted) || wanted.startsWith(m)) return 1;
      return 2;
    };
    const sorted = [...groups.values()]
      .map((g) => ({
        ...g,
        units: g.units
          // เครื่องพร้อมขายมาก่อนเครื่องที่ติดจองเสมอ แล้วค่อยเรียงราคาถูก→แพง
          .sort((a, b) => Number(a.reserved) - Number(b.reserved) || a.priceThb - b.priceThb)
          .slice(0, MAX_UNITS_PER_GROUP),
      }))
      .sort((a, b) => relevance(a.model) - relevance(b.model) || a.minPrice - b.minPrice)
      .slice(0, MAX_GROUPS);

    return {
      query: { brand: parsed.brand, model: parsed.model, storage: parsed.storage, color: parsed.color },
      totalMatches: candidates.length,
      priceMissingCount,
      groups: sorted,
    };
  }
}
