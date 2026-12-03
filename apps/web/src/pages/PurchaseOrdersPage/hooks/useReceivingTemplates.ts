import { useEffect, useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import api from '@/lib/api';
import { templateFields, type PriceTemplate } from '@/pages/ProductCreatePage/utils/priceCard';
import type { ReceivingPriceFields, ReceivingUnitForm } from '../types';
import {
  reconcileTemplates,
  uniqueLookupQueries,
  type TemplateResults,
} from '../receiving-price.util';

/**
 * คำค้นราคากลางหนึ่งกุญแจ — cache key เดียวกับหน้าเพิ่มเครื่อง ⇒ แผงรายละเอียดเครื่อง (การ์ดราคา) อ่านผลเดียวกับตาราง
 * ไม่ยิงซ้ำ · `null` = ไม่พบรุ่นในตารางราคากลาง
 */
export const pricingTemplateQueryOptions = (key: string) => ({
  queryKey: ['pricing-template-lookup', key] as const,
  queryFn: async (): Promise<PriceTemplate | null> => {
    const { data } = await api.get(`/pricing-templates/lookup?${key}`);
    return data || null;
  },
  retry: false as const,
});

export interface ReceivingTemplatesState {
  /** กุญแจที่ยังรอคำตอบ (แถวโชว์ "กำลังดึงราคากลาง…") */
  pending: ReadonlySet<string>;
  /** กุญแจที่ค้นไม่สำเร็จ (แถวโชว์ "ดึงราคากลางไม่สำเร็จ · ลองใหม่") */
  failed: ReadonlySet<string>;
  retry: (key: string) => void;
}

/**
 * ราคากลางของทุกเครื่องในตารางตรวจรับ (เจ้าของ 3/12 "ราคาต้องขึ้น 3 ราคาอัตโนมัติ เหมือนตอนเพิ่มเครื่อง"):
 * ยิง `GET /pricing-templates/lookup` ครั้งเดียวต่อกุญแจ (cache key เดียวกับหน้าเพิ่มเครื่อง) แล้วเติม/ล้างช่องอัตโนมัติ
 * ของทุกเครื่องด้วย `reconcileTemplates` — ช่องที่แก้เองคงไว้ · คืน array เดิมเมื่อไม่มีอะไรเปลี่ยน (ไม่วน effect)
 */
export function useReceivingTemplates(
  units: ReceivingUnitForm[],
  setUnits: React.Dispatch<React.SetStateAction<ReceivingUnitForm[]>>,
): ReceivingTemplatesState {
  const keys = useMemo(() => uniqueLookupQueries(units), [units]);
  const queries = useQueries({
    queries: keys.map((key) => pricingTemplateQueryOptions(key)),
  });

  // คำตอบที่ใช้ได้ต่อกุญแจ · ไม่มีในแผนที่ = ยังรอ / ค้นไม่สำเร็จ (ไม่เติมช่อง)
  const resultSignature = queries.map((q) => `${q.status}:${q.dataUpdatedAt}`).join('|');
  const results = useMemo<TemplateResults>(() => {
    const map = new Map<string, ReceivingPriceFields | null>();
    keys.forEach((key, i) => {
      const q = queries[i];
      if (q && q.data !== undefined) map.set(key, templateFields(q.data));
    });
    return map;
    // queries เปลี่ยน reference ทุก render — ผูกกับสถานะ/เวลาข้อมูลแทน
  }, [keys, resultSignature]);

  useEffect(() => {
    setUnits((prev) => reconcileTemplates(prev, results));
  }, [results, units, setUnits]);

  const pending = new Set<string>();
  const failed = new Set<string>();
  keys.forEach((key, i) => {
    const q = queries[i];
    if (!q) return;
    if (q.isPending) pending.add(key);
    else if (q.isError && q.data === undefined) failed.add(key);
  });

  return {
    pending,
    failed,
    retry: (key) => {
      const i = keys.indexOf(key);
      if (i >= 0) void queries[i]?.refetch();
    },
  };
}
