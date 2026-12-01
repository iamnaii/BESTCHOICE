import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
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
import { formLabelClass } from '@/components/ui/form-styles';
import { TenderInput } from '@/components/tender/TenderInput';
import type { TenderRow } from '@/components/tender/tender-utils';
import { type PosSaleFormData } from '@/lib/schemas';
import { externalFinanceApi, externalFinanceKeys } from '@/lib/api/external-finance';
import type { Product } from '../types';
import type { SaleType } from '@/lib/constants';
import { getPositiveDisplayPrices, normalizePositive } from '@/utils/getDisplayPrices';
import type { GfinSaleCalculation } from '@installment/shared';

const inputClass =
  'w-full min-h-11 bg-background px-3 py-2 border border-input rounded-lg text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-[3px] focus-visible:ring-offset-background';
const selectClass = inputClass;

interface SaleDetailsFormProps {
  saleForm: UseFormReturn<PosSaleFormData>;
  saleType: SaleType;
  selectedProduct: Product | null;
  selectedPriceId: string;
  onPriceSelect: (priceId: string) => void;
  netAmount: number;
  cashDue?: number;
  transferAmount: number | null;
  isGfin?: boolean;
  gfinCalculation?: GfinSaleCalculation;
  gfinDownOptions?: number[];
  onGfinDownChange?: (pct: number) => void;
  gfinError?: string;
  onGfinRetry?: () => void;
  sellingPrice: string;
  discount: string;
  /** ช่องรับเงิน: ขายสด = ยอดชำระเพิ่ม · ไฟแนนซ์นอก = เงินดาวน์ */
  tenderDue: number;
  tenderRows: TenderRow[];
  onTenderChange: (rows: TenderRow[]) => void;
}

export default function SaleDetailsForm({
  saleForm,
  saleType,
  selectedProduct,
  selectedPriceId,
  onPriceSelect,
  netAmount,
  cashDue = netAmount,
  transferAmount,
  isGfin, gfinCalculation, gfinDownOptions, onGfinDownChange, gfinError, onGfinRetry,
  sellingPrice,
  discount,
  tenderDue,
  tenderRows,
  onTenderChange,
}: SaleDetailsFormProps) {
  const sellingPriceId = useId();
  const { data: financeCompanies } = useQuery({
    queryKey: externalFinanceKeys.companies,
    queryFn: externalFinanceApi.listCompanies,
    staleTime: 5 * 60 * 1000,
  });
  const activeFinanceCompanies = (financeCompanies ?? []).filter((c) => c.isActive);

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader>
        <div className="text-sm font-semibold text-foreground">3. ราคาและรับเงิน</div>
      </CardHeader>
      <CardContent>
        <Form {...saleForm}>
          {/* Price picker from product system */}
          {selectedProduct && selectedProduct.prices.length > 0 && (
            <div className="mb-3">
              <label className={formLabelClass}>
                เลือกราคาขาย (จากระบบ) *
              </label>
              <div className="flex flex-wrap gap-2">
                {selectedProduct.prices.map((p) => (
                  <button data-ui-control="button"
                    key={p.id}
                    type="button"
                    aria-pressed={selectedPriceId === p.id}
                    onClick={() => onPriceSelect(p.id)}
                    className={`px-3 py-2 rounded-lg border-2 text-sm transition-all ${
                      selectedPriceId === p.id
                        ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/20'
                        : 'border-border text-foreground hover:border-input'
                    }`}
                  >
                    <div className="font-semibold">{parseFloat(p.amount).toLocaleString()} ฿</div>
                    <div className="text-xs text-muted-foreground">
                      {p.label}
                      {p.isDefault ? ' (ค่าเริ่มต้น)' : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedProduct &&
            saleType === 'CASH' &&
            normalizePositive(getPositiveDisplayPrices(selectedProduct).cash) === null && (
              <p role="status" className="mb-3 text-sm text-warning-strong">
                ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก
              </p>
            )}

          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={saleForm.control as any}
              name="sellingPrice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel htmlFor={sellingPriceId}>
                    ราคาขาย *<span className="ml-1 text-primary">(จากระบบ)</span>
                  </FormLabel>
                  <FormControl>
                    <NumberInput unstyled
                      {...field}
                      id={sellingPriceId}
                      value={field.value || 0}
                      className={`${inputClass} bg-muted`}
                      placeholder="0"
                      readOnly
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={saleForm.control as any}
              name="discount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    ส่วนลด
                  </FormLabel>
                  <FormControl>
                    <NumberInput unstyled
                      {...field}
                      value={field.value ?? 0}
                      onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                      className={inputClass}
                      placeholder="0"
                    />
                  </FormControl>
                  {parseFloat(sellingPrice) > 0 && (
                    <div className="flex gap-1 mt-1.5">
                      {[0, 5, 10].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            saleForm.setValue(
                              'discount',
                              pct === 0 ? 0 : Math.round((parseFloat(sellingPrice) * pct) / 100),
                              { shouldValidate: true },
                            )
                          }
                          className={`px-2 py-0.5 text-[10px] rounded border ${
                            parseFloat(discount) ===
                              Math.round((parseFloat(sellingPrice) * pct) / 100) && pct > 0
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border text-muted-foreground hover:border-input'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Conditional fields by sale type */}
          {saleType === 'CASH' && (
            <div className="mt-3">
              <TenderInput
                due={tenderDue}
                value={tenderRows}
                onChange={onTenderChange}
                dueLabel="ยอดที่ต้องรับ"
              />
            </div>
          )}

          {saleType === 'EXTERNAL_FINANCE' && (
            <div className="space-y-3 mt-3">
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={saleForm.control as any}
                  name="financeCompany"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        บริษัทไฟแนนซ์ *
                      </FormLabel>
                      <FormControl>
                        <NativeSelect wrapperClassName="max-w-full w-full" {...field} value={field.value ?? ''} className={selectClass}>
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
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={saleForm.control as any}
                  name="contractNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        เลขที่สัญญา
                      </FormLabel>
                      <FormControl>
                        <input
                          type="text"
                          {...field}
                          value={field.value ?? ''}
                          className={inputClass}
                          placeholder="เลขที่สัญญาไฟแนนซ์"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={saleForm.control as any}
                  name="downPayment"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {isGfin ? 'เงินดาวน์ที่ลูกค้าจ่ายจริง' : 'เงินดาวน์'}
                      </FormLabel>
                      <FormControl>
                        <NumberInput unstyled
                          {...field}
                          readOnly={isGfin}
                          value={field.value ?? 0}
                          onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                          className={inputClass}
                          placeholder="0"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <TenderInput
                due={tenderDue}
                value={tenderRows}
                onChange={onTenderChange}
                dueLabel="เงินดาวน์ที่ต้องรับ"
              />
              {isGfin && (
                <div className="rounded-lg border border-border p-3 space-y-2" aria-live="polite">
                  {gfinError ? <div role="alert" className="text-sm text-destructive">{gfinError} <button type="button" className="underline min-h-11" onClick={onGfinRetry}>ลองใหม่</button></div> : !gfinCalculation ? <p className="text-sm text-muted-foreground">กำลังคำนวณยอด GFIN…</p> : <>
                    <label className={formLabelClass}>ดาวน์ตามสัญญา GFIN
                      <NativeSelect className={selectClass} value={gfinCalculation.downPct} onChange={e => onGfinDownChange?.(Number(e.target.value))}>
                        {gfinDownOptions?.map(pct => <option key={pct} value={pct}>{pct}%</option>)}
                      </NativeSelect>
                    </label>
                    <dl className="space-y-1 text-sm">
                      {([
                        ['ราคาส่ง GFIN', gfinCalculation.gfinSubmitPrice],
                        ['ดาวน์ตามสัญญา', gfinCalculation.downAmountByFormula],
                        ['ส่วนลดดาวน์ที่ใช้', gfinCalculation.downDiscountApplied],
                        ['ยอดจัด GFIN', gfinCalculation.financedAmount],
                        [`ค่าคอมร้าน ${gfinCalculation.shopCommissionPct}%`, gfinCalculation.shopCommissionAmount],
                        ['หักค่าทำสัญญา', gfinCalculation.contractFee],
                      ] as const).map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd>{Number(value).toLocaleString()} ฿</dd></div>)}
                    </dl>
                  </>}
                </div>
              )}
              {/* Finance transfer amount highlight */}
              {transferAmount != null && transferAmount > 0 && (
                <div className="bg-primary/10 border border-primary/20 rounded-lg p-3">
                  <div className="text-xs text-primary">
                    {isGfin ? 'ยอดโอนสุทธิจาก GFIN (รวมคอม หักค่าทำสัญญา)' : 'ยอดที่ไฟแนนซ์ต้องโอนให้ร้าน (หลังหักดาวน์)'}
                  </div>
                  <div className="text-lg font-bold text-primary">
                    {transferAmount.toLocaleString()} ฿
                  </div>
                </div>
              )}
            </div>
          )}

          <details className="mt-4">
            <summary className="min-h-11 cursor-pointer text-sm text-muted-foreground leading-snug">
              เพิ่มหมายเหตุ
            </summary>
            <FormField
              control={saleForm.control as any}
              name="notes"
              render={({ field }) => (
                <FormItem className="mt-3">
                  <FormLabel>
                    หมายเหตุ
                  </FormLabel>
                  <FormControl>
                    <input
                      type="text"
                      {...field}
                      value={field.value ?? ''}
                      className={inputClass}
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
