import { Link } from 'react-router';
import {
  Calculator,
  FileCheck,
  Lock,
  Check,
  AlarmClock,
  BadgePercent,
  QrCode,
  MessageCircle,
  ShieldCheck,
} from '@/lib/icons';
import ShopLayout from '@/components/layout/ShopLayout';
import { Button, Card, CardBody, Container, Section, Stack } from '@/components';
import { shopInfo } from '@/lib/copy';
import { usePageMeta } from '@/hooks/usePageMeta';

/**
 * Transparency page — answers the questions installment customers actually
 * worry about (interest, ownership, device lock, late payment) in plain Thai.
 * Every claim here mirrors real system behavior; final terms always follow
 * the signed contract (disclaimer at the bottom).
 */

interface TermSection {
  icon: React.ReactNode;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const SECTIONS: TermSection[] = [
  {
    icon: <Calculator className="size-6" aria-hidden="true" />,
    title: 'ดอกเบี้ยและค่างวด — เห็นตัวเลขจริงก่อนตัดสินใจ',
    paragraphs: [
      'เราใช้ดอกเบี้ยแบบคงที่ (flat rate) — ค่างวดเท่ากันทุกเดือนตั้งแต่งวดแรกถึงงวดสุดท้าย ไม่มีดอกเบี้ยลอยตัว ไม่มีค่าธรรมเนียมแอบแฝง',
      'ก่อนตัดสินใจ คุณกดลองปรับจำนวนงวด (สูงสุด 15 งวด) และเงินดาวน์ในเครื่องคิดค่างวดบนหน้าสินค้าได้เลย ตัวเลขที่เห็นคือประมาณการจากระบบจริงของเรา ไม่ใช่ตัวเลขโฆษณา',
    ],
    bullets: [
      'ค่างวดรวมภาษีมูลค่าเพิ่มแล้ว — ไม่มีบวกเพิ่มทีหลัง',
      'เงินดาวน์ขึ้นกับรุ่นเครื่องและจำนวนงวดที่เลือก — เห็นชัดในเครื่องคิดค่างวด',
      'ราคาเครื่องเงินสดกับผ่อนเท่ากัน ส่วนต่างคือดอกเบี้ยตามงวดเท่านั้น',
    ],
  },
  {
    icon: <FileCheck className="size-6" aria-hidden="true" />,
    title: 'กรรมสิทธิ์เครื่อง — ของคุณทันทีที่ผ่อนครบ',
    paragraphs: [
      `ระหว่างผ่อน กรรมสิทธิ์เครื่องเป็นของ ${shopInfo.shortName} ตามสัญญาเช่าซื้อ และโอนเป็นของคุณโดยอัตโนมัติทันทีที่ชำระงวดสุดท้าย ไม่ต้องทำเรื่องเพิ่ม ไม่มีค่าโอน`,
      'คุณใช้เครื่องได้ปกติทุกอย่างตั้งแต่วันแรก — ถ่ายรูป ลงแอป ใช้งานเต็มที่เหมือนเครื่องของตัวเอง',
    ],
  },
  {
    icon: <Lock className="size-6" aria-hidden="true" />,
    title: 'ระบบดูแลเครื่อง (MDM) — ล็อคเมื่อไหร่ ปลดเมื่อไหร่',
    paragraphs: [
      'เครื่องผ่อนทุกเครื่องติดตั้งระบบดูแลเครื่อง (MDM) ตามมาตรฐานร้านผ่อน ระบบนี้ไม่เข้าถึงรูปถ่าย ข้อความ หรือแอปส่วนตัวของคุณ — ใช้เพื่อดูแลสถานะเครื่องระหว่างผ่อน และระบุพิกัดเครื่องได้เฉพาะกรณีจำเป็นตามสัญญา เช่น เครื่องสูญหายหรือค้างชำระ',
      'เครื่องจะถูกล็อคการใช้งานชั่วคราว เฉพาะกรณีค้างชำระและติดต่อไม่ได้ หรือผิดนัดชำระที่ตกลงกันไว้ — ไม่มีการล็อคแบบสุ่มหรือล็อคทั้งที่จ่ายตรงเวลา',
    ],
    bullets: [
      'จ่ายตรงเวลา = ไม่มีวันโดนล็อค',
      'ถ้าโดนล็อค: ชำระยอดค้างแล้ว เจ้าหน้าที่จะปลดล็อคให้',
      'ผ่อนครบ: ถอนระบบออกให้ เครื่องเป็นของคุณ 100%',
    ],
  },
  {
    icon: <AlarmClock className="size-6" aria-hidden="true" />,
    title: 'ถ้าจ่ายช้า หรือเดือนนี้ไม่ไหว — คุยกันได้ก่อนเสมอ',
    paragraphs: [
      'ชำระล่าช้ามีค่าปรับตามที่ระบุในสัญญา แต่สิ่งที่เราอยากให้ทำที่สุดคือ ทักไลน์มาก่อนถึงวันครบกำหนด — ทีมงานช่วยหาทางออกได้จริง เช่น เลื่อนวันนัดชำระ ปรับแผนงวด หรือกรณีจำเป็นจริงๆ ก็คืนเครื่องเพื่อปิดภาระ',
      'การแจ้งล่วงหน้าไม่มีผลเสียใดๆ — ลูกค้าที่คุยกับเราก่อนได้เงื่อนไขที่ดีกว่าการเงียบหายเสมอ',
    ],
  },
  {
    icon: <BadgePercent className="size-6" aria-hidden="true" />,
    title: 'ปิดยอดก่อนกำหนด — ลดดอกเบี้ยงวดที่ยังไม่ถึงกำหนด 50%',
    paragraphs: [
      // ข้อ G (ร่างข้อความ 28 พ.ย. · อนุมัติ 30 พ.ย.): ลูกค้ายังปิดยอดเองใน LINE ไม่ได้ ⇒ "ทักไลน์หรือมาที่ร้าน" ไว้ก่อน
      // วันที่หน้า LINE ของลูกค้าเปิดให้ปิดยอดเอง เปลี่ยนต้นประโยคกลับเป็น "ผ่าน LINE ด้วยตัวเอง — ระบบคำนวณยอดปิดให้ทันที"
      'อยากปิดยอดเร็ว? ทำได้ทุกเมื่อ ทักไลน์หรือมาที่ร้าน ทีมงานคำนวณยอดปิดให้ ลดดอกเบี้ย 50% เฉพาะงวดที่ยังไม่ถึงกำหนด ส่วนงวดที่ถึงกำหนดแล้วชำระเต็มจำนวน (เงื่อนไขปัจจุบัน) ชำระเสร็จสัญญาปิดและกรรมสิทธิ์โอนเป็นของคุณทันที',
    ],
  },
  {
    icon: <QrCode className="size-6" aria-hidden="true" />,
    title: 'จ่ายค่างวดง่าย มีหลักฐานทุกครั้ง',
    paragraphs: [
      'ชำระผ่าน LINE ได้ตลอด — สแกน QR พร้อมเพย์ บัตรเดบิต/เครดิต หรือโมบายแบงก์กิ้ง ระบบออกใบเสร็จให้ทุกรายการ ดาวน์โหลดย้อนหลังได้ และดูประวัติการผ่อนทั้งหมดได้ใน LINE',
    ],
    bullets: [
      'ใบเสร็จอิเล็กทรอนิกส์ทุกงวด ตรวจสอบย้อนหลังได้',
    ],
  },
];

export default function InstallmentTermsPage() {
  usePageMeta(
    `เงื่อนไขผ่อน iPhone กับ ${shopInfo.shortName}`,
    `เงื่อนไขและรายละเอียดการผ่อน iPhone กับ ${shopInfo.shortName} ลพบุรี — ดาวน์ ค่างวด เอกสารที่ใช้ และขั้นตอนอนุมัติ`,
  );

  return (
    <ShopLayout>
      <Section padding="md">
        <Container narrow>
          <Stack gap={8} className="leading-snug">
            <div className="text-center space-y-3">
              <ShieldCheck className="size-12 text-brand-green mx-auto" aria-hidden="true" />
              <h1 className="text-2xl md:text-4xl font-bold leading-snug">
                ผ่อนแบบรู้ทุกอย่างก่อนเซ็น
              </h1>
              <p className="text-sm md:text-base text-muted-foreground max-w-xl mx-auto">
                เราเชื่อว่าลูกค้าที่เข้าใจเงื่อนไขครบคือลูกค้าที่ผ่อนจบ —
                นี่คือทุกเรื่องที่ควรรู้ก่อนตัดสินใจ เขียนแบบตรงไปตรงมา ไม่มีตัวหนังสือเล็กๆ ซ่อนไว้
              </p>
            </div>

            <Stack gap={4}>
              {SECTIONS.map((s, i) => (
                <Card key={i} variant="outlined">
                  <CardBody className="space-y-3 leading-snug">
                    <div className="flex items-center gap-3">
                      <span className="size-11 rounded-xl bg-mint-tint text-brand-green-dark flex items-center justify-center shrink-0">
                        {s.icon}
                      </span>
                      <h2 className="font-semibold text-base md:text-lg leading-snug">{s.title}</h2>
                    </div>
                    {s.paragraphs.map((p, j) => (
                      <p key={j} className="reading-block text-muted-foreground">
                        {p}
                      </p>
                    ))}
                    {s.bullets && (
                      <ul className="space-y-1.5">
                        {s.bullets.map((b, j) => (
                          <li key={j} className="flex gap-2 text-sm leading-snug">
                            <Check className="size-4 text-brand-green shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardBody>
                </Card>
              ))}
            </Stack>

            <p className="text-xs text-muted-foreground text-center leading-snug">
              ข้อมูลในหน้านี้สรุปเพื่อความเข้าใจง่าย — เงื่อนไขที่มีผลผูกพันคือสัญญาที่คุณอ่านและลงนามที่สาขา
              ซึ่งทีมงานจะอธิบายให้ฟังทุกข้อก่อนเซ็นเสมอ
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Button asChild variant="primary" size="lg" fullWidth>
                <Link to="/products">ดูสินค้า + ลองคำนวณค่างวด</Link>
              </Button>
              <Button asChild variant="line" size="lg" fullWidth>
                <a href={shopInfo.lineUrl} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" aria-hidden="true" />
                  มีคำถาม? ทักไลน์ได้เลย
                </a>
              </Button>
            </div>
          </Stack>
        </Container>
      </Section>
    </ShopLayout>
  );
}
