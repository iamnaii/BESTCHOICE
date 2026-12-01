import { FINANCE_BRANCH_PHONE } from '@installment/shared';
import { shopInfo } from './copy';

/**
 * CRM ก้อน 3 — ข้อความทั้งหมดของหน้า "สัญญาของฉัน" (mockup 15 กระดาน เจ้าของผ่าน 30 พ.ย. 2026 — ตัวอักษรต่อตัวอักษร)
 * ข้อความที่ mockup ไม่มีติดคอมเมนต์ `// ใหม่` และอยู่ในหัวข้อท้ายแผน ข-2 ให้เจ้าของทวน
 * เบอร์ (คำตัดสินเจ้าของ ①): รหัส/ค่างวด/ชำระ/ปิดยอด = finance · เครื่อง/ประกัน/ซ่อม = shop
 */
export const PORTAL_PHONES = {
  finance: FINANCE_BRANCH_PHONE,
  shop: { display: shopInfo.phoneDisplay, href: shopInfo.phoneHref },
} as const;

export const portalCopy = {
  backToContract: 'สัญญาของฉัน',
  loading: 'กำลังโหลด…', // ใหม่ (ข้อความสำหรับโปรแกรมอ่านหน้าจอ)
  titles: {
    verify: 'ยืนยันตัวตน',
    home: 'สัญญาของฉัน',
    pay: 'ชำระค่างวด',
    payoff: 'ปิดยอดก่อนกำหนด',
    history: 'ประวัติชำระเงินและใบเสร็จ',
    warranty: 'ประกันและเคสของฉัน',
    profile: 'ข้อมูลของฉัน',
  },

  verify: {
    eyebrow: 'สัญญาของฉัน',
    title: 'ดูสัญญาและค่างวดด้วยเบอร์โทร',
    lead: 'ระบบจะส่งรหัส 6 หลักทาง SMS ไปที่เบอร์ที่ให้ไว้ตอนซื้อ ไม่ต้องล็อกอิน LINE',
    stepPhone: 'ขั้นที่ 1 จาก 2',
    stepCode: 'ขั้นที่ 2 จาก 2',
    phoneHeading: 'เบอร์โทร',
    phoneLabel: 'เบอร์โทรที่ให้ไว้กับร้าน',
    phoneHint: 'ใช้เบอร์เดียวกับที่ให้ไว้ตอนทำสัญญาหรือตอนซื้อเครื่อง',
    phoneInvalid: 'กรุณากรอกเบอร์โทร 10 หลัก เช่น 081-234-5678', // ใหม่
    sendCta: 'ส่งรหัส OTP',
    sendNote: 'รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง',
    benefitsTitle: 'ยืนยันแล้วทำอะไรได้บ้าง',
    benefits: [
      'ดูค่างวดและงวดถัดไป',
      'ชำระค่างวดหรือปิดยอดด้วย QR',
      'ประวัติชำระและดาวน์โหลดใบเสร็จ',
      'ประกันเครื่องและเคสซ่อม',
    ],
    lineNote: 'ผ่อนกับเราและใช้ LINE น้องเบสอยู่แล้ว ดูสัญญาในแชทได้เหมือนเดิม',
    changePhone: 'เปลี่ยนเบอร์',
    codeHeading: 'รหัส OTP',
    codeTitle: 'กรอกรหัส 6 หลัก',
    sentTo: (phone: string) => `ส่งรหัสไปที่ ${phone} แล้ว`,
    codeLabel: 'รหัส OTP',
    codeInvalid: 'กรุณากรอกรหัส 6 หลัก', // ใหม่
    wrongCode: (remaining: number) => `รหัสไม่ถูกต้อง · เหลือลองได้อีก ${remaining} ครั้ง`,
    remember: 'จำเครื่องนี้ 30 วัน',
    // ใหม่ — เจ้าของผ่าน 30 พ.ย. (review m1: แทนข้อความ mockup "…ออกจากระบบเมื่อปิดเบราว์เซอร์" — Chrome Android / Safari iOS
    // คืน cookie ของ session หลังปิดแท็บได้ และแถว session ฝั่ง API อยู่ 12 ชม. ⇒ สัญญาว่า "ปิดแล้วออก" ไม่จริงบนมือถือ)
    rememberHint:
      'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
    verifyCta: 'ยืนยันรหัส',
    resendIn: (countdown: string) => `ขอรหัสใหม่ได้ในอีก ${countdown}`,
    resendCta: 'ขอรหัสใหม่', // ใหม่
    noSmsLead: 'ไม่ได้รับ SMS ภายใน 2 นาที? โทรหาสาขา',
    lockedTitle: 'รหัสนี้ใช้ไม่ได้แล้ว',
    lockedBody: 'ใส่รหัสผิดครบ 3 ครั้ง ระบบพักรหัสนี้ไว้เพื่อความปลอดภัย',
    budgetTitle: 'ส่งรหัสไม่ได้ชั่วคราว',
    budgetBody: 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
    budgetNote: 'ส่งได้อีกครั้งหลังเที่ยงคืน',
    expiredTitle: 'ยืนยันตัวตนอีกครั้ง',
    expiredBody: 'เพื่อความปลอดภัยของข้อมูลสัญญา กรุณากรอกเบอร์และรหัสใหม่',
    expiredCta: 'ยืนยันด้วยเบอร์โทร',
  },

  home: {
    greeting: (firstName: string) => `สวัสดี คุณ${firstName}`,
    profileLink: 'ข้อมูลของฉัน',
    contractSub: (contractNumber: string, totalMonths: number) =>
      `สัญญา ${contractNumber} · ผ่อน ${totalMonths} งวด`,
    pickContract: 'เลือกสัญญา', // ใหม่ (ลูกค้ามีหลายสัญญา)
    status: {
      ACTIVE: 'กำลังผ่อน',
      OVERDUE: 'ค้างชำระ', // ใหม่
      DEFAULT: 'ค้างชำระ', // ใหม่
      COMPLETED: 'ผ่อนครบแล้ว', // ใหม่
      EARLY_PAYOFF: 'ปิดยอดแล้ว', // ใหม่
      OTHER: 'สิ้นสุดสัญญา', // ใหม่
    },
    journeyLabel: 'สถานะของสัญญา', // ใหม่ (ชื่อรายการสำหรับโปรแกรมอ่านหน้าจอ)
    stepDone: (label: string) => `${label} (เสร็จแล้ว)`,
    nextLabel: (no: number, total: number) => `งวดถัดไป · งวดที่ ${no} จาก ${total}`,
    amount: (baht: string) => `${baht} บาท`,
    dueLine: (date: string, days: string) => `ครบกำหนด ${date} · ${days}`,
    daysLeft: (n: number) => `อีก ${n} วัน`,
    dueToday: 'วันนี้', // ใหม่
    daysOverdue: (n: number) => `เลยกำหนด ${n} วัน`, // ใหม่
    paidOf: (paid: number, total: number) => `ชำระแล้ว ${paid} จาก ${total} งวด`,
    payCta: 'ชำระค่างวดตอนนี้',
    payoffCta: 'ปิดยอดก่อนกำหนด · ลดดอกเบี้ย',
    scheduleTitle: 'ตารางชำระเงิน',
    scheduleRow: (no: number, date: string) => `งวดที่ ${no} · ${date}`,
    schedulePaid: 'ชำระแล้ว',
    scheduleNext: (baht: string) => `${baht} · งวดถัดไป`,
    showAll: (n: number) => `ดูทั้ง ${n} งวด`,
    showLess: 'ย่อตาราง', // ใหม่
    warrantyTitle: 'ประกันเครื่อง',
    historyLink: 'ประวัติชำระเงิน',
    receiptsLink: 'ใบเสร็จของฉัน',
    contractPdf: 'สัญญา (PDF)',
    contactLead: 'สอบถามเรื่องค่างวด โทร',
  },

  devices: {
    title: 'เครื่องของฉัน',
    boughtCash: (date: string) => `ซื้อเงินสด ${date}`,
    boughtFinance: (date: string) => `ซื้อผ่านไฟแนนซ์ ${date}`, // ใหม่
    installedWithUs: (contractNumber: string) => `ผ่อนกับเรา (${contractNumber})`,
    statusChip: {
      IN_SHOP_WARRANTY: 'อยู่ในประกันร้าน',
      IN_MANUFACTURER: 'อยู่ในประกันศูนย์',
      EXPIRED: 'หมดประกันแล้ว',
    },
    shopWarrantyDays: (days: number) => `ประกันร้าน ${days} วัน`,
    until: (date: string) => `ถึง ${date}`,
    shopWarrantyCompact: (days: number, date: string) => `ประกันร้าน ${days} วัน ถึง ${date}`,
    manufacturerCompact: (date: string) => `ประกันศูนย์ ถึง ${date}`,
    homeLine: {
      IN_SHOP_WARRANTY: (date: string) => `อยู่ในประกันร้าน · ถึง ${date}`,
      IN_MANUFACTURER: (date: string) => `อยู่ในประกันศูนย์ · ถึง ${date}`,
      EXPIRED: 'หมดประกันแล้ว',
    },
    timelineExchange: '7 วันแรก เปลี่ยนเครื่องได้',
    timelineRepair: 'หลังจากนั้น ซ่อม',
    timelineToday: 'วันนี้',
    timelineCompact: '7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม',
    timelineAria: (exchangeUntil: string) =>
      `ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง ${exchangeUntil} หลังจากนั้นซ่อม`, // ใหม่ (โปรแกรมอ่านหน้าจอ)
    exchangeNote: (date: string) =>
      `ถ้าพบตำหนิ เปลี่ยนเครื่องได้ถึง ${date} · นำเครื่องและกล่องมาที่สาขาที่ซื้อ`,
    receipt: 'ใบเสร็จ',
    terms: 'เงื่อนไขประกัน',
    termsClose: 'ปิด', // ใหม่
    helpLead: 'เครื่องมีปัญหา? ทัก LINE',
    helpMid: 'หรือโทร',
    upsellLead: 'อยากผ่อนเครื่องใหม่?',
    upsellCta: 'เช็คยอดผ่อนทันที',
  },

  empty: {
    title: 'ยังไม่พบสัญญาหรือเครื่องที่ซื้อกับเรา',
    body: (phone: string) =>
      `เบอร์ ${phone} อาจไม่ใช่เบอร์ที่ให้ไว้ตอนซื้อ หรือร้านยังไม่ได้บันทึกการซื้อของคุณ`,
    contactCta: 'ติดต่อร้าน',
    logoutRetry: 'ออกจากระบบแล้วลองเบอร์อื่น',
    notBoughtLead: 'ยังไม่เคยซื้อกับเรา?',
    notBoughtBody: 'ดูเครื่องพร้อมขายและยอดผ่อนต่อเดือนได้ที่',
    notBoughtCta: 'เช็คยอดผ่อนทันที',
  },

  pay: {
    title: (no: number, contractNumber: string) =>
      `ชำระค่างวด งวดที่ ${no} · สัญญา ${contractNumber}`,
    amount: (baht: string) => `${baht} บาท`,
    scanHint: 'สแกนด้วยแอปธนาคาร หรือบันทึกภาพหน้าจอแล้วเปิดในแอปธนาคาร',
    openCta: 'ชำระด้วย QR', // ใหม่ (QR อยู่หน้า PaySolutions — แสดงในหน้าเราไม่ได้)
    qrValidity: 'QR ใช้ได้ 30 นาที', // ใหม่ (แทน "QR ใช้ได้ถึง 15:12 น.")
    opening: 'กำลังเปิดหน้าชำระเงิน…', // ใหม่
    autoNote: 'ระบบเลือกงวดที่ค้างเก่าที่สุดให้เอง · เงินเข้าแล้วใบเสร็จจะอยู่ใน "ใบเสร็จของฉัน"',
    nothingDue: 'ไม่มีงวดค้างชำระ', // ใหม่
    waitingTitle: 'กำลังรอการชำระเงิน',
    waitingBody: 'หน้านี้เปลี่ยนเองเมื่อเงินเข้า ไม่ต้องกดอะไรเพิ่ม',
    successTitle: 'ชำระเงินสำเร็จ',
    successBody: 'ระบบบันทึกการชำระเรียบร้อยแล้ว',
    rowItem: 'รายการ',
    itemInstallment: (no: number) => `ค่างวด งวดที่ ${no}`,
    itemPayoff: 'ปิดยอดสัญญา', // ใหม่
    rowAmount: 'ยอดชำระ',
    rowNext: 'งวดถัดไป',
    viewReceipts: 'ดูใบเสร็จของฉัน',
    backToContract: 'กลับไปดูสัญญา',
    failTitle: 'การชำระเงินไม่สำเร็จ',
    failCausesLead: 'สาเหตุที่เป็นไปได้:',
    failCauses: [
      'ยอดเงินในบัญชีไม่เพียงพอ',
      'QR Code หมดอายุ (ใช้ได้ 30 นาที)',
      'การเชื่อมต่อขัดข้อง ลองใหม่อีกครั้ง',
    ],
    reference: (ref: string) => `เลขอ้างอิง: ${ref}`,
    retry: 'ลองอีกครั้ง',
    limitTitle: 'สร้าง QR ครบจำนวนแล้ว',
    limitTail: 'ลองใหม่ภายหลัง หรือโทรหาสาขา',
    timeoutTitle: 'ยังไม่ได้รับผลการชำระ', // ใหม่
    timeoutBody: 'ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที', // ใหม่
    checkAgain: 'ตรวจอีกครั้ง', // ใหม่
  },

  payoff: {
    savings: (savings: string, full: string) => `ประหยัด ${savings} บาท จากยอดเต็ม ${full} บาท`,
    cta: 'ชำระเพื่อปิดสัญญาทันที',
    detailsTitle: 'รายละเอียดยอดปิด',
    remainingRow: 'งวดคงเหลือ',
    remainingValue: (n: number) => `${n} งวด`,
    baseRow: 'ยอดเต็มก่อนหักส่วนลด',
    creditRow: 'หักยอดชำระบางส่วน', // ข้อความเดียวกับหน้า LINE (mockup ไม่มีแถวนี้ — แสดงเมื่อ > 0)
    lateFeeRow: 'ค่าปรับค้างชำระ',
    totalRow: 'ยอดที่ต้องชำระ',
    baht: (baht: string) => `${baht} บาท`,
    minusBaht: (baht: string) => `−${baht} บาท`,
    footnote: 'ยอดปิดคิดใหม่ทุกวัน · เปิด QR ปิดยอดได้ทีละใบ ถ้าสร้างไว้แล้วให้ใช้ใบเดิมจนหมดเวลา',
  },

  history: {
    tabHistory: 'ประวัติชำระเงิน',
    tabReceipts: 'ใบเสร็จของฉัน',
    tabsLabel: 'เลือกหน้า', // ใหม่ (ชื่อกลุ่มแท็บสำหรับโปรแกรมอ่านหน้าจอ)
    contractHeading: (contractNumber: string) => `สัญญา ${contractNumber}`,
    installment: (no: number) => `งวดที่ ${no}`,
    dateMethod: (date: string, method: string) => (method ? `${date} · ${method}` : date),
    withLateFee: (fee: string) => `รวมค่าปรับ ${fee}`,
    summary: (paid: number, total: number, sum: string) =>
      `ชำระแล้ว ${paid} จาก ${total} งวด · รวม ${sum} บาท`,
    methods: {
      QR_EWALLET: 'QR พร้อมเพย์',
      ONLINE_GATEWAY: 'QR พร้อมเพย์',
      CASH: 'เงินสดที่สาขา',
      BANK_TRANSFER: 'โอนเงิน',
      CREDIT_BALANCE: 'หักจากยอดชำระเกิน', // ใหม่
      CARD: 'บัตรที่สาขา', // ใหม่
    } as Record<string, string>,
    empty: 'ยังไม่มีประวัติชำระ', // ข้อความเดียวกับหน้า LINE
  },

  receipts: {
    line: (label: string, baht: string) => `${label} · ${baht} บาท`,
    pdf: 'PDF',
    pdfAria: (receiptNumber: string) => `เปิดใบเสร็จ ${receiptNumber} (PDF) ในแท็บใหม่`, // ใหม่ (โปรแกรมอ่านหน้าจอ)
    noFile: 'ยังไม่มีไฟล์', // ใหม่
    note: 'กด PDF แล้วใบเสร็จเปิดในแท็บใหม่ บันทึกหรือส่งต่อได้จากแท็บนั้น',
    empty: 'ยังไม่มีใบเสร็จ', // ข้อความเดียวกับหน้า LINE
  },

  warranty: {
    casesTitle: 'เคสของฉัน',
    caseTitle: (device: string, outcome: string | null) =>
      outcome ? `${device} · ${outcome}` : device,
    caseSub: (caseNumber: string, date: string) => `เคส ${caseNumber} · อัปเดตล่าสุด ${date}`, // ใหม่ (API ไม่มีวันรับเรื่อง)
    caseMeta: (branch: string, cost: string) => `${branch} · ค่าใช้จ่าย: ${cost}`, // ข้อความเดียวกับหน้า LINE (mockup ไม่มี)
    stepsLabel: 'ขั้นตอน', // ข้อความเดียวกับหน้า LINE
    devicesTitle: 'ประกันของฉัน',
    noDevices: 'ยังไม่มีเครื่องที่ซื้อกับเรา', // ใหม่
  },

  profile: {
    title: 'ข้อมูลของฉัน',
    nameRow: 'ชื่อ',
    phoneRow: 'เบอร์โทร',
    deviceRow: 'เครื่องนี้',
    rememberedUntil: (date: string) => `จำไว้ถึง ${date}`,
    notRemembered: 'ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง', // ใหม่ — เจ้าของผ่าน 30 พ.ย. (ไม่ได้ติ๊กจำเครื่อง · review m1)
    editLead: 'ต้องการแก้ชื่อหรือเบอร์ ติดต่อสาขา',
    logout: 'ออกจากระบบ',
    logoutAll: 'ออกจากระบบทุกเครื่อง',
    logoutAllHint: 'ใช้เมื่อเคยยืนยันในเครื่องคนอื่น หรือมือถือหาย',
    confirmTitle: 'ออกจากระบบทุกเครื่อง?',
    confirmBody: 'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    confirmCta: 'ออกทุกเครื่อง',
    cancel: 'ยกเลิก',
  },
} as const;
