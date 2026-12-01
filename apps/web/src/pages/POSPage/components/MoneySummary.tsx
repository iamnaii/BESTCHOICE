import type { ReactNode } from 'react';
import type { AvailableTradeInCredit, GfinSaleCalculation } from '@installment/shared';
import { AlertCircle } from '@/lib/icons';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { PosPrice, PosSaleType } from '../posPrice';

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
      <span className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
      <span className={`tabular-nums ${strong ? 'font-semibold text-foreground' : 'font-medium'}`}>{value}</span>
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

function GfinBlock({ finance }: { finance: NonNullable<MoneySummaryProps['finance']> }) {
  const { gfinCalculation: c, gfinError, onGfinRetry } = finance;
  if (gfinError) {
    return (
      <div role="alert" className="space-y-2 text-sm leading-snug text-destructive">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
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
    return <div className="text-sm leading-snug text-muted-foreground">กำลังคำนวณยอด GFIN…</div>;
  }
  const discounted = Number(c.downDiscountApplied) > 0;
  return (
    <>
      <Heading>ลูกค้าจ่ายที่ร้านวันนี้</Heading>
      {discounted ? (
        <>
          <Row label={`ดาวน์ตามสัญญา ${c.downPct}%`} value={baht(c.downAmountByFormula)} />
          <Row label="ส่วนลดดาวน์ที่ใช้" value={neg(c.downDiscountApplied)} />
          <Row label="เงินดาวน์ที่ต้องรับ" value={baht(c.downAmountActual)} strong />
        </>
      ) : (
        <Row label={`เงินดาวน์ (${c.downPct}% ตามสัญญา)`} value={baht(c.downAmountActual)} />
      )}
      <Heading>GFIN โอนให้ร้าน</Heading>
      <Row label="ราคาส่ง GFIN" value={baht(c.gfinSubmitPrice)} />
      <Row label="ยอดจัด GFIN" value={baht(c.financedAmount)} />
      <Row label={`ค่าคอมร้าน ${c.shopCommissionPct}%`} value={baht(c.shopCommissionAmount)} />
      <Row label="หักค่าทำสัญญา" value={baht(c.contractFee)} />
      <Total label="ยอดโอนสุทธิจาก GFIN" value={baht(c.netTransferToShop)} />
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

  return (
    <Card className="border-border/60 shadow-md">
      <CardHeader>
        <div className="text-sm font-semibold leading-snug text-foreground">สรุปเงิน</div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <Row label={price.label} value={price.amount === null ? '—' : baht(price.amount)} />
          {discount > 0 && <Row label="ส่วนลด" value={neg(discount)} />}
          {saleType === 'CASH' && tradeInCredit && Number(tradeInCredit.bonusAmount) > 0 && (
            <Row label="โบนัสเทิร์น" value={neg(tradeInCredit.bonusAmount)} />
          )}
          {netIsTotal && !tradeInCredit ? (
            <Total label="ยอดสุทธิ" value={baht(netAmount)} />
          ) : (
            <Row label="ยอดสุทธิ" value={baht(netAmount)} strong />
          )}

          {saleType === 'CASH' && tradeInCredit && (
            <>
              <Row label="ชำระด้วยมูลค่าเครื่องเทิร์น" value={neg(tradeInCredit.baseAmount)} />
              <Total label="ยอดชำระเพิ่ม" value={baht(cashDue)} />
            </>
          )}

          {saleType === 'EXTERNAL_FINANCE' && finance && (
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
          {blocker !== null && !isSubmitting && (
            <div
              role="status"
              className="flex items-start gap-2 text-sm leading-snug text-warning-strong"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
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
