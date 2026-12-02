import { formatNumber } from '@/lib/format';

/**
 * Thai user-facing microcopy. Centralizing makes tone consistent and
 * eases future i18n. Keys follow <page>.<element> naming.
 */

/**
 * Single source of truth for the shop's public contact channels.
 * NAP (name/address/phone) ต้องตรงกับ JSON-LD ใน index.html + Google Business Profile
 * เสมอ — ความไม่ตรงกันทำให้ AI/search ไม่เชื่อว่าเป็นธุรกิจเดียวกัน (owner ยืนยันชุดนี้ 2026-08-30)
 */
export const shopInfo = {
  lineHandle: '@bestchoice',
  lineUrl: 'https://line.me/R/ti/p/@bestchoice',
  phoneDisplay: '095-567-8887',
  phoneHref: 'tel:+66955678887',
  address: 'เลขที่ 456/21 ถนนนารายณ์มหาราช ตำบลทะเลชุบศร อำเภอเมืองลพบุรี จังหวัดลพบุรี 15000',
  /** ชื่อถนนของร้าน — ส่วนหนึ่งของ address (เทสต์ตรวจ) ใช้ในข้อความสั้นที่ไม่ต้องการที่อยู่เต็ม */
  street: 'ถนนนารายณ์มหาราช',
  hours: 'เปิดทุกวัน 10:00 - 19:00 น.',
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=BESTCHOICE+phone+shop+%E0%B8%A5%E0%B8%9E%E0%B8%9A%E0%B8%B8%E0%B8%A3%E0%B8%B5&query_place_id=ChIJvw20uboBHjERsefpWFx4SPs' as
      | string
      | null,
  /** รีวิวจริงบน Google Maps (place_id ของร้าน) */
  googleReviewsUrl: 'https://search.google.com/local/reviews?placeid=ChIJvw20uboBHjERsefpWFx4SPs',
  facebookPageUrl: 'https://www.facebook.com/bestchoicelopburi',
  facebookReviewsUrl:
    'https://www.facebook.com/bestchoicelopburi/reviews/?id=100064751914437&sk=reviews',
  /** TODO(owner): ใส่ URL รูปหน้าร้านจริงแล้วรูปจะโผล่เอง */
  storePhotoUrl: null as string | null,
  /** TODO(owner): รูปลูกค้ารับเครื่องที่ร้าน 3 รูป (ได้รับอนุญาตจากลูกค้าแล้ว) — แสดงใต้หัวข้อของหน้า SEO สามหน้า */
  customerPhotoUrls: [] as readonly string[],
  /**
   * คะแนนและจำนวนรีวิวบน Google Maps — ตัวเลขชุดเดียวของทั้งเว็บ (หน้าแรก · เกี่ยวกับเรา).
   * ตัวเลขจาก Google Maps วันที่ 27 พ.ย. 2569: 5.0 ดาว · 1,177 รีวิว — เขียนแบบปัดลง ("1,100+") ให้ยังจริงเมื่อรีวิวเพิ่ม
   */
  googleRating: '5.0',
  googleReviewCount: '1,100+',
  /** ผู้ติดตามเพจ Facebook — เจ้าของยืนยัน 28 พ.ย. 2569 (#1849) เขียนแบบปัดลงให้ยังจริงเมื่อเพิ่ม */
  facebookFollowers: '38,000+',
  tiktokHandle: '@bestchoicelopburi',
  tiktokUrl: 'https://www.tiktok.com/@bestchoicelopburi',
  /**
   * ชื่อร้าน = ชื่อบน Google Maps (เจ้าของ 28 พ.ย. · ร่างข้อความอนุมัติ 30 พ.ย.) — ต้องตรงกับ JSON-LD ใน index.html
   * กลางประโยคใช้ shortName · ท้ายหัวแท็บใช้ titleSuffix (usePageMeta)
   */
  name: 'Bestchoice ผ่อนไอโฟนลพบุรี',
  shortName: 'Bestchoice',
  /** ผู้ดำเนินการตามกฎหมาย — ตรงกับ legalName / taxID ใน JSON-LD (index.html) */
  legalName: 'บริษัท เบสท์ช้อยส์โฟน จำกัด',
  registrationNumber: '0165568000050',
  /** พิกัดหมุดร้านจากลิงก์ Google Maps ของเจ้าของ (ผลตรวจ SEO ข้อ 11) */
  geo: { latitude: 14.7990606, longitude: 100.6321645 },
  /**
   * จัดส่ง (เจ้าของ 30 พ.ย. 2569 — แทน "รับที่ร้านเท่านั้น" ของวันที่ 28 พ.ย.): ส่งฟรีในระยะไม่เกิน 100 กม. จากร้าน
   * ทั้งซื้อเงินสดและผ่อน · ไม่บอกเวลาส่งถึงบนเว็บ · ผ่อนแบบส่ง = ทีมงานแจ้งขั้นตอนทำสัญญาทางไลน์ (ไม่ระบุวิธี)
   */
  deliveryRadiusKm: 100,
  deliveryCarriers: ['EMS', 'Grab', 'LINE MAN'],
} as const;

/** "EMS, Grab หรือ LINE MAN" — ใช้ในประโยค */
export const DELIVERY_CARRIERS_TEXT = `${shopInfo.deliveryCarriers.slice(0, -1).join(', ')} หรือ ${shopInfo.deliveryCarriers.at(-1)}`;
/** "ส่งฟรีในระยะไม่เกิน 100 กม." */
export const FREE_DELIVERY_TEXT = `ส่งฟรีในระยะไม่เกิน ${shopInfo.deliveryRadiusKm} กม.`;

/**
 * ขั้นตอนผ่อนชุดเดียวของทั้งเว็บ — หน้าวิธีซื้อและผ่อน (/how-it-works) และหน้าผ่อนไอโฟนลพบุรี
 * (ร่างข้อความ 28 พ.ย. หมวด 4 · เจ้าของอนุมัติ 30 พ.ย.)
 */
export const INSTALLMENT_STEPS = [
  {
    title: 'เลือกเครื่องที่ถูกใจ',
    description: 'ดูราคาและค่างวดของทุกเครื่องได้ในหน้าสินค้า ทั้งมือ 1 และมือ 2',
  },
  {
    title: 'ทักแชทหรือโทรหาร้าน',
    description: 'บอกงบและอาชีพ เจ้าหน้าที่จะประเมินและแจ้งเรทที่ได้ให้ ไม่มีค่าใช้จ่าย',
  },
  {
    title: 'เลือกดาวน์และจำนวนงวด',
    description: 'บางเครื่องฟรีดาวน์ เครื่องอื่นดาวน์ตามที่หน้าเครื่องแสดง ผ่อนได้สูงสุด 15 งวด',
  },
  {
    // ร่างข้อความจัดส่ง 30 พ.ย. หมวด 2 (เจ้าของอนุมัติ "ตามร่างทั้งหมด")
    title: 'รับเครื่องที่ร้าน หรือให้ส่ง',
    description: `มาที่ร้านพร้อมบัตรประชาชนตัวจริง เซ็นสัญญา ชำระดาวน์ รับเครื่องกลับบ้านได้ในวันเดียว ใช้เวลาไม่เกิน 30 นาที · อยู่ไม่เกิน ${shopInfo.deliveryRadiusKm} กม. ส่งให้ฟรี`,
  },
] as const;

/**
 * ข้อความรีวิวจริงจากลูกค้า (หน้าแรก ส่วน "รีวิวจากลูกค้าจริง") — เจ้าของร้านเป็นคนใส่เอง 3–5 รายการ.
 * ห้ามแต่งรีวิวขึ้นมาเอง · ว่าง = ไม่แสดงกล่องรีวิวเลย (ไม่มีข้อความตัวอย่างหลุดขึ้นเว็บ)
 * ตัวอย่างรูปแบบ: { name: 'คุณเอ (ลพบุรี)', text: 'ข้อความจากรีวิว Google', source: 'Google' }
 */
/** ประโยคแรกของย่อหน้าแนะนำร้านบนหน้าแรก (copy.home.shopSummary) */
const SHOP_SUMMARY_LEAD = `${shopInfo.shortName} ร้านขาย iPhone มือ 1 และมือ 2 ในลพบุรี`;

export const customerReviews: readonly { name: string; text: string; source: 'Google' | 'Facebook' }[] = [];

/** LINE OA deep-link พร้อมข้อความ prefill — ใช้ handle จาก shopInfo เสมอ */
export function lineOaMessageUrl(text: string): string {
  const handle = shopInfo.lineHandle.replace(/^@/, '');
  return `https://line.me/R/oaMessage/%40${handle}/?${encodeURIComponent(text)}`;
}

/**
 * ลิงก์ "แชร์สินค้า" — ชี้ไป share endpoint ของ API ที่เสิร์ฟ Open Graph
 * (SPA เป็น client-render ล้วน LINE/Facebook จึงไม่เห็น meta ที่ usePageMeta ใส่)
 * endpoint จะเด้งคนจริงต่อไปที่ /products/:id ทันที
 */
export function productShareUrl(productId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.bestchoicephone.com';
  return `${origin}/api/shop/share/${encodeURIComponent(productId)}`;
}

/**
 * ลิงก์ Messenger พร้อม ref ต่อเครื่อง — webhook ฝั่ง API อ่าน `p:<productId>`
 * แล้วโพสต์โน้ตในห้องแชทให้ทีมงานรู้ว่าลูกค้ามาจากเครื่องไหน
 *
 * `pageHandle` มาจาก GET /api/shop/public-config/shop (username ที่เจ้าของกรอก
 * ในหน้า Settings หรือถอยไปใช้ pageId) — **ห้าม hardcode ในไฟล์นี้** เพราะจะทำให้
 * เจ้าของแก้เองไม่ได้และปุ่มถูกซ่อนถาวร. คืน null เมื่อยังไม่ได้ตั้งค่า Facebook เลย
 */
export function messengerRefUrl(
  productId: string,
  pageHandle: string | null | undefined,
): string | null {
  if (!pageHandle) return null;
  return `https://m.me/${encodeURIComponent(pageHandle)}?ref=${encodeURIComponent(`p:${productId}`)}`;
}

/** ข้อความ prefill ตอนทักไลน์จากหน้าสินค้า — จุดแก้เดียวของทั้ง 2 ปุ่ม */
export function lineProductPrefill(
  displayName: string,
  imeiLast4: string | undefined,
  shareUrl: string,
): string {
  const tail = imeiLast4 ? ` (${imeiLast4})` : '';
  return `สนใจ ${displayName}${tail} ${shareUrl}`;
}

export const copy = {
  common: {
    loading: 'กำลังโหลด…',
    error: 'เกิดข้อผิดพลาด',
    retry: 'ลองใหม่',
    cancel: 'ยกเลิก',
    save: 'บันทึก',
    confirm: 'ยืนยัน',
    close: 'ปิด',
    next: 'ถัดไป',
    back: 'กลับ',
    viewAll: 'ดูทั้งหมด',
    contactLine: 'ทักไลน์',
  },

  home: {
    // \n = จุดตัดบรรทัดที่เจ้าของเคาะ (2026-11-27): "บัตรประชาชน" ต้องไม่ถูกแยกกลางคำ · คำเดิมทุกคำ
    // บรรทัดสุดท้ายเป็นบรรทัดเน้นสี ต่อท้ายด้วยยอดดาวน์ตามสต๊อก ("ดาวน์เริ่ม X บาท" — useDownFloor) ใน HomeHero
    heroTitle: 'ผ่อน iPhone\nใช้บัตรประชาชนใบเดียว\nไม่เช็กบูโร',
    /** ต่อท้ายบรรทัดสุดท้ายแทนยอดดาวน์เมื่อยังไม่รู้ยอด (กำลังโหลด / API ล่ม) — ห้ามมีตัวเลขดาวน์ */
    heroTitleNoDownSuffix: 'ไม่ต้องมีผู้ค้ำ',
    // "มือสองรับประกันร้าน 60 วัน" ไม่อยู่ตรงนี้แล้ว — ซ้ำกับป้ายใต้ปุ่ม (เจ้าของ 2026-11-27)
    // เจ้าของขอให้สั้นลง 28 พ.ย. 2569 — "ร้านมือถือลพบุรี" ซ้ำกับบรรทัดเหนือพาดหัว จึงตัดออก
    heroDescription: 'ของแท้ 100% ผ่อนได้ทุกอาชีพ รับเครื่องวันนี้',
    /**
     * ย่อหน้าตอบตรง ๆ ใต้ส่วนหัว: ร้านคืออะไร อยู่ไหน เปิดกี่โมง ติดต่อทางไหน — ให้ Google/AI
     * ตอบคำถามเรื่องร้านได้ (ผลตรวจ SEO ข้อ 12 · เจ้าของเลือกแบบเต็ม 27 พ.ย. 2569 แล้วขอให้สั้นลง 28 พ.ย.:
     * ที่อยู่เหลือชื่อถนน และไม่พูดเรื่องผ่อนซ้ำกับส่วนหัว — ที่อยู่เต็มยังอยู่ในหน้าติดต่อและ JSON-LD ของร้าน)
     * ข้อเท็จจริงมาจาก shopInfo ทั้งหมด ⇒ แก้ถนน/เวลา/ช่องทางที่เดียว ย่อหน้านี้ตามเอง
     */
    shopSummaryLead: SHOP_SUMMARY_LEAD,
    shopSummary:
      `${SHOP_SUMMARY_LEAD} อยู่${shopInfo.street} ${shopInfo.hours} ` +
      `ทักไลน์ ${shopInfo.lineHandle} หรือโทร ${shopInfo.phoneDisplay}`,
    featuredTitle: 'รุ่นยอดนิยม',
    whyUsTitle: `ทำไมเลือก ${shopInfo.shortName}`,
    servicesTitle: 'บริการของเรา',
    servicesDescription: 'ครบทุกเรื่องมือถือ ซื้อ ผ่อน แลก หรือขายคืน จบที่ร้านเดียว',
    serviceBuyTitle: 'ซื้อ/ผ่อน iPhone',
    serviceBuyDescription: 'เครื่องผ่านตรวจ 30 จุด ผ่อนได้บัตรประชาชนใบเดียว สูงสุด 15 งวด',
    serviceBuyCta: 'ดูสินค้า',
    serviceSellTitle: 'ขาย/เทิร์น iPhone',
    serviceSellDescription:
      'รู้ราคาทันทีออนไลน์ เลือกได้ทั้งขายรับเงินสด หรือเทิร์นแลกเครื่องใหม่ได้ราคาเพิ่ม',
    serviceSellCta: 'เช็คราคา',
    visitTitle: 'มาหาเราที่ร้าน',
    visitDescription: 'ร้านอยู่ลพบุรี ลองเครื่องจริงก่อนตัดสินใจ ทีมงานช่วยดูให้ทุกขั้น',
    visitNavigateCta: 'นำทางด้วย Google Maps',
    visitLineCta: 'นัดหมายทางไลน์',
  },

  catalog: {
    pageTitle: 'สินค้าทั้งหมด',
    // แบนเนอร์หัวหน้ารายการสินค้า — คำที่เจ้าของเลือก (2026-11-27) · ทุกคำเป็นตัวหนังสือจริง ไม่ฝังในรูป
    // บรรทัดบน: แต่ละสมาชิกเป็นกลุ่มคำที่ห้ามตัดกลาง (จอแคบขึ้นบรรทัดใหม่ทั้งกลุ่ม)
    bannerTitle: ['iPhone มือ 1', 'กับมือ 2'],
    // บรรทัดล่าง (สีเขียว) = ยอดดาวน์ตามสต๊อก ("ดาวน์เริ่ม X บาท" — useDownFloor) + วลีนี้
    bannerMonths: 'ผ่อนสูงสุด 15 งวด',
    // ยังไม่รู้ยอดดาวน์ (กำลังโหลด / API ล่ม) = ไม่บอกตัวเลข ใช้วลีนี้แทน (ความยาวใกล้กัน บรรทัดไม่ขยับ)
    bannerNoDownLead: 'ไม่ต้องมีผู้ค้ำ',
    bannerChips: ['ใช้บัตรประชาชนใบเดียว', 'มือ 2 รับประกันร้าน 60 วัน', 'ไม่เช็กเครดิตบูโร'],
    filterBrand: 'ยี่ห้อ',
    filterCondition: 'สภาพ',
    filterPrice: 'ราคา',
    sortPopular: 'ยอดนิยม',
    sortPriceAsc: 'ราคาต่ำ → สูง',
    sortPriceDesc: 'ราคาสูง → ต่ำ',
    emptyTitle: 'ไม่พบสินค้าตามตัวกรอง',
    emptyDescription: 'ลองเปลี่ยนยี่ห้อหรือช่วงราคา',
    emptyFreeDownTitle: 'ยังไม่มีเครื่องฟรีดาวน์ตามตัวกรองนี้',
    emptyFreeDownDescription: 'ลองเอาเครื่องหมายถูกที่ช่อง "ฟรีดาวน์" ออก เพื่อดูเครื่องทั้งหมด',
    // ตัวกรองเงินดาวน์เป็นบาท (สเปค 2026-11-25 หัวข้อ 5–6)
    downLabel: 'เงินดาวน์',
    downUnit: 'บาท',
    foundWithDown: (count: number, down: number) =>
      `พบ ${count} เครื่องที่ดาวน์ได้ด้วยเงิน ฿${formatNumber(down)}`,
    foundFreeDown: (count: number) => `พบ ${count} เครื่องฟรีดาวน์`,
    /** บรรทัดท้ายรายการสถานะ ② — `from` = เงินดาวน์น้อยสุดที่ทำให้เครื่องถัดไปขึ้น */
    overBudget: (count: number, down: number, from: number | null) =>
      `อีก ${count} เครื่องต้องดาวน์มากกว่า ฿${formatNumber(down)}` +
      (from != null ? ` (เริ่มที่ ฿${formatNumber(from)})` : ''),
    showAll: 'ดูทั้งหมด',
    emptyDownTitle: (down: number) => `เงินดาวน์ ฿${formatNumber(down)} ยังไม่พอ`,
    emptyDownDescription: (from: number) => `ดาวน์ต่ำสุดเริ่มที่ ฿${formatNumber(from)}`,
    seeFreeDown: 'ดูเครื่องฟรีดาวน์',
    clearDown: 'ล้างเงินดาวน์',
    clearAll: 'ล้างตัวกรองทั้งหมด',
    downHint:
      'ใส่เงินดาวน์ที่มี ระบบจะแสดงทุกเครื่องที่ดาวน์ได้ · ไม่ใส่ = ดาวน์ขั้นต่ำของแต่ละเครื่อง',
  },

  product: {
    // reserveCta ("จองเครื่องนี้ 15 นาที") ถูกลบ 2026-08-31 — ร้านไม่มีบริการจอง
    // ห้ามเพิ่มกลับโดยไม่มีระบบจองจริงรองรับ (คีย์ค้าง = โฆษณาบริการที่ไม่มี)
    // B5 T12b: honest sold-out copy — same wording as ProductCard's
    // 'out' tone (see shop-catalog.service.ts smartStockCount(0)) so the
    // message is identical whether a customer sees it on a listing card
    // or lands directly on a sold-out model's permalink.
    soldOutNotice: 'หมดสต็อก — ทักแชทเช็ครอบเข้าใหม่',
    soldOutLineCta: 'ทักแชทเช็ครอบเข้าใหม่',
    specTitle: 'รายละเอียดสินค้า',
    conditionAFull: 'เกรด A — สภาพดีมาก เหมือนใหม่',
    conditionBFull: 'เกรด B — สภาพใช้งาน มีรอยเล็กน้อย',
    conditionCFull: 'เกรด C — สภาพมีรอย หรือตำหนิ',
    askLineCta: 'สอบถามเครื่องนี้ทางไลน์',
    shareCta: 'แชร์เครื่องนี้',
    shareCopied: 'คัดลอกลิงก์แล้ว',
    shareFailed: 'คัดลอกลิงก์ไม่สำเร็จ',
    askMessengerCta: 'ทักเรื่องเครื่องนี้ทาง Messenger',
    branchLabel: 'เครื่องอยู่ที่',
    accessoriesLabel: 'อุปกรณ์ที่ได้',
    cosmeticLabel: 'ตำหนิที่แจ้งไว้',
    qcTitle: 'ผลตรวจสภาพเครื่อง',
    qcPassed: 'ผ่าน',
    qcFailed: 'ไม่ผ่าน',
  },

  orders: {
    pageTitle: 'คำสั่งซื้อของฉัน',
    emptyTitle: 'ยังไม่มีคำสั่งซื้อ',
    emptyDescription: 'ลองดูสินค้าและสั่งซื้อดูครับ',
  },

  orderDetail: {
    breadcrumbList: 'คำสั่งซื้อของฉัน',
    productTitle: 'สินค้า',
    shippingAddressTitle: 'ที่อยู่จัดส่ง',
    // คำสั่งซื้อแบบรับที่ร้าน (ร่างข้อความจัดส่ง 30 พ.ย. หมวด 4)
    pickupTitle: 'รับเครื่องที่ร้าน',
    pickupFeeLabel: 'รับที่ร้านลพบุรี',
    shippingFeeLabel: 'ค่าจัดส่ง',
    freeLabel: 'ฟรี',
    paymentInfoTitle: 'ข้อมูลการชำระเงิน',
    paymentChannelLabel: 'ช่องทางชำระ',
    paidAtLabel: 'ชำระเมื่อ',
    trackingTitle: 'หมายเลขพัสดุ',
    cancelCta: 'ยกเลิก',
    refundCta: 'ขอคืนเงิน',
    confirmCancel: 'ยืนยันการยกเลิกคำสั่งซื้อ?',
    confirmRefund: 'ยืนยันขอคืนเงินสำหรับคำสั่งซื้อนี้?',
  },

  sell: {
    pageTitle: 'ขาย/เทิร์น iPhone',
    description:
      'ขายหรือเทิร์น iPhone ในลพบุรี เช็กราคาประเมินออนไลน์ แล้วนำเครื่องมาตรวจที่ร้าน',
    quoteCta: 'เช็คราคา ขาย/เทิร์น',
    sellerName: 'ชื่อ-นามสกุล',
    sellerPhone: 'เบอร์โทร (10 หลัก)',
    submitSuccessCash: 'ยืนยันการขายแล้ว ทีมงานจะติดต่อนัดวันเข้าร้าน',
    submitSuccessExchange: 'ยืนยันเทิร์นแล้ว ทีมงานจะติดต่อนัดวัน มาเลือกเครื่องใหม่ที่ร้านได้เลย',
    submitError: 'ส่งข้อมูลไม่สำเร็จ กรุณาลองใหม่',
    quoteError: 'ประเมินราคาไม่สำเร็จ',
    priceCondition:
      'ราคายืนยันจริงตอนตรวจเครื่องที่ร้าน คุณปฏิเสธได้ ไม่มีค่าใช้จ่าย',
    modelUnavailable: 'รุ่นนี้ยังไม่เปิดรับซื้อออนไลน์ ทักไลน์สอบถามราคาได้เลย',
    statusTitle: 'สถานะรายการ',
    statusNotFound: 'ไม่พบข้อมูลรายการ',
    acceptPrice: 'ยอมรับราคา',
    rejectPrice: 'ปฏิเสธ',
    followUp: 'ทีมงานจะติดต่อนัดวันเข้าร้านทาง LINE/โทรศัพท์',
    quotedTitle: 'ราคาขายสดโดยประมาณ',
    cashOption: 'ขายรับเงินสด',
    exchangeOption: 'เทิร์นแลกเครื่องใหม่',
    exchangeCreditNote: 'เครดิตเทิร์นใช้เป็นส่วนลดซื้อเครื่องในร้าน ไม่จ่ายเป็นเงินสด',
  },

  // หน้าแรก /sell (เจ้าของเลือกแบบ ข 2026-11-27 "เข้าใจง่าย และไม่ยาว") — ข้อความเฉพาะหน้านี้ หนึ่งบรรทัดหนึ่งเรื่อง
  // ประโยคราคายืนยัน / เครดิตเทิร์น / ที่อยู่ / เวลาเปิด ใช้คีย์เดิมของ sell และ contact (หน้าอื่นใช้ร่วม ไม่ทำสำเนา)
  sellLanding: {
    eyebrow: shopInfo.name,
    title: 'ขายหรือเทิร์น iPhone',
    lead: 'รู้ราคาประเมินก่อนมาร้าน',
    cta: 'เริ่มเช็กราคา',
    notes: ['ไม่ต้องสมัครสมาชิก', 'ไม่ต้องถ่ายรูปเครื่อง'],
    stepsTitle: '3 ขั้นตอน',
    step1Title: 'เลือกรุ่น แล้วตอบสภาพเครื่อง',
    step2Title: 'นำเครื่องมาที่ร้าน',
    step3Title: 'เลือกขายสด หรือเทิร์น',
    cashNote: 'ขายสด รับเงินที่ร้านหลังตรวจเครื่อง',
  },

  howItWorks: {
    pageTitle: 'วิธีซื้อและผ่อน',
    intro: `ซื้อเครื่องกับ ${shopInfo.shortName} ง่ายๆ 4 ขั้นตอน ใช้บัตรประชาชนใบเดียว ไม่เช็กบูโร`,
    stepsTitle: '4 ขั้นตอนง่ายๆ',
    faqTitle: 'คำถามที่พบบ่อย',
    faq1Q: 'ไม่มีบัตรเครดิตผ่อนได้ไหม',
    faq1A: 'ผ่อนได้ครับ ใช้บัตรประชาชนใบเดียว ไม่เช็กบูโร ไม่ต้องใช้บัตรเครดิต และไม่ต้องมีผู้ค้ำ',
    faq2Q: 'ผ่อนได้กี่งวด',
    faq2A: 'เลือกได้สูงสุด 15 งวด จำนวนงวดที่เลือกได้ของแต่ละเครื่องดูได้ที่หน้าเครื่องนั้น ส่วนเรทที่ได้ ทักแชทแล้วเจ้าหน้าที่จะประเมินให้',
    faq3Q: 'ต้องดาวน์เท่าไร',
    faq3A: 'บางเครื่องไม่ต้องวางดาวน์ (ฟรีดาวน์) เครื่องอื่นดาวน์ตามที่หน้าเครื่องแสดง ยิ่งดาวน์เยอะ ค่างวดยิ่งถูก',
    faq4Q: 'ถ้าผ่อนไม่ไหวทำอย่างไร',
    faq4A: 'ติดต่อทีมงานผ่าน LINE ทันที เรามีทางช่วยเช่น ยืดงวด ลดยอด หรือคืนเครื่อง',
    faq5Q: 'ซื้อเงินสดถูกกว่าไหม',
    faq5A: 'ราคาเครื่องเท่ากันทั้งเงินสดและผ่อน แต่ผ่อนจะมีค่าดอกเบี้ยบวกเพิ่ม',
  },

  // รับที่ร้าน หรือส่งฟรีไม่เกิน 100 กม. (เจ้าของ 30 พ.ย. — ร่างข้อความจัดส่ง หมวด 1 อนุมัติ "ตามร่างทั้งหมด")
  // ที่อยู่หน้าเว็บ /shipping คงเดิม (ลิงก์เก่า + หน้าที่ Google เก็บไว้ยังเปิดได้)
  shipping: {
    pageTitle: 'รับเครื่องและจัดส่ง',
    metaDescription: `รับเครื่องที่ร้าน ${shopInfo.shortName} ลพบุรี หรือ${FREE_DELIVERY_TEXT} ด้วย ${shopInfo.deliveryCarriers.join(', ')} ทั้งซื้อเงินสดและผ่อน — ที่อยู่และเวลาเปิดร้าน`,
    intro1: `รับเครื่องที่หน้าร้าน ${shopInfo.shortName} ลพบุรี หรือให้ร้านส่งฟรีถึงบ้านในระยะไม่เกิน ${shopInfo.deliveryRadiusKm} กม. จากร้าน ได้ทั้งซื้อเงินสดและผ่อน`,
    intro2:
      'รับที่ร้าน: ลูกค้าผ่อนนำบัตรประชาชนตัวจริงมาด้วย เพื่อยืนยันตัวตนและเซ็นสัญญา · ให้ส่ง: ทักไลน์บอกที่อยู่ ทีมงานเช็กระยะทาง และแจ้งขั้นตอนยืนยันตัวตนและทำสัญญาให้',
    methodsTitle: 'วิธีรับเครื่อง',
    branchPickupName: 'รับเครื่องที่สาขาลพบุรี',
    branchPickupFee: 'ฟรี',
    branchPickupEta: 'พร้อมรับทันที',
    branchPickupDescription: 'รับเครื่องที่ร้าน ตรวจเครื่องได้ละเอียดก่อนรับกลับบ้าน',
    deliveryName: 'ส่งถึงบ้าน',
    deliveryFee: 'ฟรี',
    deliveryEta: `ระยะไม่เกิน ${shopInfo.deliveryRadiusKm} กม. จากร้าน`,
    deliveryDescription: `ส่งด้วย ${DELIVERY_CARRIERS_TEXT} ทักไลน์บอกที่อยู่ ทีมงานแจ้งวิธีส่งและเวลาที่เครื่องจะถึง`,
    branchTitle: 'ที่ตั้งสาขาลพบุรี',
    branchAddress: shopInfo.address,
    branchHours: shopInfo.hours,
  },

  returns: {
    pageTitle: 'การเปลี่ยนเครื่องและการรับประกัน',
    intro:
      `${shopInfo.shortName} ใส่ใจคุณภาพและความพอใจของลูกค้า หากพบปัญหาสามารถติดต่อทีมงานได้ทันทีผ่าน LINE`,
    warrantyTitle: 'มือ 2 รับประกันร้าน 60 วัน',
    warrantyBody:
      'เครื่องมือ 2 รับประกันจากร้าน 60 วัน ครอบคลุมการใช้งานปกติ หากเครื่องมีปัญหาจากอุปกรณ์ภายใน ทางร้านจะซ่อมหรือเปลี่ยนเครื่องให้ฟรี · เครื่องใหม่ใช้ประกันศูนย์ของผู้ผลิต',
    refundTitle: 'เปลี่ยนเครื่องภายใน 7 วัน',
    refundBody:
      'เครื่องมีตำหนิหรือใช้งานผิดปกติภายใน 7 วันหลังรับเครื่อง นำเครื่องพร้อมอุปกรณ์ครบชุดมาที่ร้าน ทีมงานตรวจแล้วเปลี่ยนเครื่องรุ่นเดียวกันให้ · เปลี่ยนได้เฉพาะเครื่องที่มีตำหนิ ไม่รับเปลี่ยนกรณีเปลี่ยนใจ',
    contactTitle: 'วิธีติดต่อ',
    contactBody: 'แจ้งเปลี่ยนเครื่อง/เคลมประกันผ่าน LINE หรือโทรเข้าสาขา ทีมงานพร้อมช่วยเหลือทุกวัน',
    lineCta: `ทักไลน์ ${shopInfo.lineHandle}`,
    phoneCta: `โทร ${shopInfo.phoneDisplay}`,
  },

  about: {
    pageTitle: 'เกี่ยวกับเรา',
    storyTitle: 'เรื่องราวของเรา',
    storyP1:
      `${shopInfo.name} เริ่มต้นที่ลพบุรีในปี 2020 ด้วยความตั้งใจของเจ้าของร้านที่อยากให้คนในพื้นที่เข้าถึงมือถือคุณภาพได้ง่าย โดยไม่ต้องเดินทางไกลหรือใช้บัตรเครดิต`,
    storyP2:
      'เราดูแลลูกค้าด้วยหลักการง่ายๆ ของแท้ โปร่งใส และดูแลใกล้ชิด เราเลือกเครื่องทุกเครื่องด้วยตัวเอง ตรวจ 30 จุด ก่อนส่งต่อให้ลูกค้า',
    timelineTitle: 'เส้นทางของเรา',
    milestone1Year: '2020',
    milestone1Title: 'ก่อตั้งร้าน',
    milestone1Description: 'เปิดสาขาแรกที่ลพบุรี เน้นขาย iPhone ทั้งมือ 1 และมือ 2 คุณภาพ',
    milestone2Year: '2022',
    milestone2Title: 'เริ่มบริการผ่อน',
    milestone2Description: 'เปิดผ่อนบัตรประชาชนใบเดียว ช่วยลูกค้าเข้าถึงได้ง่ายขึ้น',
    milestone4Year: '2026',
    milestone4Title: 'เปิดระบบออนไลน์',
    milestone4Description: 'เว็บไซต์ใหม่ ดูเครื่องที่มีในร้านและเช็คค่างวดได้ตลอด 24 ชม.',
    valuesTitle: 'คุณค่าของเรา',
    value1Title: 'ของแท้ 100%',
    value1Description: 'ทุกเครื่องตรวจสอบจริง แกะกล่อง ซีเรียลตรงกับตัวเครื่อง',
    value2Title: 'มือ 2 ประกันร้าน 60 วัน',
    value2Description: 'เครื่องใหม่ใช้ประกันศูนย์ หลังซื้อไปแล้วมีปัญหา ติดต่อเราได้ทันที',
    value3Title: 'บริการในพื้นที่',
    value3Description: `รับเครื่องที่ร้านลพบุรี หรือให้${FREE_DELIVERY_TEXT}`,
  },

  contact: {
    pageTitle: 'ติดต่อเรา',
    intro: `ทีมงาน ${shopInfo.shortName} ยินดีให้คำปรึกษา ตอบข้อสงสัยเรื่องเครื่อง การผ่อน และบริการต่างๆ`,
    lineTitle: 'LINE Official',
    lineHandle: shopInfo.lineHandle,
    lineCta: 'เปิดแชท',
    lineDescription: 'ตอบไวในเวลาทำการ ส่งรูป/คลิปให้ดูเครื่องได้',
    phoneTitle: 'โทรศัพท์',
    phoneNumber: shopInfo.phoneDisplay,
    phoneCta: 'โทร',
    phoneDescription: 'รับสายทุกวัน 10:00 - 19:00 น.',
    addressTitle: 'ที่อยู่และเวลาทำการ',
    address: shopInfo.address,
    hours: shopInfo.hours,
  },

  login: {
    pageTitle: 'เข้าสู่ระบบ',
    intro: 'ใช้บัญชี LINE ที่ผูกกับร้านเพื่อดูออเดอร์และทำรายการต่อ',
    lineCta: 'เข้าสู่ระบบด้วย LINE',
    disabledTitle: 'การเข้าสู่ระบบยังไม่เปิดใช้งาน',
    disabledDescription:
      'ระบบล็อกอินออนไลน์กำลังเตรียมเปิดให้บริการ ระหว่างนี้ทักไลน์ร้านได้เลย ทีมงานช่วยเช็คออเดอร์และสัญญาให้ได้ทุกเรื่อง',
    notLinkedTitle: 'ยังไม่พบบัญชีลูกค้าที่ผูกกับ LINE นี้',
    // คำตัดสินเจ้าของ 30 พ.ย. 2026 (กระดาน 14): ทีมงานผูก LINE ให้ไม่ได้ — ลูกค้ายืนยันเองในแชท LINE น้องเบส · ห้ามชี้ไป LINE ร้าน
    notLinkedDescription:
      'LINE นี้ยังไม่ได้ยืนยันตัวตนกับร้าน ยืนยันได้ในแชท LINE น้องเบส ส่งข้อความใดก็ได้ แล้วกด "เริ่มยืนยันตัวตน" จากนั้นกลับมาเข้าสู่ระบบอีกครั้ง',
    notLinkedPhonePrompt: 'อยากดูสัญญาหรือค่างวดตอนนี้?',
    // ทางเข้าหน้า "สัญญาของฉัน" (CRM ก้อน 3 · กระดาน 13)
    or: 'หรือ',
    phoneCta: 'ดูสัญญาด้วยเบอร์โทร',
    phoneNote: 'ไม่ต้องใช้ LINE · ยืนยันด้วยรหัสทาง SMS',
    errorTitle: 'เข้าสู่ระบบไม่สำเร็จ',
    errorDescription: 'เกิดข้อผิดพลาดระหว่างเข้าสู่ระบบ ลองใหม่อีกครั้ง หรือทักไลน์แจ้งทีมงาน',
    loggingIn: 'กำลังเข้าสู่ระบบ…',
    backToLogin: 'กลับไปหน้าเข้าสู่ระบบ',
  },

  // หน้ารุ่น /products/<slug> (ผลตรวจ SEO ข้อ 9) — ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 (ร่าง จ1)
  modelPage: {
    summary: (count: number, newFrom: number | null, usedFrom: number | null) =>
      [
        `พร้อมขาย ${count} เครื่อง`,
        newFrom != null ? `มือ 1 เริ่ม ฿${formatNumber(newFrom)}` : null,
        usedFrom != null ? `มือ 2 เริ่ม ฿${formatNumber(usedFrom)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    // ปุ่มกรองตาม mockup ที่อนุมัติ ("ทั้งหมด 6 · มือ 1 · 1 · มือ 2 · 5")
    filterAll: (count: number) => `ทั้งหมด ${count}`,
    filterNew: (count: number) => `มือ 1 · ${count}`,
    filterUsed: (count: number) => `มือ 2 · ${count}`,
    soldOut: (model: string) =>
      `ตอนนี้ ${model} หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้`,
    soldOutCta: 'ทักไลน์',
    // ข้อความเดียวกับการ์ด "ฝากหา" (WaitlistCard) ต่อด้วยชื่อรุ่น
    soldOutLinePrefill: (model: string) => `อยากได้รุ่นนี้ครับ/ค่ะ: ${model}`,
    relatedTitle: 'รุ่นใกล้เคียงที่มีตอนนี้',
    // ประโยคเดียวกับการ์ดโหลดไม่สำเร็จของหน้าสินค้า (ProductDetailPage)
    loadError:
      'โหลดข้อมูลสินค้าไม่สำเร็จ อาจเป็นเพราะเน็ตหลุดหรือระบบขัดข้องชั่วคราว ลองใหม่อีกครั้งได้เลย',
  },

  notFound: {
    pageTitle: 'ไม่พบหน้านี้',
    description: 'ลิงก์อาจพิมพ์ผิดหรือหน้าถูกย้ายไปแล้ว ลองกลับไปหน้าแรกหรือดูสินค้าทั้งหมด',
    homeCta: 'กลับหน้าแรก',
    productsCta: 'ดูสินค้าทั้งหมด',
  },
} as const;
