import { Smartphone, User } from '@/lib/icons';
import type { LiffPurchase } from '@installment/shared';
import LiffPurchasesSection from './LiffPurchasesSection';

interface Props {
  customerName: string;
  purchases: LiffPurchase[];
  terms: string[];
  lineId: string | null;
}

/** ลูกค้าที่ไม่มีสัญญาผ่อนแต่มีเครื่องซื้อสด/ไฟแนนซ์นอก (CRM ก้อน 2 · แบบหน้าจอกระดาน CashBuyer) — เดิมหน้าขึ้น "ไม่มีสัญญา" แล้วจบ */
export default function LiffCashBuyerView({ customerName, purchases, terms, lineId }: Props) {
  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background">
      <div className="relative mx-auto max-w-[430px] pb-16">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border/50 bg-background/85 px-5 py-3.5 backdrop-blur-xl">
          <h1 className="text-[13px] font-medium leading-snug text-foreground">เครื่องของฉัน</h1>
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {customerName.charAt(0) || <User className="size-4" aria-hidden="true" />}
          </span>
        </header>

        <section className="px-5 pt-6">
          <div className="text-xs leading-snug text-muted-foreground">สวัสดี</div>
          <div className="text-[17px] font-medium leading-snug text-foreground">คุณ{customerName}</div>
          <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-snug text-muted-foreground">
            <Smartphone className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            คุณไม่มีสัญญาผ่อนที่ใช้งานอยู่ · เครื่องที่ซื้อกับร้าน {purchases.length} เครื่อง
          </p>
        </section>

        <LiffPurchasesSection heading="ประกันเครื่อง" purchases={purchases} terms={terms} />

        <section className="mt-6 px-5">
          <a
            href={`/liff/profile${lineId ? `?lineId=${encodeURIComponent(lineId)}` : ''}`}
            className="flex min-h-11 items-center justify-center rounded-2xl border border-border/50 bg-card text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            โปรไฟล์ของฉัน
          </a>
        </section>
      </div>
    </div>
  );
}
