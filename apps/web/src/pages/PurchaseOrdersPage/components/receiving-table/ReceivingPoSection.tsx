// ส่วนใต้ตารางของหน้ารับสินค้าตามใบสั่งซื้อ — เอกสารจากผู้จัดจำหน่าย · หมายเหตุใบรับ · กล่องปลายทางของเครื่อง
// (รับเข้าตรงจากหน้าซื้อสินค้ากรอกเอกสารในขั้นสรุปแทน จึงไม่ใช้ส่วนนี้)
import { cn } from '@/lib/utils';
import type { ReceivingUnitForm } from '../../types';
import { receivingTotals } from '../../receiving-table.util';
import { SupplierDocSection, useSupplierDocCheck } from '../SupplierDocSection';
import { fieldCls } from '../receiving-field-styles';
import { postingDateLine, supplierDocErrors, type SupplierDocForm } from '../../supplier-doc.util';

export interface ReceivingPoSectionProps {
  units: ReceivingUnitForm[];
  duplicates: ReadonlyMap<number, number>;
  doc: SupplierDocForm;
  setDoc: (doc: SupplierDocForm) => void;
  supplierHasVat: boolean;
  supplierId: string;
  notes: string;
  setNotes: (value: string) => void;
  /** ขึ้นแดงหลังกดยืนยันครั้งแรกเท่านั้น */
  showErrors: boolean;
}

function TotalRow({
  label,
  value,
  tone,
  divider,
}: {
  label: string;
  value: string;
  tone?: string;
  divider?: boolean;
}) {
  return (
    <div className={cn('flex justify-between gap-3', divider && 'border-t border-border pt-1.5')}>
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('text-right font-semibold', tone)}>{value}</span>
    </div>
  );
}

export function ReceivingPoSection({
  units,
  duplicates,
  doc,
  setDoc,
  supplierHasVat,
  supplierId,
  notes,
  setNotes,
  showErrors,
}: ReceivingPoSectionProps) {
  const check = useSupplierDocCheck(supplierId, doc);
  const errors = showErrors ? supplierDocErrors(doc, notes) : {};
  const noDocument = doc.type === 'NONE';
  const totals = receivingTotals(units, duplicates);
  const postingLine = postingDateLine(doc, check?.periodClosed === true);

  return (
    <div className="mt-4 space-y-4" data-testid="receiving-po-section">
      <SupplierDocSection
        doc={doc}
        setDoc={setDoc}
        supplierHasVat={supplierHasVat}
        check={check}
        errors={errors}
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <label
            htmlFor="receiving-notes"
            className="mb-1.5 block text-[13px] leading-snug text-muted-foreground"
          >
            หมายเหตุใบรับ{noDocument ? ' *' : ''}
          </label>
          <textarea
            id="receiving-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder={
              noDocument
                ? 'กรุณาเขียนเหตุผลที่ไม่มีเอกสาร เช่น ร้านไม่ออกบิล'
                : 'เช่น กล่องบุบ 1 กล่อง แจ้งผู้ขายแล้ว'
            }
            aria-invalid={Boolean(errors.notes)}
            className={cn(
              fieldCls,
              'min-h-14 py-2.5 leading-snug',
              errors.notes && 'border-destructive',
            )}
          />
          {errors.notes && (
            <p className="mt-1 text-xs leading-snug text-destructive">{errors.notes}</p>
          )}
        </div>
        <div className="flex flex-col gap-1.5 rounded-[10px] bg-muted/60 px-3.5 py-3 text-sm leading-snug">
          <TotalRow label="เข้าคลังพร้อมขาย" value={`${totals.readyForSale} ชิ้น`} />
          {totals.pendingPhotos > 0 && (
            <TotalRow
              label="รอถ่ายรูป 6 มุมก่อนขึ้นขาย"
              value={`${totals.pendingPhotos} ชิ้น`}
              tone="text-warning-strong"
            />
          )}
          <TotalRow
            label="ไม่ผ่าน · แจ้งผู้ขาย"
            value={`${totals.rejected} ชิ้น`}
            tone={totals.rejected > 0 ? 'text-destructive' : undefined}
          />
          {totals.incomplete > 0 && (
            <TotalRow
              label="ยังกรอกไม่ครบ"
              value={`${totals.incomplete} ชิ้น`}
              tone="text-warning-strong"
            />
          )}
          <TotalRow
            label="ค้างรับใน PO นี้"
            value={totals.rejected > 0 ? `${totals.rejected} ชิ้น (เครื่องที่ไม่ผ่าน)` : 'ไม่มี'}
            divider
          />
          <TotalRow label="ลงบัญชีวันที่" value={postingLine ?? 'รอกรอกวันที่ในเอกสาร'} divider />
        </div>
      </div>
    </div>
  );
}
