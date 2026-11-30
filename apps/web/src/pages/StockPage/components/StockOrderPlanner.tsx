import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { StockInventoryScope } from '@installment/shared';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { categoryLabels } from '@/lib/constants';
import { toBangkokDateString, formatThaiDate } from '@/lib/date';
import api from '@/lib/api';
import {
  branchDraftKey,
  loadPoDraft,
  emptyPoForm,
  type PoDraft,
} from '../../PurchaseOrdersPage/branch-draft';
import { emptyItem } from '../../PurchaseOrdersPage/constants';
import { estimatedReadyDate, orderCoverage, type OrderRule } from './stock-order-coverage';

type Branch = { id: string; name: string };
type Page = { data: OrderRule[]; configuredCount: number; total: number };
const inputClass = 'rounded-md border bg-background px-2 py-1.5';
const filters = [
  ['all', 'ถึงขั้นต่ำ'],
  ['order', 'พิจารณาสั่ง'],
  ['track', 'ติดตามของ'],
] as const;
function productName(row: { brand: string; model: string; storage: string | null }) {
  return [row.brand, row.model, row.storage].filter(Boolean).join(' ');
}

export function StockOrderPlanner({
  scope,
  branchId,
  branches,
}: {
  scope: StockInventoryScope;
  branchId: string;
  branches: Branch[];
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const [needBy, setNeedBy] = useState('');
  const [inspectionDays, setInspectionDays] = useState('');
  const [accessory, setAccessory] = useState<OrderRule | null>(null);
  const [detail, setDetail] = useState<OrderRule | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [pickedBranch, setPickedBranch] = useState('');
  const [, refresh] = useState(0);
  const draftBranch = branchId || pickedBranch || (branches.length === 1 ? branches[0].id : '');
  const draftKey = draftBranch && user?.id ? branchDraftKey(user.id, draftBranch) : '';
  const draft = draftKey ? loadPoDraft(draftKey) : null;
  const query = useQuery({
    staleTime: 0,
    queryKey: ['low-stock-dashboard', 'planner', user?.id, scope, branchId],
    queryFn: async ({ signal }) => {
      const params = { inventoryScope: scope, ...(branchId ? { branchId } : {}), limit: 100 };
      const first = (await api.get<Page>('/reorder-points/low-stock', { params, signal })).data;
      const rows = [...first.data];
      for (let page = 2; (page - 1) * params.limit < first.total; page++) {
        const next = (
          await api.get<Page>('/reorder-points/low-stock', { params: { ...params, page }, signal })
        ).data;
        rows.push(...next.data);
      }
      return { rows, configured: first.configuredCount };
    },
  });
  const covered = (query.data?.rows ?? []).map((rule) => ({
    rule,
    ...orderCoverage(rule, needBy, inspectionDays),
  }));
  const visible = covered.filter((entry) => filter === 'all' || entry.group === filter);
  function modify(branch: string, fn: (current: PoDraft) => void) {
    if (!user?.id || !branch) return;
    const key = branchDraftKey(user.id, branch);
    const current = loadPoDraft(key) ?? {
      form: emptyPoForm(),
      items: [],
      mode: 'po',
      step: 0,
      savedAt: '',
    };
    fn(current);
    current.step = 0;
    current.savedAt = new Date().toISOString();
    localStorage.setItem(key, JSON.stringify(current));
    refresh((value) => value + 1);
  }
  function add(rule: OrderRule, option?: NonNullable<OrderRule['accessoryOptions']>[number]) {
    if (rule.category === 'ACCESSORY' && !option) {
      if (rule.accessoryOptions?.length === 1) option = rule.accessoryOptions[0];
      else {
        setAccessory(rule);
        return;
      }
    }
    modify(rule.branch.id, (current) => {
      const exists = current.items.some(
        (item) =>
          item.brand === rule.brand &&
          item.model === rule.model &&
          item.storage === (rule.storage ?? '') &&
          item.category === rule.category &&
          (!option ||
            (item.accessoryType === option.accessoryType &&
              item.accessoryBrand === option.accessoryBrand &&
              item.sourceName === option.name)),
      );
      if (!exists)
        current.items.push({
          ...emptyItem,
          brand: rule.brand,
          model: rule.model,
          category: rule.category,
          storage: rule.storage ?? '',
          quantity: String(rule.reorderQuantity),
          ...(option
            ? {
                accessoryType: option.accessoryType,
                accessoryBrand: option.accessoryBrand,
                sourceName: option.name,
              }
            : {}),
        });
    });
    setAccessory(null);
    setPickedBranch(rule.branch.id);
    setDraftOpen(true);
  }
  const navParams = new URLSearchParams({
    zone: 'shop',
    inventoryScope: scope,
    tab: 'reorder-points',
  });
  if (branchId) navParams.set('branchId', branchId);
  return (
    <section aria-label="รุ่นถึงจุดสั่งซื้อ" className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">รุ่นถึงจุดสั่งซื้อ</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => navigate('/stock/alerts?' + navParams)}>
            ตั้งจุดสั่งซื้อ
          </Button>
          <Button variant="outline" onClick={() => setDraftOpen(true)}>
            ใบสั่งซื้อร่าง{draft && ' (' + draft.items.length + ')'}
          </Button>
        </div>
      </div>
      <div className="my-3 flex flex-wrap gap-2" role="group" aria-label="กรองงานสั่งซื้อ">
        {filters.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className="min-h-10 rounded-lg border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
          >
            {label}
            {query.data &&
              ' ' + (id === 'all' ? covered.length : covered.filter((x) => x.group === id).length)}
          </button>
        ))}
      </div>
      {query.isLoading ? (
        <p role="status">กำลังโหลดจุดสั่งซื้อ…</p>
      ) : query.isError ? (
        <div role="alert">
          โหลดจุดสั่งซื้อไม่ได้{' '}
          <Button variant="outline" onClick={() => void query.refetch()}>
            ลองโหลดจุดสั่งซื้ออีกครั้ง
          </Button>
        </div>
      ) : !visible.length ? (
        <p className="py-4 text-sm text-muted-foreground">
          {covered.length
            ? 'ไม่มีรายการในตัวกรองนี้'
            : query.data?.configured
              ? 'สินค้าทุกรายการที่ตั้งเกณฑ์ยังสูงกว่าขั้นต่ำ'
              : 'ยังไม่ได้ตั้งขั้นต่ำในหมวดนี้'}
        </p>
      ) : (
        <ul className="divide-y">
          {visible.map(({ rule, status }) => (
            <li
              key={rule.reorderPointId}
              className="grid gap-2 py-3 text-sm md:grid-cols-[2fr_1fr_1fr_auto] md:items-center"
            >
              <div>
                <strong>{productName(rule)}</strong>
                <p className="text-muted-foreground">
                  {rule.branch.name} · {categoryLabels[rule.category] ?? rule.category}
                </p>
              </div>
              <div>
                พร้อมขาย {rule.currentStock} / ขั้นต่ำ {rule.minQuantity}
                <p className="text-muted-foreground">
                  สั่งต่อครั้ง {rule.reorderQuantity}{' '}
                  {rule.category === 'ACCESSORY' ? 'ชิ้น' : 'เครื่อง'}
                </p>
              </div>
              <div>
                {status}
                <br />
                <button className="min-h-9 text-primary underline" onClick={() => setDetail(rule)}>
                  ค้างรับ {rule.incoming?.reduce((n, x) => n + x.remaining, 0) ?? 'ดูตามสิทธิ์'}
                </button>
                {!!rule.orderedToWarehouse?.length && <p>สั่งเข้าคลังกลาง {rule.orderedToWarehouse.reduce((n,x)=>n+x.remaining,0)} หน่วย</p>}
                {!!rule.pendingApproval?.length && (
                  <p>รออนุมัติ {rule.pendingApproval.reduce((n, x) => n + x.remaining, 0)}</p>
                )}
              </div>
              <Button variant="outline" onClick={() => add(rule)}>
                เพิ่มลงร่าง
              </Button>
            </li>
          ))}
        </ul>
      )}
      {covered.some((x) => x.rule.incoming?.length) && (
        <details className="mt-3 border-t pt-3 text-sm">
          <summary className="cursor-pointer">กำหนดวันที่ต้องพร้อมขาย</summary>
          <div className="mt-2 flex flex-wrap gap-3">
            <label>
              วันที่ต้องการสินค้า{' '}
              <input
                type="date"
                className={inputClass}
                min={toBangkokDateString()}
                value={needBy}
                onChange={(e) => setNeedBy(e.target.value)}
              />
            </label>
            <label>
              ระยะเวลาตรวจรับจนพร้อมขาย (วัน){' '}
              <input
                type="number"
                className={inputClass + ' w-20'}
                min="0"
                max="365"
                value={inspectionDays}
                onChange={(e) => setInspectionDays(e.target.value)}
              />
            </label>
          </div>
        </details>
      )}
      <Dialog open={!!accessory} onOpenChange={(open) => !open && setAccessory(null)}>
        <DialogContent>
          <DialogTitle>เลือกอุปกรณ์เสริมที่จะสั่ง</DialogTitle>
          <DialogDescription>
            {accessory && productName(accessory)} · {accessory?.branch.name}
          </DialogDescription>
          {accessory?.accessoryOptions?.length ? (
            accessory.accessoryOptions.map((o) => (
              <Button variant="outline" key={JSON.stringify(o)} onClick={() => add(accessory, o)}>
                {o.name} {o.accessoryType}
              </Button>
            ))
          ) : (
            <Button
              onClick={() => {
                if (accessory) setPickedBranch(accessory.branch.id);
                setAccessory(null);
                setDraftOpen(true);
              }}
            >
              เปิดร่างเพื่อเลือกสินค้าจากแคตตาล็อก
            </Button>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent>
          <DialogTitle>ใบสั่งซื้อค้างรับ</DialogTitle>
          <DialogDescription>
            {detail && productName(detail)} · {detail?.branch.name} · เฉพาะใบสั่งซื้อที่ยืนยันส่วนงานได้
          </DialogDescription>
          {detail?.incoming?.length ? (
            <ul className="divide-y">
              {detail.incoming.map((po) => (
                <li key={po.poNumber} className="py-2">
                  <b>{po.poNumber}</b> · เหลือรับ {po.remaining} ·{' '}
                  {po.expectedDate
                    ? 'คาดรับ ' + formatThaiDate(po.expectedDate, 'Asia/Bangkok')
                    : 'รอยืนยันวันเข้า'}
                  {estimatedReadyDate(po.expectedDate, inspectionDays) &&
                    ' · คาดว่าพร้อมขาย ' +
                      formatThaiDate(
                        estimatedReadyDate(po.expectedDate, inspectionDays)! + 'T12:00:00Z',
                        'Asia/Bangkok',
                      )}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {detail?.incoming
                ? 'ไม่มีใบสั่งซื้อค้างรับที่ระบุสาขานี้'
                : 'ไม่มีสิทธิ์ดูใบสั่งซื้อของสาขานี้'}
            </p>
          )}
          {!!detail?.pendingApproval?.length && (
            <div>
              <h3>ใบสั่งซื้อรออนุมัติ</h3>
              {detail.pendingApproval.map((po) => (
                <p key={po.poNumber}>
                  {po.poNumber} · {po.remaining} หน่วย
                </p>
              ))}
            </div>
          )}
          {!!detail?.orderedToWarehouse?.length && (
            <div>
              <h3>ใบสั่งของสาขาที่ส่งเข้าคลังกลาง</h3>
              {detail.orderedToWarehouse.map((po) => (
                <p key={po.poNumber}>
                  {po.poNumber} · {po.remaining} หน่วย
                </p>
              ))}
              <p>รอตรวจสอบรายการโอนเข้าสาขา</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={draftOpen} onOpenChange={setDraftOpen}>
        <DialogContent className="max-h-[85dvh] overflow-auto">
          <DialogTitle>ใบสั่งซื้อร่าง</DialogTitle>
          <DialogDescription>
            รายการเตรียมสั่งของสาขา · บันทึกบนเครื่องนี้ 24 ชั่วโมง
          </DialogDescription>
          {!branchId && branches.length > 1 && (
            <label>
              สาขาของใบสั่งซื้อ{' '}
              <NativeSelect value={draftBranch} onChange={(e) => setPickedBranch(e.target.value)}>
                <option value="">เลือกสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
          {draftBranch && (
            <p className="text-sm">{branches.find((b) => b.id === draftBranch)?.name}</p>
          )}
          {draftBranch &&
            (!draft?.items.length ? (
              <p>ร่างยังว่าง</p>
            ) : (
              <ul className="divide-y">
                {draft.items.map((item, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <strong>{productName(item)}</strong>
                    <div>
                      <input
                        aria-label={'จำนวนสั่ง ' + productName(item)}
                        className={inputClass + ' w-20'}
                        type="number"
                        min="1"
                        max="10000"
                        defaultValue={item.quantity}
                        key={item.quantity}
                        onBlur={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isInteger(n) || n < 1 || n > 10000) {
                            e.target.value = item.quantity;
                            return;
                          }
                          modify(draftBranch, (d) => {
                            if (d.items[i]) d.items[i].quantity = String(n);
                          });
                        }}
                      />
                      <button
                        className="min-h-11 px-2 text-destructive"
                        onClick={() =>
                          modify(draftBranch, (d) => {
                            d.items.splice(i, 1);
                          })
                        }
                      >
                        นำออก
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
          <Button
            disabled={!draftKey}
            onClick={() =>
              navigate(
                '/purchase-orders?' +
                  new URLSearchParams({ zone: 'shop', stockDraftBranch: draftBranch }),
              )
            }
          >
            เพิ่มสินค้าเอง / เปิดใบสั่งซื้อ
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
