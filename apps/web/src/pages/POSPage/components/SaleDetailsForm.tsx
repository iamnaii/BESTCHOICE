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
/** Quick top-ups of the GFIN down — added to what is in the field now (mockup แบบ ก 4/12/2569). */
const GFIN_DOWN_STEPS = [1000, 2000, 5000] as const;

const thb = (n: number | string) => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });

/**
 * GFIN down = the baht the customer places (owner 4/12/2569, แบบ ก). More than the minimum keeps
 * GFIN's minimum % and lowers the price entered in GFIN (staff-tool method) — there is no % to pick.
 */
export interface GfinDownField {
  /** null = GFIN's minimum down; otherwise the baht being typed (raw, '' once emptied). */
  typed: string | null;
  /** The current quote — undefined while calculating, still typing, or when it cannot be quoted. */
  calculation?: Pick<GfinSaleCalculation, 'downAmountActual'>;
  /** Baht the down can take for this device and price (from the last good quote). */
  range?: GfinDownAmountRange;
  /** Why the typed baht cannot be quoted. */
  error?: string;
  /** Back to GFIN's minimum down. */
  onMinimum: () => void;
  onAmountChange: (raw: string) => void;
}

function gfinAmountHint(down: GfinDownField): string {
  const c = down.calculation;
  if (down.typed && c && Number(c.downAmountActual) !== Number(down.typed))
    return `คิดเป็น ${thb(c.downAmountActual)} บาท (ปัดขึ้นหลักร้อย)`;
  if (!down.range) return 'ไม่ลงหลักร้อยปัดขึ้นให้';
  return (
    `ดาวน์ขั้นต่ำ ${thb(down.range.min)} · ใส่มากกว่านี้ ระบบลดราคาสินค้าที่กรอกใน GFIN ให้ ` +
    `(ปัดขึ้นหลัก 500) โดยคง % ดาวน์ขั้นต่ำไว้ — เหมือนเครื่องมือพนักงาน · ` +
    `ใส่ได้ไม่เกิน ${thb(down.range.max)} บาท`
  );
}

/** The down in the field now — what a quick top-up adds to (the minimum when nothing is there). */
function gfinDownNow(down: GfinDownField): number | undefined {
  if (down.typed) {
    const typed = Number(down.typed);
    if (Number.isFinite(typed)) return typed;
  }
  if (down.typed === null && down.calculation) return Number(down.calculation.downAmountActual);
  return down.range?.min;
}

const chipClass = (active: boolean) =>
  cn(
    'min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium leading-snug tabular-nums focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50',
    active
      ? 'border-primary bg-primary/10 text-primary'
      : 'border-input bg-card text-foreground hover:bg-muted',
  );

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
  const gfinAmountId = useId();
  const { data: financeCompanies } = useQuery({
    queryKey: externalFinanceKeys.companies,
    queryFn: externalFinanceApi.listCompanies,
    staleTime: 5 * 60 * 1000,
  });
  const activeFinanceCompanies = (financeCompanies ?? []).filter((c) => c.isActive);
  const searchableCompanies = activeFinanceCompanies.length > NATIVE_COMPANY_LIMIT;
  // Nothing quoted yet for this device: the field has nothing to work from.
  const gfinDownLocked = gfinDown.range === undefined;
  const gfinDownBase = gfinDownNow(gfinDown);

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
                  <div className="min-w-0 sm:col-span-2">
                    <label htmlFor={gfinAmountId} className={formLabelClass}>
                      เงินดาวน์ที่ลูกค้าวาง (บาท)
                    </label>
                    <div className="relative">
                      <NumberInput
                        unstyled
                        id={gfinAmountId}
                        min={0}
                        inputMode="numeric"
                        disabled={gfinDownLocked}
                        value={
                          gfinDown.typed !== null
                            ? gfinDown.typed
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
                    <div
                      role="group"
                      aria-label="เติมเงินดาวน์เร็ว"
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      <button
                        type="button"
                        data-ui-control="button"
                        disabled={gfinDownLocked}
                        aria-pressed={gfinDown.typed === null}
                        onClick={gfinDown.onMinimum}
                        className={chipClass(gfinDown.typed === null)}
                      >
                        {gfinDown.range ? `ขั้นต่ำ ${thb(gfinDown.range.min)}` : 'ขั้นต่ำ'}
                      </button>
                      {GFIN_DOWN_STEPS.map((step) => {
                        const next = gfinDownBase === undefined ? undefined : gfinDownBase + step;
                        return (
                          <button
                            key={step}
                            type="button"
                            data-ui-control="button"
                            aria-label={`เพิ่มเงินดาวน์ ${thb(step)} บาท`}
                            disabled={
                              gfinDownLocked ||
                              next === undefined ||
                              (gfinDown.range !== undefined && next > gfinDown.range.max)
                            }
                            onClick={() => next !== undefined && gfinDown.onAmountChange(String(next))}
                            className={chipClass(false)}
                          >
                            +{thb(step)}
                          </button>
                        );
                      })}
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
