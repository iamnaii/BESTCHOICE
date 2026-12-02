import { useState } from 'react';
import { isAccessoryCompatible, type AccessoryDevice } from '@installment/shared';
import { useQueries } from '@tanstack/react-query';
import { Plus, Check, LoaderCircle } from '@/lib/icons';
import api from '@/lib/api';
import type { BundleProduct } from './BundleSearch';
import { nextUnitOfKind, remainingOfKind } from './bundle-kinds';

const presets = ['ฟิล์ม', 'เคส', 'ชุดชาร์จ'];
/** แบบต่อหมวดที่ดึงมาแสดง — เกินนี้ให้ไปค้นต่อในช่องค้นหา */
const KIND_LIMIT = 20;

interface Props<T extends BundleProduct> {
  branchId?: string;
  device?: AccessoryDevice & { id: string };
  excludeIds: string[];
  disabled?: boolean;
  onAdd: (product: T) => void;
  onSearch: (search: string) => void;
}

/** มีชิ้นของแบบนี้อยู่ในของแถมที่เลือกแล้วหรือยัง */
const hasSelectedUnit = (kind: BundleProduct, excludeIds: string[]) =>
  remainingOfKind(kind, excludeIds) < remainingOfKind(kind, []);

/**
 * ปุ่มลัดของแถม (spec 4.4): เซิร์ฟเวอร์คืนแบบละ 1 แถว (`groupCompatible`) แล้วระบบหยิบชิ้นจริงให้ —
 * แบบเดียวที่ยังไม่เคยแถม = กดแล้วได้ 1 ชิ้นทันที · หลายแบบ หรือแบบที่แถมไปแล้ว = เปิดรายการให้กดเลือกแบบ.
 * ชื่อหมวดไม่เคยถูกส่งเป็นสินค้า — `onAdd` ได้รหัสชิ้นจริงเสมอ
 */
export default function QuickBundlePicks<T extends BundleProduct>({
  branchId,
  device,
  excludeIds,
  disabled,
  onAdd,
  onSearch,
}: Props<T>) {
  const [active, setActive] = useState<string | null>(null);
  const queries = useQueries({
    queries: presets.map((search) => ({
      queryKey: ['bundle-quick-picks', branchId, device?.id, device?.brand, device?.model, search],
      enabled: !!branchId && !!device,
      queryFn: async () => {
        const { data } = await api.get('/products', {
          params: {
            search,
            status: 'IN_STOCK',
            category: 'ACCESSORY',
            branchId,
            compatibleWithProductId: device?.id,
            groupCompatible: 'true',
            limit: String(KIND_LIMIT),
          },
        });
        return {
          kinds: (data.data ?? []) as T[],
          total: Number(data.total ?? data.meta?.total ?? data.data?.length ?? 0),
        };
      },
    })),
  });
  // แบบที่ยังแถมได้ (ตรงรุ่น · เหลือชิ้นที่ยังไม่เลือก)
  const choices = queries.map(
    (query) =>
      query.data?.kinds.filter(
        (kind) =>
          !!device &&
          isAccessoryCompatible(kind, device) &&
          remainingOfKind(kind, excludeIds) > 0 &&
          nextUnitOfKind(kind, excludeIds) !== null,
      ) ?? [],
  );
  const activeIndex = presets.indexOf(active ?? '');
  const activeTotal = activeIndex >= 0 ? (queries[activeIndex].data?.total ?? 0) : 0;
  // เกินที่ดึงมา = บอกจำนวนแบบทั้งหมดของรุ่น · ไม่เกิน = จำนวนแบบที่กดเลือกได้ในรายการ
  const activeKindCount =
    activeTotal > KIND_LIMIT ? activeTotal : activeIndex >= 0 ? choices[activeIndex].length : 0;
  const add = (kind: T) => {
    if (disabled) return;
    const unit = nextUnitOfKind(kind, excludeIds);
    if (!unit) return;
    onAdd(unit);
    setActive(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" aria-label="ของแถมด่วน">
        {presets.map((label, index) => {
          const query = queries[index];
          const total = query.data?.total ?? 0;
          const selected = !!query.data?.kinds.some((kind) => hasSelectedUnit(kind, excludeIds));
          const empty =
            !!branchId && query.isSuccess && choices[index].length === 0 && total <= KIND_LIMIT;
          return (
            <button data-ui-control="button"
              key={label}
              type="button"
              disabled={disabled || !branchId || !device || query.isFetching || empty}
              aria-expanded={active === label}
              onClick={() => {
                if (query.isError) {
                  void query.refetch();
                  return;
                }
                const only = choices[index].length === 1 ? choices[index][0] : null;
                // แบบเดียว ยังไม่เคยแถม = ใส่ให้เลย · แบบที่แถมไปแล้วต้องกดเพิ่มเองจากรายการ (ไม่เพิ่มเงียบ ๆ)
                if (only && total === 1 && !hasSelectedUnit(only, excludeIds)) add(only);
                else setActive(active === label ? null : label);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-sm font-medium leading-snug hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            >
              {query.isFetching && branchId ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              ) : selected ? (
                <Check className="size-4 text-primary" aria-hidden />
              ) : (
                <Plus className="size-4" aria-hidden />
              )}
              {label}
              {empty && (
                <span className="text-xs text-muted-foreground">
                  {selected ? 'เลือกแล้ว' : 'ไม่มีตรงรุ่น'}
                </span>
              )}
              {query.isError && <span className="text-xs text-destructive">ลองใหม่</span>}
            </button>
          );
        })}
      </div>
      {device && (
        <p className="text-xs text-muted-foreground leading-snug">
          กดแล้วได้ของตรงรุ่น 1 ชิ้นทันที ไม่ต้องเลือกชิ้น
        </p>
      )}
      {!branchId && (
        <p className="text-xs text-muted-foreground leading-snug">
          เลือกสินค้าหลักก่อน เพื่อดูของแถมในสาขาเดียวกัน
        </p>
      )}
      {activeIndex >= 0 && branchId && (
        <div
          className="rounded-lg border border-border bg-muted/30 p-3 space-y-2"
          aria-label={`เลือก${active}`}
        >
          <p className="text-xs font-medium leading-snug">
            {`${active}สำหรับรุ่นนี้มี ${activeKindCount} แบบ เลือกแบบที่จะแถม`}
          </p>
          {choices[activeIndex].map((kind) => (
            <button
              key={kind.compatibleGroup?.key ?? kind.id}
              type="button"
              disabled={disabled}
              onClick={() => add(kind)}
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-sm leading-snug hover:border-primary disabled:opacity-50"
            >
              <span className="min-w-0 break-words">{kind.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                เหลือ {remainingOfKind(kind, excludeIds)} ชิ้น
                <Plus className="size-4 text-primary" aria-hidden />
              </span>
            </button>
          ))}
          {choices[activeIndex].length === 0 && (
            <p className="text-xs text-muted-foreground leading-snug">
              ไม่มีรายการที่ยังไม่ได้เลือกในชุดนี้
            </p>
          )}
          {activeTotal > KIND_LIMIT && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onSearch(active!);
                setActive(null);
              }}
              className="min-h-11 text-sm text-primary leading-snug hover:underline"
            >
              ค้นหา{active}เพิ่มเติมสำหรับรุ่นนี้
            </button>
          )}
        </div>
      )}
    </div>
  );
}
