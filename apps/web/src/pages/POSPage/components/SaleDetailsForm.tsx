import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { Combobox } from '@/components/ui/combobox';
import { Separator } from '@/components/ui/separator';
import { UseFormReturn } from 'react-hook-form';
import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Form,
  FormField,
  FormItem,
  FormControl,
  FormMessage,
  FormLabel,
} from '@/components/ui/form';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { formControlClass, formLabelClass } from '@/components/ui/form-styles';
import { TenderInput } from '@/components/tender/TenderInput';
import type { TenderRow } from '@/components/tender/tender-utils';
import { type PosSaleFormData } from '@/lib/schemas';
import { externalFinanceApi, externalFinanceKeys } from '@/lib/api/external-finance';
import type { SaleType } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { AlertCircle } from '@/lib/icons';
import type { GfinDownAmountRange, GfinSaleCalculation } from '@installment/shared';

/** Up to this many active companies stay a native list; more get the searchable Combobox (DESIGN.md §Field primitives). */
const NATIVE_COMPANY_LIMIT = 7;
const DISCOUNT_PCTS = [0, 5, 10] as const;
/** Select value of the "follows the typed baht" option — never a down %. */
const BY_AMOUNT = 'amount';

const thb = (n: number | string) => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });

/** GFIN down: the % list and the baht field are two views of one down (owner 4/12/2569, แบบ ก). */
export interface GfinDownField {
  /** null = the % list decides; otherwise the baht being typed (raw, '' once emptied). */
  typed: string | null;
  /** The % asked for while the list decides (undefined = GFIN's default). */
  pct?: number;
  /** The current quote — undefined while calculating, still typing, or when it cannot be quoted. */
  calculation?: Pick<GfinSaleCalculation, 'downPct' | 'downAmountActual'>;
  options: number[];
  /** Baht the down can take for this device and price (from the last good quote). */
  range?: GfinDownAmountRange;
  /** Why the typed baht cannot be quoted. */
  error?: string;
  onPctChange: (pct: number) => void;
  onAmountChange: (raw: string) => void;
}

function gfinAmountHint(down: GfinDownField): string {
  const c = down.calculation;
  if (down.typed === null) {
    const pct = c?.downPct ?? down.pct;
    return pct === undefined
      ? 'พิมพ์เป็นจำนวนเงินได้'
      : `ตามดาวน์ ${pct}% · พิมพ์เปลี่ยนเป็นจำนวนเงินได้`;
  }
  if (c && down.typed !== '' && Number(c.downAmountActual) !== Number(down.typed))
    return `คิดเป็น ${thb(c.downAmountActual)} บาท (ปัดขึ้นหลักร้อย)`;
  return down.range
    ? `ใส่ได้ ${thb(down.range.min)} – ${thb(down.range.max)} บาท · ไม่ลงหลักร้อยปัดขึ้นให้`
    : 'ไม่ลงหลักร้อยปัดขึ้นให้';
}

interface SaleDetailsFormProps {
  saleForm: UseFormReturn<PosSaleFormData>;
  saleType: SaleType;
  /** Price of the sale type — the base of the 0% / 5% / 10% discount buttons (null = no price, no buttons). */
  priceAmount: number | null;
  isGfin: boolean;
  gfinDown: GfinDownField;
  /** ช่องรับเงิน: ขายสด = ยอดชำระเพิ่ม · ไฟแนนซ์นอก = เงินดาวน์ */
  tenderDue: number;
  tenderRows: TenderRow[];
  onTenderChange: (rows: TenderRow[]) => void;
}

/** Card 4: what the salesperson types — discount, finance company / contract / down, and how the money is taken. */
export default function SaleDetailsForm({
  saleForm,
  saleType,
  priceAmount,
  isGfin,
  gfinDown,
  tenderDue,
  tenderRows,
  onTenderChange,
}: SaleDetailsFormProps) {
  const gfinDownId = useId();
  const gfinAmountId = useId();
  const { data: financeCompanies } = useQuery({
    queryKey: externalFinanceKeys.companies,
    queryFn: externalFinanceApi.listCompanies,
    staleTime: 5 * 60 * 1000,
  });
  const activeFinanceCompanies = (financeCompanies ?? []).filter((c) => c.isActive);
  const searchableCompanies = activeFinanceCompanies.length > NATIVE_COMPANY_LIMIT;
  const byAmount = gfinDown.typed !== null;
  // Down % the system is using now (from the GFIN calculation, or the one just asked for).
  const gfinDownPct = byAmount ? undefined : (gfinDown.calculation?.downPct ?? gfinDown.pct);
  // While a new down % is being quoted the options are not known yet — keep the chosen one visible.
  const downPctOptions =
    gfinDownPct !== undefined && !gfinDown.options.includes(gfinDownPct)
      ? [...gfinDown.options, gfinDownPct]
      : gfinDown.options;
  // Nothing quoted yet for this device: neither field has anything to work from.
  const gfinDownLocked = gfinDown.options.length === 0;

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader>
        <div className="text-sm font-semibold leading-snug text-foreground">
          4. ส่วนลดและรับเงิน
        </div>
      </CardHeader>
      <CardContent>
        <Form {...saleForm}>
          <FormField
            control={saleForm.control}
            name="discount"
            render={({ field }) => {
              const current = Number(field.value) || 0;
              return (
                <FormItem>
                  <FormLabel>ส่วนลด</FormLabel>
                  <div className="flex items-center gap-2">
                    <FormControl>
                      <NumberInput
                        unstyled
                        {...field}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                        className={cn(formControlClass, 'flex-1')}
                        placeholder="0"
                      />
                    </FormControl>
                    {priceAmount !== null &&
                      DISCOUNT_PCTS.map((pct) => {
                        const amount = pct === 0 ? 0 : Math.round((priceAmount * pct) / 100);
                        const active = pct > 0 && current === amount;
                        return (
                          <button
                            data-ui-control="button"
                            key={pct}
                            type="button"
                            aria-pressed={pct > 0 ? active : undefined}
                            onClick={() =>
                              saleForm.setValue('discount', amount, { shouldValidate: true })
                            }
                            className={cn(
                              'min-h-11 min-w-[52px] shrink-0 rounded-lg border px-2 text-sm font-medium leading-snug tabular-nums focus-visible:outline-2 focus-visible:outline-ring',
                              active
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-input bg-card text-muted-foreground hover:bg-muted',
                            )}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                  </div>
                  <FormMessage />
                </FormItem>
              );
            }}
          />

          {saleType === 'EXTERNAL_FINANCE' && (
            <>
              <Separator className="my-4" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField
                  control={saleForm.control}
                  name="financeCompany"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>บริษัทไฟแนนซ์ *</FormLabel>
                      <FormControl>
                        {searchableCompanies ? (
                          <Combobox
                            ref={field.ref}
                            value={field.value ?? ''}
                            onChange={(value) => field.onChange(value)}
                            onBlur={field.onBlur}
                            options={activeFinanceCompanies.map((c) => ({
                              value: c.name,
                              label: c.name,
                            }))}
                            selectedOption={
                              field.value ? { value: field.value, label: field.value } : null
                            }
                            placeholder="เลือกบริษัทไฟแนนซ์"
                            searchPlaceholder="ค้นหาบริษัทไฟแนนซ์…"
                            listLabel="บริษัทไฟแนนซ์"
                          />
                        ) : (
                          <NativeSelect {...field} value={field.value ?? ''}>
                            <option value="">เลือกบริษัทไฟแนนซ์</option>
                            {field.value &&
                              !activeFinanceCompanies.some((c) => c.name === field.value) && (
                                <option value={field.value}>{field.value}</option>
                              )}
                            {activeFinanceCompanies.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </NativeSelect>
                        )}
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={saleForm.control}
                  name="contractNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>เลขที่สัญญา</FormLabel>
                      <FormControl>
                        <input
                          type="text"
                          {...field}
                          value={field.value ?? ''}
                          className={formControlClass}
                          placeholder="เลขที่สัญญาไฟแนนซ์"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {isGfin ? (
                  <>
                    <div className="min-w-0">
                      <label htmlFor={gfinDownId} className={formLabelClass}>
                        ดาวน์ตามสัญญา GFIN
                      </label>
                      <NativeSelect
                        id={gfinDownId}
                        value={byAmount ? BY_AMOUNT : (gfinDownPct ?? '')}
                        disabled={gfinDownLocked}
                        aria-describedby={`${gfinDownId}-hint`}
                        onChange={(e) => {
                          if (e.target.value === BY_AMOUNT || e.target.value === '') return;
                          gfinDown.onPctChange(Number(e.target.value));
                        }}
                      >
                        {byAmount ? (
                          <option value={BY_AMOUNT}>
                            {gfinDown.calculation
                              ? `${gfinDown.calculation.downPct}% · ตามเงินที่ใส่`
                              : 'ตามเงินที่ใส่'}
                          </option>
                        ) : (
                          gfinDownPct === undefined && <option value="">—</option>
                        )}
                        {downPctOptions.map((pct) => (
                          <option key={pct} value={pct}>
                            {pct}%
                          </option>
                        ))}
                      </NativeSelect>
                      <p
                        id={`${gfinDownId}-hint`}
                        className="mt-1.5 text-sm leading-snug text-muted-foreground"
                      >
                        {byAmount
                          ? 'เลือกเปอร์เซ็นต์ใหม่ได้ ช่องบาทจะคิดให้'
                          : 'ระบบคิดเงินดาวน์เป็นบาทให้'}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <label htmlFor={gfinAmountId} className={formLabelClass}>
                        หรือใส่เงินดาวน์ที่ลูกค้าวาง
                      </label>
                      <div className="relative">
                        <NumberInput
                          unstyled
                          id={gfinAmountId}
                          min={0}
                          inputMode="numeric"
                          disabled={gfinDownLocked}
                          value={
                            byAmount
                              ? (gfinDown.typed ?? '')
                              : gfinDown.calculation
                                ? Number(gfinDown.calculation.downAmountActual)
                                : ''
                          }
                          onChange={(e) => gfinDown.onAmountChange(e.target.value)}
                          aria-invalid={gfinDown.error ? true : undefined}
                          aria-describedby={`${gfinAmountId}-hint`}
                          className={cn(formControlClass, 'pr-9 text-right')}
                          placeholder="เช่น 5,000"
                        />
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                        >
                          ฿
                        </span>
                      </div>
                      <p
                        id={`${gfinAmountId}-hint`}
                        className={cn(
                          'mt-1.5 flex items-start gap-1.5 text-sm leading-snug',
                          gfinDown.error ? 'text-destructive' : 'text-muted-foreground',
                        )}
                      >
                        {gfinDown.error && (
                          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                        )}
                        <span>{gfinDown.error ?? gfinAmountHint(gfinDown)}</span>
                      </p>
                    </div>
                  </>
                ) : (
                  <FormField
                    control={saleForm.control}
                    name="downPayment"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>เงินดาวน์</FormLabel>
                        <FormControl>
                          <NumberInput
                            unstyled
                            {...field}
                            value={field.value ?? 0}
                            onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                            className={formControlClass}
                            placeholder="0"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>
            </>
          )}

          <Separator className="my-4" />
          <TenderInput
            due={tenderDue}
            value={tenderRows}
            onChange={onTenderChange}
            dueLabel={saleType === 'CASH' ? 'ยอดที่ต้องรับ' : 'เงินดาวน์ที่ต้องรับ'}
          />

          <details className="mt-4">
            <summary className="min-h-11 cursor-pointer text-sm text-muted-foreground leading-snug">
              เพิ่มหมายเหตุ
            </summary>
            <FormField
              control={saleForm.control}
              name="notes"
              render={({ field }) => (
                <FormItem className="mt-3">
                  <FormLabel>หมายเหตุ</FormLabel>
                  <FormControl>
                    <input
                      type="text"
                      {...field}
                      value={field.value ?? ''}
                      className={formControlClass}
                      placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </details>
        </Form>
      </CardContent>
    </Card>
  );
}
