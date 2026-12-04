import type { ReactNode } from 'react';
import Decimal from 'decimal.js';
import { toast } from 'sonner';
import type { AvailableTradeInCredit, GfinSaleCalculation } from '@installment/shared';
import { AlertCircle } from '@/lib/icons';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { PosPrice, PosSaleType } from '../posPrice';
import { GFIN_CALCULATING_MESSAGE } from '../saveBlocker';

export interface MoneySummaryProps {
  saleType: PosSaleType;
  price: PosPrice;
  /** ส่วนลดที่กรอกเอง ไม่รวมโบนัสเทิร์น */
  discount: number;
  netAmount: number;
  /** เฉพาะเงินสด */
  tradeInCredit?: AvailableTradeInCredit | null;
  cashDue: number;
  finance?: {
    isGfin: boolean;
    /** GFIN can be quoted now (device chosen and net > 0). false = no GFIN section at all; the blocker says why. */
    gfinQuotable: boolean;
    downPayment: number;
    transferAmount: number | null;
    gfinCalculation?: GfinSaleCalculation;
    gfinError?: string;
    onGfinRetry?: () => void;
  };
  blocker: string | null;
  isSubmitting: boolean;
  onSubmit: () => void;
  onReset: () => void;
}

const baht = (n: number | string) => `${Number(n).toLocaleString()} ฿`;
const neg = (n: number | string) => `-${Number(n).toLocaleString()} ฿`;

function Row({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm leading-snug">
      <span className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
        {label}
      </span>
      <span className={`tabular-nums ${strong ? 'font-semibold text-foreground' : 'font-medium'}`}>
        {value}
      </span>
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <div className="pt-1 text-xs leading-snug text-muted-foreground">{children}</div>;
}

function Total({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
      <span className="text-sm font-semibold leading-snug text-foreground">{label}</span>
      <span className="text-2xl font-bold leading-snug text-primary tabular-nums">{value}</span>
    </div>
  );
}

/** "คัดลอก" next to a number staff type into GFIN — copies the plain number (no commas). */
function CopyAmount({ value, label }: { value: string; label: string }) {
  const { copy } = useCopyToClipboard();
  const plain = String(Number(value));
  return (
    <button
      type="button"
      data-ui-control="button"
      aria-label={`คัดลอก${label} ${Number(value).toLocaleString()}`}
      onClick={async () => {
        if (await copy(plain)) toast.success('คัดลอกแล้ว');
        else toast.error('คัดลอกไม่สำเร็จ');
      }}
      className="min-h-11 shrink-0 rounded-lg border border-primary/40 bg-card px-3 text-sm font-medium leading-snug text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
    >
      คัดลอก
    </button>
  );
}

function GfinBlock({ finance }: { finance: NonNullable<MoneySummaryProps['finance']> }) {
  const { gfinCalculation: c, gfinError, onGfinRetry } = finance;
  if (gfinError) {
    return (
      <div role="alert" className="space-y-2 text-sm leading-snug text-destructive">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{gfinError}</span>
        </div>
        {onGfinRetry && (
          <button
            type="button"
            data-ui-control="button"
            onClick={onGfinRetry}
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-muted"
          >
            ลองใหม่
          </button>
        )}
      </div>
    );
  }
  if (!c) {
    return (
      <div className="text-sm leading-snug text-muted-foreground">{GFIN_CALCULATING_MESSAGE}</div>
    );
  }
  // What staff key into GFIN's form (owner 4/12/2569, แบบ ก — same figures as the staff tool).
  const priceIn = c.gfinPriceIn ?? c.gfinSubmitPrice;
  const hasPriceParts =
    c.gfinListPrice !== undefined && c.gfinOver !== undefined && c.gfinListDiscount !== undefined;
  const shopTotal = new Decimal(c.downAmountActual).plus(c.netTransferToShop).toString();
  return (
    <>
      <Heading>ลูกค้าจ่ายที่ร้านวันนี้</Heading>
      <Row label="เงินดาวน์ที่ต้องรับ" value={baht(c.downAmountActual)} strong />
      <section
        aria-label="กรอกในระบบ GFIN ตามนี้"
        className="mt-1 space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3"
      >
        <div className="text-sm font-semibold leading-snug text-primary">กรอกในระบบ GFIN ตามนี้</div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm leading-snug text-muted-foreground">
              ราคาสินค้า (ยอดหลังส่วนลด)
            </div>
            <div className="text-xl font-bold leading-snug text-foreground tabular-nums">
              {baht(priceIn)}
            </div>
            {hasPriceParts && (
              <div className="text-xs leading-snug text-muted-foreground tabular-nums">
                ใบราคา {Number(c.gfinListPrice).toLocaleString()} · Over{' '}
                {Number(c.gfinOver).toLocaleString()} · ส่วนลด{' '}
                {Number(c.gfinListDiscount).toLocaleString()}
              </div>
            )}
          </div>
          <CopyAmount value={priceIn} label="ราคาสินค้า" />
        </div>
        <Row label="ดาวน์ %" value={`${c.downPct}% (ขั้นต่ำ)`} />
        <div className="flex items-center justify-between gap-2 text-sm leading-snug">
          <span className="text-muted-foreground">วางดาวน์ (ดาวน์จริงในระบบ GFIN)</span>
          <span className="flex items-center gap-2">
            <span className="font-medium tabular-nums">{baht(c.downAmountByFormula)}</span>
            <CopyAmount value={c.downAmountByFormula} label="วางดาวน์" />
          </span>
        </div>
        <Row label="ยอดจัดสินเชื่อที่ GFIN ต้องขึ้น" value={baht(c.financedAmount)} />
      </section>
      <Heading>GFIN โอนให้ร้าน</Heading>
      <Row label="ยอดจัด GFIN" value={baht(c.financedAmount)} />
      <Row label={`ค่าคอมร้าน ${c.shopCommissionPct}%`} value={baht(c.shopCommissionAmount)} />
      <Row label="หักค่าทำสัญญา" value={baht(c.contractFee)} />
      <Total label="ยอดโอนสุทธิจาก GFIN" value={baht(c.netTransferToShop)} />
      <Row label="ร้านได้รวม (ดาวน์ + ยอดโอน)" value={baht(shopTotal)} />
    </>
  );
}

export default function MoneySummary({
  saleType,
  price,
  discount,
  netAmount,
  tradeInCredit,
  cashDue,
  finance,
  blocker,
  isSubmitting,
  onSubmit,
  onReset,
}: MoneySummaryProps) {
  const isGfin = saleType === 'EXTERNAL_FINANCE' && !!finance?.isGfin;
  const netIsTotal = saleType === 'CASH';
  // No price for this sale type → only the price row ("—") and the blocker; every other figure would be made up.
  const hasPrice = price.amount !== null;
  // GFIN section on screen: only when it can be quoted (otherwise "calculating" would never end).
  const showGfin = isGfin && !!finance?.gfinQuotable;
  // The GFIN section already says it (calculating / error) — don't print it again under the button.
  const blockerInGfin =
    showGfin &&
    blocker !== null &&
    (finance?.gfinError
      ? blocker === finance.gfinError
      : !finance?.gfinCalculation && blocker === GFIN_CALCULATING_MESSAGE);
  const showBlocker = blocker !== null && !isSubmitting && !blockerInGfin;
  const showFinance = saleType === 'EXTERNAL_FINANCE' && !!finance && (!isGfin || showGfin);

  return (
    <Card className="border-border/60 shadow-md">
      <CardHeader>
        <div className="text-sm font-semibold leading-snug text-foreground">สรุปเงิน</div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <Row label={price.label} value={price.amount === null ? '—' : baht(price.amount)} />
          {hasPrice && discount > 0 && <Row label="ส่วนลด" value={neg(discount)} />}
          {hasPrice &&
            saleType === 'CASH' &&
            tradeInCredit &&
            Number(tradeInCredit.bonusAmount) > 0 && (
              <Row label="โบนัสเทิร์น" value={neg(tradeInCredit.bonusAmount)} />
            )}
          {hasPrice &&
            (netIsTotal && !tradeInCredit ? (
              <Total label="ยอดสุทธิ" value={baht(netAmount)} />
            ) : (
              <Row label="ยอดสุทธิ" value={baht(netAmount)} strong />
            ))}

          {hasPrice && saleType === 'CASH' && tradeInCredit && (
            <>
              <Row label="ชำระด้วยมูลค่าเครื่องเทิร์น" value={neg(tradeInCredit.baseAmount)} />
              <Total label="ยอดชำระเพิ่ม" value={baht(cashDue)} />
            </>
          )}

          {hasPrice && showFinance && finance && (
            <div className="space-y-2 border-t border-border/50 pt-2">
              {isGfin ? (
                <GfinBlock finance={finance} />
              ) : (
                <>
                  <Row label="เงินดาวน์" value={baht(finance.downPayment)} />
                  <Total
                    label="ยอดที่ไฟแนนซ์ต้องโอน"
                    value={finance.transferAmount === null ? '—' : baht(finance.transferAmount)}
                  />
                </>
              )}
            </div>
          )}
        </div>

        <div className="mt-6 space-y-2">
          {showBlocker && (
            <div
              role="status"
              className="flex items-start gap-2 text-sm leading-snug text-warning-strong"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>ยังบันทึกไม่ได้: {blocker}</span>
            </div>
          )}
          <button
            type="button"
            data-ui-control="button"
            onClick={onSubmit}
            disabled={blocker !== null || isSubmitting}
            className="min-h-11 w-full rounded-xl bg-primary py-3 text-sm font-semibold leading-snug text-primary-foreground shadow-sm transition-all hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50"
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="size-4 animate-spin rounded-full border-b-2 border-primary-foreground" />
                กำลังบันทึก...
              </span>
            ) : (
              'บันทึกการขาย'
            )}
          </button>
          <button
            type="button"
            data-ui-control="button"
            onClick={onReset}
            className="min-h-11 w-full rounded-xl py-2.5 text-sm leading-snug text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
          >
            ล้างข้อมูล
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
