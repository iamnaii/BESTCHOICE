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

/** Up to this many active companies stay a native list; more get the searchable Combobox (DESIGN.md §Field primitives). */
const NATIVE_COMPANY_LIMIT = 7;
const DISCOUNT_PCTS = [0, 5, 10] as const;

interface SaleDetailsFormProps {
  saleForm: UseFormReturn<PosSaleFormData>;
  saleType: SaleType;
  /** Price of the sale type — the base of the 0% / 5% / 10% discount buttons (null = no price, no buttons). */
  priceAmount: number | null;
  isGfin: boolean;
  /** Down % the system is using now (from the GFIN calculation, or the one just asked for). */
  gfinDownPct?: number;
  gfinDownOptions: number[];
  onGfinDownChange: (pct: number) => void;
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
  gfinDownPct,
  gfinDownOptions,
  onGfinDownChange,
  tenderDue,
  tenderRows,
  onTenderChange,
}: SaleDetailsFormProps) {
  const gfinDownId = useId();
  const { data: financeCompanies } = useQuery({
    queryKey: externalFinanceKeys.companies,
    queryFn: externalFinanceApi.listCompanies,
    staleTime: 5 * 60 * 1000,
  });
  const activeFinanceCompanies = (financeCompanies ?? []).filter((c) => c.isActive);
  const searchableCompanies = activeFinanceCompanies.length > NATIVE_COMPANY_LIMIT;
  // While a new down % is being quoted the options are not known yet — keep the chosen one visible.
  const downPctOptions =
    gfinDownPct !== undefined && !gfinDownOptions.includes(gfinDownPct)
      ? [...gfinDownOptions, gfinDownPct]
      : gfinDownOptions;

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
                        value={gfinDownPct ?? ''}
                        disabled={gfinDownOptions.length === 0}
                        onChange={(e) => onGfinDownChange(Number(e.target.value))}
                      >
                        {gfinDownPct === undefined && <option value="">—</option>}
                        {downPctOptions.map((pct) => (
                          <option key={pct} value={pct}>
                            {pct}%
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <p className="self-end text-sm leading-snug text-muted-foreground">
                      ระบบคิดเงินดาวน์และยอดที่ GFIN โอนให้เอง ดูตัวเลขได้ที่ สรุปเงิน
                    </p>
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
