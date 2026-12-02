import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import Modal from '@/components/ui/Modal';
import UsedDeviceDetailsFields from '@/components/product/UsedDeviceDetailsFields';
import { DeviceOriginField, PartsHistoryField } from '@/components/product/DeviceDisclosureFields';
import { ColorSelector, StorageSelector } from '@/components/product/VariantSelector';
import { categoryOptions } from '@/lib/constants';
import { productStatusMap } from '@/lib/status-badges';
import { useId as useUiFieldId } from 'react';
import { formControlClass } from '@/components/ui/form-styles';


import type { EditForm } from '../utils/buildEditProductPayload';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Combobox } from '@/components/ui/combobox';
import { useDebounce } from '@/hooks/useDebounce';

interface EditProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  editForm: EditForm;
  setEditForm: React.Dispatch<React.SetStateAction<EditForm>>;
  onSubmit: (e: React.FormEvent) => void;
  isPending: boolean;
  /** สถานะจริงปัจจุบันของสินค้า (ไม่ใช่ค่าในฟอร์ม) — ใช้ตัดสินว่าแก้สถานะมือได้ไหม */
  currentStatus: string;
}

/**
 * สถานะที่ระบบตั้งผ่าน flow ขาย/จอง/ยึดเครื่อง — แก้มือจากหน้านี้ไม่ได้
 * ต้องตรงกับ SYSTEM_MANAGED_STATUSES ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
const SYSTEM_MANAGED_STATUSES = new Set([
  'RESERVED',
  'SOLD_CASH',
  'SOLD_INSTALLMENT',
  'SOLD_RESELL',
  'REPOSSESSED',
]);

/**
 * Phase 5 Task 3 — คู่ transition ที่มีปุ่มเฉพาะของมันแล้ว ห้ามแก้ตรงจากฟอร์มนี้
 * ต้องตรงกับ `MANUAL_TRANSITION_DENY` ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
const DENIED_TARGETS_BY_STATUS: Record<string, { targets: Set<string>; hint: string }> = {
  REFURBISHED: {
    targets: new Set(['IN_STOCK']),
    hint: 'เครื่องมือสองที่รับคืน ต้องใช้ปุ่ม "นำเข้าคลังพร้อมขาย" ด้านบน — จะได้ตรวจว่ามีราคาขายแล้วและบันทึกว่าใครยืนยัน',
  },
};

export default function EditProductModal({
  isOpen,
  onClose,
  editForm,
  setEditForm,
  onSubmit,
  isPending,
  currentStatus,
}: EditProductModalProps) {
  const uiFieldId = useUiFieldId();
  const [supplierSearch, setSupplierSearch] = useState('');
  const search = useDebounce(supplierSearch.trim());
  const suppliers = useQuery({
    queryKey: ['suppliers', 'product-edit', search],
    enabled: isOpen,
    queryFn: async () => (await api.get<{ data: { id: string; name: string }[] }>('/suppliers', {
      params: { search, isActive: 'true', limit: 50 },
    })).data.data,
  });
  const statusLocked = SYSTEM_MANAGED_STATUSES.has(currentStatus);
  const deniedRule = DENIED_TARGETS_BY_STATUS[currentStatus];
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="แก้ไขข้อมูลสินค้า">
      <form onSubmit={onSubmit} className="space-y-4 max-h-[70vh] overflow-y-auto">
        <div>
          <label htmlFor={`${uiFieldId}-1`} className="block text-xs font-medium text-foreground mb-1">ชื่อสินค้า</label>
          <input id={`${uiFieldId}-1`}
            type="text"
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            className="w-full px-3 py-2 border border-input rounded-lg text-sm"
            required
          />
        </div>

        <div>
          <label htmlFor={`${uiFieldId}-supplier`} className="block text-xs font-medium text-foreground mb-1">ผู้จัดจำหน่าย</label>
          <Combobox
            id={`${uiFieldId}-supplier`}
            value={editForm.supplier?.id ?? null}
            selectedOption={editForm.supplier && { value: editForm.supplier.id, label: editForm.supplier.name }}
            options={(suppliers.data ?? []).map(s => ({ value: s.id, label: s.name }))}
            onChange={(_id, option) => setEditForm(form => ({ ...form, supplier: option ? { id: option.value, name: option.label } : null }))}
            onSearchChange={setSupplierSearch}
            loading={suppliers.isFetching}
            error={suppliers.isError}
            onRetry={() => void suppliers.refetch()}
            placeholder="เลือกผู้จัดจำหน่าย"
            clearable
            clearLabel="ล้างผู้จัดจำหน่าย"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uiFieldId}-2`} className="block text-xs font-medium text-foreground mb-1">ประเภท</label>
            <NativeSelect wrapperClassName="max-w-full w-full" id={`${uiFieldId}-2`}
              value={editForm.category}
              onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
            >
              {categoryOptions.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <label htmlFor={`${uiFieldId}-3`} className="block text-xs font-medium text-foreground mb-1">สถานะ</label>
            <NativeSelect wrapperClassName="max-w-full w-full" id={`${uiFieldId}-3`}
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              disabled={statusLocked}
            >
              {Object.entries(productStatusMap)
                .filter(
                  ([val]) =>
                    val === currentStatus ||
                    (!SYSTEM_MANAGED_STATUSES.has(val) && !deniedRule?.targets.has(val)),
                )
                .map(([val, s]) => (
                  <option key={val} value={val}>{s.label}</option>
                ))}
            </NativeSelect>
            {statusLocked && (
              <p className="mt-1 text-xs text-muted-foreground leading-snug">
                สถานะนี้ระบบจัดการผ่านรายการขาย/จอง/ยึดเครื่อง — แก้ผ่าน ขั้นตอน นั้นแทน
              </p>
            )}
            {!statusLocked && deniedRule && (
              <p className="mt-1 text-xs text-muted-foreground leading-snug">{deniedRule.hint}</p>
            )}
          </div>
        </div>

        {editForm.category !== 'ACCESSORY' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uiFieldId}-4`} className="block text-xs font-medium text-foreground mb-1">ยี่ห้อ</label>
              <input id={`${uiFieldId}-4`}
                type="text"
                value={editForm.brand}
                onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor={`${uiFieldId}-5`} className="block text-xs font-medium text-foreground mb-1">รุ่น</label>
              <input id={`${uiFieldId}-5`}
                type="text"
                value={editForm.model}
                onChange={(e) => setEditForm({ ...editForm, model: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">สี</label>
              <ColorSelector value={editForm.color} onChange={(v) => setEditForm({ ...editForm, color: v })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">ความจุ</label>
              <StorageSelector value={editForm.storage} onChange={(v) => setEditForm({ ...editForm, storage: v })} />
            </div>
          </div>
        )}

        {editForm.category === 'ACCESSORY' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uiFieldId}-6`} className="block text-xs font-medium text-foreground mb-1">ประเภทอุปกรณ์</label>
              <input id={`${uiFieldId}-6`}
                type="text"
                value={editForm.accessoryType}
                onChange={(e) => setEditForm({ ...editForm, accessoryType: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor={`${uiFieldId}-7`} className="block text-xs font-medium text-foreground mb-1">ยี่ห้ออุปกรณ์</label>
              <input id={`${uiFieldId}-7`}
                type="text"
                value={editForm.accessoryBrand}
                onChange={(e) => setEditForm({ ...editForm, accessoryBrand: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uiFieldId}-8`} className="block text-xs font-medium text-foreground mb-1">IMEI / Serial</label>
            <input id={`${uiFieldId}-8`}
              type="text"
              value={editForm.imeiSerial}
              onChange={(e) => setEditForm({ ...editForm, imeiSerial: e.target.value })}
              className="w-full px-3 py-2 border border-input rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor={`${uiFieldId}-9`} className="block text-xs font-medium text-foreground mb-1">Serial Number</label>
            <input id={`${uiFieldId}-9`}
              type="text"
              value={editForm.serialNumber}
              onChange={(e) => setEditForm({ ...editForm, serialNumber: e.target.value })}
              className="w-full px-3 py-2 border border-input rounded-lg text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${uiFieldId}-10`} className="block text-xs font-medium text-foreground mb-1">ราคาทุน (บาท)</label>
          <NumberInput unstyled id={`${uiFieldId}-10`}
            step="0.01"
            value={editForm.costPrice}
            onChange={(e) => setEditForm({ ...editForm, costPrice: e.target.value })}
            className="w-full px-3 py-2 border border-input rounded-lg text-sm"
            required
          />
        </div>

        {editForm.category === 'PHONE_USED' && (
          <div className="border-t pt-3 space-y-3">
            <div className="text-xs font-semibold text-muted-foreground">ข้อมูลมือสอง</div>
            <UsedDeviceDetailsFields value={editForm} idPrefix="edit-product"
              onChange={(patch) => setEditForm({ ...editForm, ...patch })} />
          </div>
        )}

        <div className="border-t pt-3 space-y-3">
          <div className="text-xs font-semibold text-muted-foreground">ข้อมูลสำหรับตอบลูกค้า</div>
          {editForm.category !== 'ACCESSORY' && (
            <DeviceOriginField
              value={editForm.deviceOrigin}
              onChange={(deviceOrigin) => setEditForm({ ...editForm, deviceOrigin })}
            />
          )}
          {/* ประวัติอะไหล่มีความหมายกับเครื่องมือสอง (มือถือมือ 2 / iPad) — เครื่องใหม่ไม่ต้องกรอก */}
          {(editForm.category === 'PHONE_USED' || editForm.category === 'TABLET') && (
            <PartsHistoryField
              value={editForm.partsHistory}
              note={editForm.partsHistoryNote}
              onChange={(partsHistory) => setEditForm({ ...editForm, partsHistory })}
              onNoteChange={(partsHistoryNote) => setEditForm({ ...editForm, partsHistoryNote })}
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uiFieldId}-11`} className="block text-xs font-medium text-foreground mb-1">เกรดเครื่อง</label>
              <NativeSelect wrapperClassName="max-w-full w-full" id={`${uiFieldId}-11`}
                value={editForm.conditionGrade}
                onChange={(e) => setEditForm({ ...editForm, conditionGrade: e.target.value })}
              >
                <option value="">ไม่ระบุ</option>
                <option value="A">เกรด A</option>
                <option value="B">เกรด B</option>
                <option value="C">เกรด C</option>
                <option value="D">เกรด D</option>
              </NativeSelect>
            </div>
            <div>
              <label htmlFor={`${uiFieldId}-12`} className="block text-xs font-medium text-foreground mb-1">ประกันร้าน (วัน)</label>
              <NumberInput unstyled id={`${uiFieldId}-12`}
                min="0"
                step="1"
                value={editForm.shopWarrantyDays}
                onChange={(e) => setEditForm({ ...editForm, shopWarrantyDays: e.target.value })}
                className={formControlClass}
              />
            </div>
          </div>
          <div>
            <label htmlFor={`${uiFieldId}-13`} className="block text-xs font-medium text-foreground mb-1">
              อุปกรณ์ที่แถม (คั่นด้วยลูกน้ำ)
            </label>
            <input id={`${uiFieldId}-13`}
              type="text"
              value={editForm.accessoriesIncluded}
              onChange={(e) => setEditForm({ ...editForm, accessoriesIncluded: e.target.value })}
              placeholder="สายชาร์จ, กล่อง, หัวชาร์จ"
              className="w-full px-3 py-2 border border-input rounded-lg text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${uiFieldId}-14`} className="block text-xs font-medium text-foreground mb-1">ตำหนิ (ไม่เกิน 500 ตัวอักษร)</label>
            <textarea id={`${uiFieldId}-14`}
              value={editForm.cosmeticNotes}
              onChange={(e) => setEditForm({ ...editForm, cosmeticNotes: e.target.value })}
              maxLength={500}
              rows={2}
              className="w-full px-3 py-2 border border-input rounded-lg text-sm leading-snug resize-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2 border-t">
          <button data-ui-control="button" type="button" onClick={onClose} className="px-4 py-2 text-sm text-muted-foreground">
            ยกเลิก
          </button>
          <button data-ui-control="button"
            type="submit"
            disabled={isPending}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
          >
            {isPending ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
