// แผงรายละเอียดเครื่อง (ปุ่ม › ท้ายแถว) — ทุกช่องของเครื่องเดียวในที่เดียว + เครื่องไทย/นอก + การ์ดราคาแบบหน้าเพิ่มเครื่อง
// แก้แล้วบันทึกลงตารางทันที (ไม่มีปุ่มบันทึก) · เลื่อนเครื่องก่อน/ถัดไปได้จากแถบล่าง
import { useId, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Camera, Check, ChevronLeft, ChevronRight } from '@/lib/icons';
import { colorDisplayName } from '@installment/shared';
import { NumberInput } from '@/components/ui/NumberInput';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { formControlClass, formLabelClass } from '@/components/ui/form-styles';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatThaiDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { getModelInfo } from '@/data/productCatalog';
import PriceCard from '@/pages/ProductCreatePage/components/PriceCard';
import {
  computeCardQuote,
  EMPTY_PRICE_FIELDS,
  gfinBlocked,
  templateFields,
  templateLabelOf,
  toQuoteContexts,
  type PriceKey,
} from '@/pages/ProductCreatePage/utils/priceCard';
import { useBcConfig } from '@/pages/ProductDetailPage/hooks/useBcConfig';
import { useGfinTables } from '@/pages/ProductDetailPage/hooks/useGfinTables';
import type { ReceivingUnitForm } from '../../types';
import {
  conditionLabel,
  hasDeviceOrigin,
  isAccessoryUnit,
  isUsedUnit,
  setUnitStatus,
  toggleFailedItem,
} from '../../receiving-flow.util';
import { groupTitle, warrantyMonthsLeft } from '../../receiving-table.util';
import {
  templateLookupQuery,
  unitPriceFields,
  withUnitPriceFields,
} from '../../receiving-price.util';
import { pricingTemplateQueryOptions } from '../../hooks/useReceivingTemplates';
import { ImeiText, Segmented } from './cells';
import { FailChips, RejectDetailInput, needsRejectDetail } from './FailChips';
import { formatCost, type ReceivingTableNav } from './table-context';

interface ReceivingUnitDrawerProps {
  units: ReceivingUnitForm[];
  /** เครื่องที่เปิดอยู่ · null = ปิด */
  idx: number | null;
  onIdxChange: (idx: number) => void;
  onClose: () => void;
  nav: ReceivingTableNav;
  dups: ReadonlyMap<number, number>;
  today: string;
}

const sectionCls = 'space-y-3 border-t border-border pt-5 first:border-t-0 first:pt-0';
const sectionTitleCls = 'text-sm font-semibold leading-snug';

export function ReceivingUnitDrawer({
  units,
  idx,
  onIdxChange,
  onClose,
  nav,
  dups,
  today,
}: ReceivingUnitDrawerProps) {
  // เก็บเครื่องล่าสุดไว้ให้แผงยังมีเนื้อหาระหว่างเลื่อนปิด
  const lastIdx = useRef<number | null>(null);
  if (idx !== null) lastIdx.current = idx;
  const shown = idx ?? lastIdx.current;
  const u = shown !== null ? units[shown] : undefined;

  const phoneIdx = useMemo(
    () => units.map((x, i) => (isAccessoryUnit(x) ? -1 : i)).filter((i) => i >= 0),
    [units],
  );
  const pos = shown !== null ? phoneIdx.indexOf(shown) : -1;
  const prev = pos > 0 ? phoneIdx[pos - 1] : null;
  const next = pos >= 0 && pos < phoneIdx.length - 1 ? phoneIdx[pos + 1] : null;
  // "จาก N" เฉพาะเมื่อเครื่องเรียงเป็น 1..N (อุปกรณ์อยู่ท้าย) — ไม่งั้นเลขลำดับกับจำนวนไม่ตรงกัน
  const contiguous = phoneIdx.every((v, i) => v === i);

  return (
    <Sheet open={idx !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[560px]">
        {u && shown !== null && !isAccessoryUnit(u) && (
          <>
            <DrawerHeader u={u} n={shown + 1} total={contiguous ? phoneIdx.length : null} />
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              <UnitDetail
                key={shown}
                u={u}
                idx={shown}
                dupPartner={dups.get(shown)}
                nav={nav}
                today={today}
              />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
              <button
                type="button"
                disabled={prev === null}
                onClick={() => prev !== null && onIdxChange(prev)}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                {prev !== null ? `เครื่องที่ ${prev + 1}` : 'เครื่องก่อนหน้า'}
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs leading-snug text-muted-foreground">
                <Check className="size-3.5 text-primary" aria-hidden="true" />
                บันทึกให้อัตโนมัติ
              </span>
              <button
                type="button"
                disabled={next === null}
                onClick={() => next !== null && onIdxChange(next)}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                {next !== null ? `เครื่องที่ ${next + 1}` : 'เครื่องถัดไป'}
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function DrawerHeader({ u, n, total }: { u: ReceivingUnitForm; n: number; total: number | null }) {
  const meta = [
    u.storage,
    u.color ? colorDisplayName(u.color) : '',
    `ทุน ${formatCost(u.costPrice)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <SheetHeader className="space-y-2 border-b border-border px-5 pt-5 pb-4 text-left">
      <SheetTitle className="text-lg leading-snug">
        เครื่องที่ {n}
        {total !== null && (
          <span className="text-sm font-normal text-muted-foreground"> จาก {total}</span>
        )}
      </SheetTitle>
      <SheetDescription className="leading-snug">
        <span className="font-medium text-foreground">{groupTitle(u)}</span> · {conditionLabel(u)}
        <span className="block text-[13px]">{meta}</span>
      </SheetDescription>
      {(u.imeiSerial.trim() || u.serialNumber.trim()) && (
        <div className="flex flex-wrap items-center gap-2">
          {u.imeiSerial.trim() && <ImeiText imei={u.imeiSerial} />}
          {u.serialNumber.trim() && (
            <span className="inline-flex h-6 items-center rounded-md border border-border bg-muted px-2 font-mono text-xs">
              S/N {u.serialNumber}
            </span>
          )}
        </div>
      )}
      {isUsedUnit(u) && (
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium leading-snug text-warning-strong">
          <Camera className="size-3.5" aria-hidden="true" />
          รูปแนบทีหลัง · เข้าคิว รอถ่ายรูป ก่อนขาย
        </span>
      )}
    </SheetHeader>
  );
}

function UnitDetail({
  u,
  idx,
  dupPartner,
  nav,
  today,
}: {
  u: ReceivingUnitForm;
  idx: number;
  dupPartner?: number;
  nav: ReceivingTableNav;
  today: string;
}) {
  const ids = useId();
  const set = (patch: Partial<ReceivingUnitForm>) => nav.update(idx, (x) => ({ ...x, ...patch }));
  const used = isUsedUnit(u);
  const reject = u.status === 'REJECT';
  // ไทย/นอก บังคับทุกเครื่องที่ผ่าน (เจ้าของ 4/12)
  const originMissing = u.status === 'PASS' && !hasDeviceOrigin(u);
  const isDup = dupPartner !== undefined;
  const showIdInputs = u.imeiSerial.trim() === '' || u.serialNumber.trim() === '' || isDup;

  return (
    <div className="space-y-5">
      {showIdInputs && (
        <section className={sectionCls} aria-labelledby={`${ids}-id`}>
          <h3 id={`${ids}-id`} className={sectionTitleCls}>
            IMEI และซีเรียล
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={`${ids}-imei`} className={formLabelClass}>
                IMEI<span className="text-destructive"> *</span>
              </label>
              <input
                id={`${ids}-imei`}
                value={u.imeiSerial}
                onChange={(e) => set({ imeiSerial: e.target.value })}
                aria-invalid={isDup}
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                placeholder="สแกน / พิมพ์ IMEI"
                className={cn(formControlClass, 'font-mono aria-[invalid=true]:border-destructive')}
              />
              {isDup && (
                <p className="mt-1 flex items-center gap-1 text-xs leading-snug text-destructive">
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  ซ้ำกับเครื่องที่ {dupPartner + 1}
                </p>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor={`${ids}-serial`} className={formLabelClass}>
                ซีเรียล<span className="text-destructive"> *</span>
              </label>
              <input
                id={`${ids}-serial`}
                value={u.serialNumber}
                onChange={(e) => set({ serialNumber: e.target.value.toUpperCase() })}
                autoComplete="off"
                spellCheck={false}
                placeholder="ซีเรียล"
                className={cn(formControlClass, 'font-mono')}
              />
            </div>
          </div>
        </section>
      )}

      <section className={sectionCls} aria-labelledby={`${ids}-status`}>
        <h3 id={`${ids}-status`} className={sectionTitleCls}>
          ผลตรวจ<span className="text-destructive"> *</span>
        </h3>
        <Segmented
          value={u.status || null}
          label="ผลตรวจเครื่องนี้"
          options={[
            { value: 'PASS', label: 'ผ่าน' },
            { value: 'REJECT', label: 'ไม่ผ่าน', tone: 'destructive' },
          ]}
          onChange={(v) => nav.update(idx, (x) => setUnitStatus(x, v))}
        />
        {!reject && (
          <p className="text-xs leading-snug text-muted-foreground">
            ผ่านทุกข้อ ไม่ต้องติ๊กรายละเอียด
          </p>
        )}
        {reject && (
          <div className="space-y-3 rounded-lg border border-destructive/25 bg-destructive/[0.04] p-3">
            <p className="text-sm font-medium leading-snug">
              อะไรไม่ผ่าน<span className="text-destructive"> *</span>{' '}
              <span className="font-normal text-muted-foreground">
                เลือกได้หลายข้อ · เลือกแล้ว {u.failedItems.length} ข้อ
              </span>
            </p>
            <FailChips
              u={u}
              labelWidth="w-24"
              onToggle={(key) => nav.update(idx, (x) => toggleFailedItem(x, key))}
            />
            <div>
              <label htmlFor={`${ids}-detail`} className={formLabelClass}>
                รายละเอียด{needsRejectDetail(u) && <span className="text-destructive"> *</span>}
              </label>
              <RejectDetailInput
                id={`${ids}-detail`}
                u={u}
                onChange={(v) => set({ rejectReason: v })}
              />
            </div>
            <p className="text-xs leading-snug text-muted-foreground">
              เครื่องไม่ผ่านไม่เข้าคลัง ไม่ต้องกรอกแบต ประกันศูนย์ และราคา
            </p>
          </div>
        )}
      </section>

      {used && !reject && <UsedSection u={u} idx={idx} nav={nav} today={today} />}

      {!reject && (
        <section className={sectionCls} aria-labelledby={`${ids}-origin`}>
          <h3 id={`${ids}-origin`} className={sectionTitleCls}>
            เครื่องไทย / เครื่องนอก<span className="text-destructive"> *</span>
          </h3>
          <Segmented
            value={hasDeviceOrigin(u) ? (u.deviceOrigin as 'THAI' | 'IMPORTED') : null}
            label="เครื่องไทย หรือ เครื่องนอก"
            invalid={originMissing}
            describedBy={originMissing ? `${ids}-origin-err` : undefined}
            options={[
              { value: 'THAI', label: 'เครื่องไทย' },
              { value: 'IMPORTED', label: 'เครื่องนอก' },
            ]}
            onChange={(v) => set({ deviceOrigin: v })}
          />
          {originMissing ? (
            <p
              id={`${ids}-origin-err`}
              className="flex items-center gap-1.5 text-xs leading-snug text-destructive"
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              ต้องเลือกก่อนบันทึก — ราคากลางเปลี่ยนตามเครื่องไทย/เครื่องนอก
            </p>
          ) : (
            <p className="text-xs leading-snug text-muted-foreground">
              ราคากลางเปลี่ยนตามเครื่องไทย/เครื่องนอก
            </p>
          )}
        </section>
      )}

      <section className={sectionCls}>
        {u.status === 'PASS' ? (
          <UnitPriceCard u={u} idx={idx} nav={nav} />
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2.5 text-sm leading-snug text-muted-foreground">
            {reject ? 'เครื่องไม่ผ่าน ไม่ต้องตั้งราคา' : 'เลือกผลตรวจก่อน แล้วจึงตั้งราคา'}
          </p>
        )}
      </section>
    </div>
  );
}

function UsedSection({
  u,
  idx,
  nav,
  today,
}: {
  u: ReceivingUnitForm;
  idx: number;
  nav: ReceivingTableNav;
  today: string;
}) {
  const ids = useId();
  const set = (patch: Partial<ReceivingUnitForm>) => nav.update(idx, (x) => ({ ...x, ...patch }));
  const battery = Number(u.batteryHealth);
  const batteryBad =
    u.batteryHealth.trim() !== '' && (!Number.isFinite(battery) || battery < 0 || battery > 100);
  const left =
    !u.warrantyExpired && u.warrantyExpireDate
      ? warrantyMonthsLeft(u.warrantyExpireDate, today)
      : undefined;
  return (
    <section className={sectionCls} aria-labelledby={`${ids}-used`}>
      <h3 id={`${ids}-used`} className={sectionTitleCls}>
        ข้อมูลมือสอง
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={`${ids}-battery`} className={formLabelClass}>
            แบต %<span className="text-destructive"> *</span>
          </label>
          <NumberInput
            id={`${ids}-battery`}
            value={u.batteryHealth}
            onChange={(e) => set({ batteryHealth: e.target.value })}
            min={0}
            max={100}
            aria-invalid={batteryBad}
            placeholder="เช่น 87"
          />
          {batteryBad && <p className="mt-1 text-xs leading-snug text-destructive">ใส่ 0–100</p>}
        </div>
        <div className="min-w-0">
          <span className={formLabelClass}>กล่อง</span>
          <Segmented
            value={u.hasBox ? 'YES' : 'NO'}
            label="กล่อง"
            options={[
              { value: 'YES', label: 'มีกล่อง' },
              { value: 'NO', label: 'ไม่มีกล่อง' },
            ]}
            onChange={(v) => set({ hasBox: v === 'YES' })}
          />
        </div>
      </div>
      <div>
        <span className={formLabelClass}>
          ประกันศูนย์<span className="text-destructive"> *</span>
        </span>
        <div className="flex flex-wrap items-start gap-3">
          <Segmented
            value={u.warrantyExpired === null ? null : u.warrantyExpired ? 'EXPIRED' : 'HAS'}
            label="ประกันศูนย์"
            options={[
              { value: 'HAS', label: 'ยังมี' },
              { value: 'EXPIRED', label: 'หมดแล้ว' },
            ]}
            onChange={(v) =>
              set(
                v === 'HAS'
                  ? { warrantyExpired: false }
                  : { warrantyExpired: true, warrantyExpireDate: '' },
              )
            }
          />
          {u.warrantyExpired === false && (
            <div className="min-w-[200px] flex-1">
              <ThaiDateInput
                value={u.warrantyExpireDate}
                onChange={(e) => set({ warrantyExpireDate: e.target.value })}
                min={today}
                aria-label="วันหมดประกันศูนย์"
                aria-invalid={u.warrantyExpireDate.trim() === ''}
                placeholder="วันหมดประกัน"
              />
              {left !== undefined && (
                <p
                  className={cn(
                    'mt-1 text-xs leading-snug',
                    left === null ? 'text-warning-strong' : 'text-muted-foreground',
                  )}
                >
                  ถึง {formatThaiDate(u.warrantyExpireDate)} ·{' '}
                  {left === null
                    ? 'วันที่นี้ผ่านมาแล้ว'
                    : left === 0
                      ? 'เหลือไม่ถึงเดือน'
                      : `เหลือประมาณ ${left} เดือน`}
                </p>
              )}
            </div>
          )}
        </div>
        {u.warrantyExpired === null && (
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            ราคามือสองขึ้นเองหลังเลือกประกันศูนย์
          </p>
        )}
      </div>
    </section>
  );
}

/** การ์ดราคาตัวเดียวกับหน้าเพิ่มเครื่อง — ราคากลางอ่านจาก cache เดียวกับตาราง (ไม่ยิงซ้ำ) */
function UnitPriceCard({
  u,
  idx,
  nav,
}: {
  u: ReceivingUnitForm;
  idx: number;
  nav: ReceivingTableNav;
}) {
  const key = templateLookupQuery(u);
  const templateQuery = useQuery({
    ...pricingTemplateQueryOptions(key ?? ''),
    enabled: key !== null,
  });
  const template = key === null ? null : templateQuery.data;
  const templatePrices = useMemo(() => (template ? templateFields(template) : null), [template]);
  const templateFailed = key !== null && templateQuery.isError && templateQuery.data === undefined;
  const storageMissing =
    !!u.brand &&
    !!u.model &&
    !u.storage &&
    (getModelInfo(u.brand, u.model)?.storage?.length ?? 0) > 0;

  const bcConfigQuery = useBcConfig(u.category, true);
  const gfinQuery = useGfinTables(true);
  const gfinTables = gfinQuery.tables;
  const gfinTablesState: 'ready' | 'loading' | 'failed' =
    gfinTables !== undefined ? 'ready' : gfinQuery.isError ? 'failed' : 'loading';
  const contexts = useMemo(
    () => toQuoteContexts(u.category, bcConfigQuery.data, gfinTables),
    [u.category, bcConfigQuery.data, gfinTables],
  );
  const fields = unitPriceFields(u);
  const quote = useMemo(
    () =>
      computeCardQuote({
        category: u.category,
        brand: u.brand ?? '',
        model: u.model ?? '',
        storage: u.storage ?? '',
        deviceOrigin: u.deviceOrigin ?? '',
        fields,
        template: template ?? null,
        costPrice: u.costPrice,
        contexts,
      }),
    // fields เปลี่ยน reference ทุก render — ผูกกับค่าในช่องแทน
    [
      u.category,
      u.brand,
      u.model,
      u.storage,
      u.deviceOrigin,
      u.costPrice,
      fields.cash,
      fields.bc,
      fields.finance,
      template,
      contexts,
    ],
  );
  const isGfinBlocked = useMemo(
    () =>
      gfinBlocked({
        category: u.category,
        brand: u.brand ?? '',
        model: u.model ?? '',
        storage: u.storage ?? '',
        deviceOrigin: '',
        fields: EMPTY_PRICE_FIELDS,
        template: null,
        costPrice: '',
        gfinTables,
      }),
    [u.category, u.brand, u.model, u.storage, gfinTables],
  );

  return (
    <PriceCard
      category={u.category}
      fields={fields}
      onFieldChange={(k: PriceKey, value: string) =>
        nav.update(idx, (x) => withUnitPriceFields(x, { ...unitPriceFields(x), [k]: value }))
      }
      templatePrices={templatePrices}
      templateLabel={templateLabelOf({
        model: u.model ?? '',
        storage: u.storage ?? '',
        category: u.category,
      })}
      templateNotFound={key !== null && template === null && !storageMissing}
      storageMissing={storageMissing}
      templateFailed={templateFailed}
      onUseTemplate={() => {
        if (templatePrices) nav.update(idx, (x) => withUnitPriceFields(x, templatePrices));
      }}
      onRetry={() => {
        if (key !== null && templateQuery.isError) void templateQuery.refetch();
        if (bcConfigQuery.isError) void bcConfigQuery.refetch();
        if (gfinQuery.isError) gfinQuery.retry();
      }}
      quote={quote}
      gfinBlocked={isGfinBlocked}
      bcConfigMissing={
        !bcConfigQuery.isError &&
        !bcConfigQuery.isFetching &&
        !bcConfigQuery.data?.allowedMonths?.length
      }
      bcConfigFailed={bcConfigQuery.isError}
      gfinTablesState={gfinTablesState}
      accessoryProfit={null}
      costEntered={u.costPrice.trim() !== ''}
    />
  );
}
