import { useId } from 'react';
import type { LiffPurchase } from '@installment/shared';
import LiffWarrantyCard from './LiffWarrantyCard';

interface Props {
  heading: string;
  purchases: LiffPurchase[];
  terms: string[];
}

/** รายการเครื่องที่ซื้อสด/ไฟแนนซ์นอก (CRM ก้อน 2) — ใช้ทั้งหน้าลูกค้าซื้อสดและท้ายหน้าสัญญา (คำตัดสินเจ้าของ 29 พ.ย.) */
export default function LiffPurchasesSection({ heading, purchases, terms }: Props) {
  const headingId = `purchases-${useId()}`;
  return (
    <section aria-labelledby={headingId} className="relative z-[1] mt-8 px-5 space-y-3.5">
      <div className="flex items-center gap-3">
        <h2 id={headingId} className="text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground leading-snug">
          {heading}
        </h2>
        <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
      </div>
      {purchases.map((p) => (
        <LiffWarrantyCard
          key={p.saleId}
          device={p.device}
          terms={terms}
          purchase={{ saleId: p.saleId, saleType: p.saleType }}
        />
      ))}
    </section>
  );
}
