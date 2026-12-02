import { Search } from '@/lib/icons';
import { CUSTOMER_CREDIT_STAGES, PROSPECT_SOURCES, staffDisplayName } from '@installment/shared';
import ResponsiveFilterPanel from '@/components/ui/ResponsiveFilterPanel';
import { Combobox } from '@/components/ui/combobox';
import { CREDIT_STAGE_LABELS } from './creditStageLabels';
import FilterSelect, { type FilterOption } from './FilterSelect';
import { SOURCE_LABELS } from './sourceLabels';

/**
 * ตัวกรองแท็บ "ผู้สนใจ" — ค้นหา · ที่มา 148 · ผลตรวจเครดิต 168 · แท็ก 148 ·
 * ติดต่อล่าสุด 156 · ผู้ดูแล 130
 */

export const PROSPECT_SEARCH_PLACEHOLDER = 'ค้นหาชื่อ, ชื่อเล่น, เบอร์โทร, ชื่อในแชท';

/** sentinel ของ "ยังไม่มีผู้ดูแล" — ใช้ได้ทุกบทบาทเพราะไม่ต้องมีรายชื่อพนักงาน */
export const UNASSIGNED = 'unassigned';

/** ค่าเดียวกับการ์ดเครดิต — ดรอปดาวน์กับการ์ดต้องให้ผลเดียวกัน */
export const PROSPECT_CREDIT_OPTIONS: FilterOption[] = CUSTOMER_CREDIT_STAGES.map((value) => ({
  value,
  label: CREDIT_STAGE_LABELS[value],
}));

const TAG_LABELS: Record<string, string> = {
  VIP: 'VIP',
  HIGH_RISK: 'เสี่ยงสูง',
  NEW: 'ลูกค้าใหม่',
  LOYAL: 'ลูกค้าประจำ',
  BLACKLIST: 'BLACKLIST',
  RETURNED_DEVICE: 'เคยคืนเครื่อง',
};

export default function ProspectFilterBar({
  search,
  setSearch,
  source,
  credit,
  tag,
  contacted,
  owner,
  staff,
  setFilters,
}: {
  search: string;
  setSearch: (value: string) => void;
  source: string;
  credit: string;
  tag: string;
  contacted: string;
  owner: string;
  staff: { id: string; name: string; nickname?: string | null }[];
  setFilters: (patch: Record<string, string>) => void;
}) {
  return (
    <ResponsiveFilterPanel
      search={
        <div className="relative lg:col-span-2">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder={PROSPECT_SEARCH_PLACEHOLDER}
            aria-label="ค้นหาผู้สนใจ"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-hidden transition-colors focus:border-ring focus:ring-2 focus:ring-ring/30"
          />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FilterSelect
          ariaLabel="ที่มา"
          placeholder="ทุกที่มา"
          width={148}
          value={source}
          onChange={(value) => setFilters({ source: value })}
          groups={[
            {
              options: PROSPECT_SOURCES.map((key) => ({ value: key, label: SOURCE_LABELS[key] })),
            },
          ]}
        />
        <FilterSelect
          ariaLabel="ผลตรวจเครดิต"
          placeholder="ทุกผลตรวจเครดิต"
          width={168}
          value={credit}
          onChange={(value) => setFilters({ credit: value })}
          groups={[{ options: PROSPECT_CREDIT_OPTIONS }]}
        />
        <FilterSelect
          ariaLabel="แท็ก"
          placeholder="ทุกแท็ก"
          width={148}
          value={tag}
          onChange={(value) => setFilters({ tag: value })}
          groups={[
            {
              options: Object.entries(TAG_LABELS).map(([value, label]) => ({ value, label })),
            },
          ]}
        />
        <FilterSelect
          ariaLabel="ติดต่อล่าสุด"
          placeholder="ทั้งหมด"
          width={156}
          value={contacted}
          onChange={(value) => setFilters({ contacted: value })}
          groups={[
            {
              options: [
                { value: 'today', label: 'วันนี้' },
                { value: '7d', label: '7 วันที่ผ่านมา' },
                { value: '30d', label: '30 วันที่ผ่านมา' },
                { value: 'silent30', label: 'เงียบเกิน 30 วัน' },
                { value: 'none', label: 'ไม่มีแชทผูกอยู่' },
              ],
            },
          ]}
        />
        {/* The only searchable filter here (staff list up to 200) — the siblings stay FilterSelect.
            '' = ทุกคน, so FilterSelect's ALL sentinel is not needed. */}
        <Combobox
          aria-label="ผู้ดูแล"
          value={owner}
          // A re-pick of the current owner keeps the page (FilterSelect fired no change).
          onChange={(value) => {
            if (value !== owner) setFilters({ owner: value });
          }}
          options={[
            { value: '', label: 'ทุกคน' },
            { value: UNASSIGNED, label: 'ยังไม่มีผู้ดูแล' },
            ...staff.map((s) => ({ value: s.id, label: staffDisplayName(s), group: 'พนักงาน' })),
          ]}
          placeholder="ทุกคน"
          wrapperClassName="max-w-[130px]"
        />
      </div>
    </ResponsiveFilterPanel>
  );
}
