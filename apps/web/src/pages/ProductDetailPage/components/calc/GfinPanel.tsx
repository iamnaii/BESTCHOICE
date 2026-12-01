import { NumberInput } from '@/components/ui/NumberInput';
import { useState, type ReactNode } from 'react';
import { ChevronDown, Lock } from '@/lib/icons';
import { gfinDownPctOptions, type GfinDeviceOrigin } from '@installment/shared';
import { deviceOriginLabel } from '@/components/product/DeviceDisclosureSummary';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { GfinQuote, GfinSettingsApi } from '../../utils/gfinQuote';
import type { ResolvedGfin } from '../../utils/resolveQuotes';
import { MonthsSelect } from './MonthsSelect';
import {
  DetailRow,
  DownCallout,
  HintLine,
  NoticeBox,
  ResultBox,
  formatBaht,
  formatPct,
  formatTHB,
} from './CalcRows';

type AvailableQuote = Extract<GfinQuote, { available: true }>;

interface Props {
  gfin: ResolvedGfin & { months: number; quote: AvailableQuote };
  settings: GfinSettingsApi;
  installmentPrice: number;
  /** ที่มาเครื่อง — ใช้บอกเหตุผลของ OVER เต็ม/ครึ่งเดียวบนการ์ดราคาส่ง */
  deviceOrigin: GfinDeviceOrigin | null | undefined;
  /** เจ้าของ/ผู้จัดการ/บัญชี เห็นช่อง % คอมมิชชั่น + แผงเฉพาะร้านค้า · SALES ไม่เห็น */
  isManager: boolean;
  commissionOptions: number[];
  onMonthsChange: (months: number) => void;
  onDownPctChange: (pct: number) => void;
  onCommissionChange: (pct: number) => void;
  /** บรรทัดเทียบ BESTCHOICE งวดเดียวกัน */
  compare: ReactNode;
}

/**
 * การ์ดราคาส่ง GFIN = ราคาตามตาราง + OVER — เครื่องไทยได้ OVER เต็ม · เครื่องนอก/ยังไม่ระบุได้ครึ่งเดียว
 * (เจ้าของยืนยัน 2026-09-26) ให้พนักงานเห็นว่าทำไมค่างวดเครื่องนอกสูงกว่าเครื่องไทยรุ่นเดียวกัน
 */
export function SubmitPriceCard({
  conditionLabel,
  maxPrice,
  allowanceFull,
  allowanceApplied,
  halved,
  deviceOrigin,
  submit,
}: {
  conditionLabel: string;
  maxPrice: number;
  allowanceFull: number;
  allowanceApplied: number;
  halved: boolean;
  deviceOrigin: GfinDeviceOrigin | null | undefined;
  submit: number;
}) {
  const originText = deviceOrigin === undefined ? null : deviceOriginLabel(deviceOrigin);
  const overLabel =
    allowanceFull <= 0
      ? 'OVER (รุ่นนี้ไม่มี)'
      : `OVER ${formatBaht(allowanceFull)}${halved ? ' × 50%' : ''}${originText ? ` · ${originText}` : ''}`;
  return (
    <div className="space-y-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3.5 py-3">
      <div className="flex items-center justify-between gap-3 text-xs leading-snug">
        <span className="font-semibold text-primary">ราคาส่ง GFIN</span>
        {allowanceFull > 0 && (
          <span className="text-info">{halved ? 'OVER ครึ่งเดียว' : 'OVER เต็ม'}</span>
        )}
      </div>
      <DetailRow label={`ราคา${conditionLabel} ตามตาราง GFIN`} value={formatBaht(maxPrice)} />
      <DetailRow label={overLabel} value={`+${formatBaht(allowanceApplied)}`} />
      <div className="h-px bg-primary/20" />
      <DetailRow label="ราคาส่ง GFIN" value={`${formatBaht(submit)} ฿`} bold />
      {halved && deviceOrigin == null && allowanceFull > 0 && (
        <HintLine>
          ยังไม่ระบุเครื่องไทย/เครื่องนอก — คิด OVER ครึ่งเดียวไว้ก่อน (ราคาส่งที่ GFIN รับแน่นอน) · ถ้าเป็นเครื่องไทย
          ให้ผู้จัดการกด "แก้ไขข้อมูล" แล้วเลือกเครื่องไทย ราคาส่งจะได้ OVER เต็ม
        </HintLine>
      )}
    </div>
  );
}

/**
 * % จากจำนวนเงินที่พิมพ์ — ไม่ปัดทศนิยม ⇒ ดาวน์ที่แจ้ง GFIN (ราคาส่ง × %) = ยอดที่พิมพ์ทุกสตางค์
 * (เดิมปัด 2 ตำแหน่ง: พิมพ์ 8,750 ได้ 38.89% = 8,750.25 ลูกค้าจ่ายคลาดจากหน้าร้าน) · ช่อง % โชว์ 2 ตำแหน่งผ่าน formatPct
 */
function clampPct(pct: number, min: number, max: number): number {
  if (!Number.isFinite(pct)) return min;
  return Math.min(max, Math.max(0, pct));
}

/**
 * ฝั่ง GFIN — ชื่อช่องและสูตรตามหน้าขอสินเชื่อของ GFIN (ดาวน์ (%) · จำนวนเงินดาวน์ · % คอมมิชชั่น ·
 * ผ่อนชำระ · ยอดจัดสินเชื่อหลังหักเงินดาวน์ · รวมเงินผ่อนต่องวด · แผงเฉพาะร้านค้า)
 */
export function GfinPanel({
  gfin,
  settings,
  installmentPrice,
  deviceOrigin,
  isManager,
  commissionOptions,
  onMonthsChange,
  onDownPctChange,
  onCommissionChange,
  compare,
}: Props) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { quote, months, downPct, minDownPct, commissionPct } = gfin;
  const r = quote.result;
  const submit = r.gfinSubmitPrice.toNumber();

  const downOptions = gfinDownPctOptions(minDownPct, settings.maxDownPct, settings.downStepPct);
  if (!downOptions.includes(downPct)) downOptions.push(downPct);
  downOptions.sort((a, b) => a - b);

  const conditionLabel = quote.mapping.condition === 'HAND_1' ? 'มือ 1' : 'มือ 2';
  const allowanceFull = r.allowanceFull.toNumber();
  const allowanceApplied = r.allowanceApplied.toNumber();

  return (
    <div className="space-y-4">
      <SubmitPriceCard
        conditionLabel={conditionLabel}
        maxPrice={Number(quote.mapping.maxPrice)}
        allowanceFull={allowanceFull}
        allowanceApplied={allowanceApplied}
        halved={r.allowanceFactor.lt(1)}
        deviceOrigin={deviceOrigin}
        submit={submit}
      />

      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="calc-gfin-down-pct" className="text-[13px] text-muted-foreground leading-snug">
              ดาวน์ (%)
            </Label>
            <Select value={String(downPct)} onValueChange={(v) => onDownPctChange(Number(v))}>
              <SelectTrigger id="calc-gfin-down-pct" aria-label="ดาวน์ (%)">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {downOptions.map((p) => (
                  <SelectItem key={p} value={String(p)}>
                    {formatPct(p)} %
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="calc-gfin-down-amount" className="text-[13px] text-muted-foreground leading-snug">
              จำนวนเงินดาวน์
            </Label>
            <NumberInput
              id="calc-gfin-down-amount"
              min="0"
              value={Math.round(r.downAmountByFormula.toNumber())}
              onChange={(e) => {
                const amount = Number(e.target.value);
                if (!Number.isFinite(amount) || submit <= 0) return;
                // คูณ 100 ก่อนหาร — ยอดที่ตรงตัวเลือกได้ % พอดี (13,200 ÷ 24,000 × 100 = 55.00000000000001 ⇒ ตัวเลือกซ้ำ)
                onDownPctChange(clampPct((amount * 100) / submit, 0, settings.maxDownPct));
              }}
              className="text-right font-mono tabular-nums"
            />
          </div>
        </div>
        <HintLine>
          เริ่มจากดาวน์ขั้นต่ำของรุ่นนี้ {minDownPct}% ถึง {settings.maxDownPct}% ขั้นละ{' '}
          {settings.downStepPct}% · พิมพ์ทับได้ · คิดจากราคาส่ง GFIN {formatBaht(submit)}
        </HintLine>
      </div>

      <DownCallout
        downPct={downPct}
        declared={r.downAmountByFormula.toNumber()}
        actual={r.downAmountActual.toNumber()}
      />

      {r.priceAboveSubmit && (
        <NoticeBox tone="warning">
          ราคาผ่อนที่ต้องการ {formatBaht(installmentPrice)} สูงกว่าราคาส่งสูงสุด GFIN {formatBaht(submit)} —
          ไม่มีส่วนลดดาวน์ และร้านจะได้รับน้อยกว่าราคาผ่อน
        </NoticeBox>
      )}

      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-3">
          {isManager ? (
            <div className="space-y-1.5">
              <Label htmlFor="calc-gfin-commission" className="text-[13px] text-muted-foreground leading-snug">
                % คอมมิชชั่น
              </Label>
              <Select
                value={String(commissionPct)}
                onValueChange={(v) => onCommissionChange(Number(v))}
              >
                <SelectTrigger id="calc-gfin-commission" aria-label="% คอมมิชชั่น">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {commissionOptions.map((p) => (
                    <SelectItem key={p} value={String(p)}>
                      {p}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[13px] text-muted-foreground leading-snug">ราคาส่ง GFIN</div>
              <div className="flex h-[34px] items-center rounded-md border border-border/60 bg-muted/40 px-3 font-mono text-[13px] tabular-nums">
                {formatBaht(submit)} ฿
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <div className="text-[13px] text-muted-foreground leading-snug">ผ่อนได้สูงสุด</div>
            <div className="flex h-[34px] items-center rounded-md border border-border/60 bg-muted/40 px-3 text-[13px] text-muted-foreground leading-snug">
              {quote.maxMonths != null ? `${quote.maxMonths} งวด · ตาราง GFIN` : 'ไม่จำกัด'}
            </div>
          </div>
        </div>
        {isManager && (
          <HintLine>
            คอมตั้งให้ตามประเภทสินค้า: มือถือ {settings.commissionPctByCategory.PHONE}% · iPad{' '}
            {settings.commissionPctByCategory.TABLET}% (แก้รายเครื่องได้ · พนักงานขายไม่เห็นช่องนี้)
          </HintLine>
        )}
      </div>

      <MonthsSelect
        id="calc-gfin-months"
        label="ผ่อนชำระ"
        value={months}
        options={quote.monthsOptions}
        onChange={onMonthsChange}
        format={formatBaht}
      />

      <ResultBox
        label="รวมเงินผ่อนต่องวด (GFIN ปัดขึ้นเป็นบาท)"
        amount={formatBaht(r.monthlyPayment.toNumber())}
        sub={`ลูกค้าดาวน์จริง ${formatBaht(r.downAmountActual.toNumber())} · ยอดจัดหลังหักดาวน์ ${formatBaht(r.financedAmount.toNumber())} · ${months} งวด`}
        tone="info"
      />

      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
        <CollapsibleTrigger className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground leading-snug">
          <ChevronDown
            className={cn('size-3.5 transition-transform', detailsOpen && 'rotate-180')}
            aria-hidden
          />
          รายละเอียดการคำนวณ
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 space-y-1.5">
          <DetailRow
            label={`ราคาส่ง GFIN (${conditionLabel} ${formatBaht(Number(quote.mapping.maxPrice))} + OVER ${formatBaht(allowanceApplied)})`}
            value={formatTHB(submit)}
          />
          <DetailRow
            label={
              r.downDiscountApplied.lt(r.downDiscount)
                ? `ส่วนลดดาวน์ (ไม่เกินดาวน์ขั้นต่ำ ${formatPct(minDownPct)}%)`
                : 'ส่วนลดดาวน์ (ราคาส่ง − ราคาผ่อนที่ต้องการ)'
            }
            value={formatTHB(r.downDiscountApplied.toNumber())}
          />
          <DetailRow
            label={`ดาวน์ตามสูตร ${formatPct(downPct)}%`}
            value={formatTHB(r.downAmountByFormula.toNumber())}
          />
          <DetailRow
            label="ดาวน์จริง (ลูกค้าจ่าย)"
            value={formatTHB(r.downAmountActual.toNumber())}
            bold
          />
          <DetailRow
            label="ยอดจัดสินเชื่อหลังหักเงินดาวน์"
            value={formatTHB(r.financedAmount.toNumber())}
          />
          <DetailRow label={`เรท ${months} งวด · คอม ${commissionPct}%`} value={quote.factor.factor} />
          <DetailRow
            label="ยอดจัด × เรท (ปัดขึ้น)"
            value={formatTHB(r.monthlyPayment.sub(r.feePerInstallment).toNumber())}
          />
          <DetailRow label="ค่าล็อกเครื่อง / งวด" value={formatTHB(r.feePerInstallment.toNumber())} />
          <DetailRow
            label={`รวม ${months} งวด (ค่างวด × ${months})`}
            value={formatTHB(r.totalPayback.toNumber())}
            bold
          />
        </CollapsibleContent>
      </Collapsible>

      {isManager && (
        <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/45 px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground leading-snug">
            <Lock className="size-3" aria-hidden />
            <span>เฉพาะร้านค้า</span>
            <span className="font-normal">· เจ้าของ/ผู้จัดการเห็น</span>
          </div>
          <DetailRow
            label={`ค่าคอมมิชชั่นสุทธิ (${commissionPct}% ของยอดจัด)`}
            value={formatTHB(r.shopCommissionAmount.toNumber())}
          />
          <DetailRow label="ค่าทำสัญญา" value={`−${formatTHB(r.contractFee.toNumber())}`} />
          <DetailRow
            label="ยอดโอนให้ร้านค้าสุทธิ"
            value={formatTHB(r.netTransferToShop.toNumber())}
            bold
            valueClassName="text-success"
          />
          <DetailRow
            label={`ร้านรับรวม (ดาวน์ ${formatBaht(r.downAmountActual.toNumber())} + ยอดโอน)`}
            value={formatTHB(r.shopTotalReceived.toNumber())}
          />
        </div>
      )}

      {compare}

      <NoticeBox>
        ชื่อช่องและสูตรตามหน้าขอสินเชื่อของ GFIN (ยอดโอนให้ร้าน = ยอดจัด + คอม − ค่าทำสัญญา) ·
        ส่งให้ไฟแนนซ์ภายนอก ไม่ใช่สัญญาของเรา จึงไม่มีปุ่มทำสัญญา
      </NoticeBox>
    </div>
  );
}
