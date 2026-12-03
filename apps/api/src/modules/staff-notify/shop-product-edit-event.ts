import { colorDisplayName, staffDisplayName } from '@installment/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  shopProductEditCards,
  type ProductEditChange,
} from '../line-oa/flex-messages/shop-product-edit.flex';
import { PRODUCT_PHOTO_KEYS } from '../quality-control/photo-angles.util';
import type { UpdateProductDto } from '../products/dto/update-product.dto';
import { STAFF_NOTIFY_RULES_KEY } from './staff-event-catalog';
import { PRODUCT_EDIT_AWAITING_MERGE } from './shop-group-routing';

const labels = {
  name: 'ชื่อสินค้า',
  brand: 'ยี่ห้อ',
  model: 'รุ่น',
  color: 'สี',
  storage: 'ความจุ',
  imeiSerial: 'IMEI',
  serialNumber: 'Serial',
  category: 'หมวดสินค้า',
  costPrice: 'ต้นทุน',
  cashPrice: 'ราคาขายสด',
  financePrice: 'ราคาขายไฟแนนซ์',
  installmentPrice: 'ราคาผ่อนร้าน',
  conditionGrade: 'เกรดสภาพ',
  shopWarrantyDays: 'ประกันร้าน (วัน)',
  accessoriesIncluded: 'อุปกรณ์ที่มากับเครื่อง',
  cosmeticNotes: 'ตำหนิ',
  supplierId: 'ผู้จัดจำหน่าย',
  branchId: 'สาขา',
  status: 'สถานะ',
  batteryHealth: 'สุขภาพแบตเตอรี่ (%)',
  warrantyExpired: 'ประกันหมดอายุ',
  warrantyExpireDate: 'วันสิ้นสุดประกัน',
  hasBox: 'มีกล่อง',
  accessoryType: 'ประเภทอุปกรณ์เสริม',
  accessoryBrand: 'ยี่ห้ออุปกรณ์เสริม',
  deviceOrigin: 'แหล่งที่มาเครื่อง',
  warrantyTerms: 'เงื่อนไขประกัน',
  partsHistory: 'ประวัติอะไหล่',
  partsHistoryNote: 'รายละเอียดอะไหล่',
  photos: 'รูปสินค้า',
  gallery: 'รูปแกลเลอรี',
  isOnlineVisible: 'แสดงบนเว็บ',
  onlineDescription: 'คำอธิบายบนเว็บ',
  onlineCoverAngle: 'มุมรูปปก',
} satisfies Record<
  keyof UpdateProductDto | 'gallery' | 'isOnlineVisible' | 'onlineDescription' | 'onlineCoverAngle',
  string
>;
type Field = keyof typeof labels;
type Tx = Prisma.TransactionClient;
type Work<T> = (tx: Tx) => Promise<T>;
const EVENT = 'shop.product_edited';
const nameOnly = { select: { name: true } } as const;
const money = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const photoLabels = {
  front: 'ด้านหน้า',
  back: 'ด้านหลัง',
  left: 'ด้านซ้าย',
  right: 'ด้านขวา',
  top: 'ด้านบน',
  bottom: 'ด้านล่าง',
  imeiScreen: 'หน้าจอ IMEI',
  regulatory: 'ข้อมูลกำกับ',
  batteryScreen: 'หน้าจอแบตเตอรี่',
  partsHistoryScreen: 'ประวัติอะไหล่',
};

function format(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (Prisma.Decimal.isDecimal(value)) return '฿' + money.format(value.toNumber());
  if (value instanceof Date) return value.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' });
  if (typeof value === 'boolean') return value ? 'ใช่' : 'ไม่ใช่';
  if (Array.isArray(value))
    return value.length ? value.map((item) => JSON.stringify(item)).join(', ') : null;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
interface Entry {
  label: string;
  value: string | null;
  images?: string[];
  identity?: string;
}
interface Snapshot {
  stockInDate: Date | null;
  id: string;
  branchId: string;
  branch: string;
  model: string;
  imei: string | null;
  serial: string | null;
  entries: Map<string, Entry>;
}

async function snapshots(tx: Tx, ids: string[], keys: string[], requireIntake: boolean) {
  const fields = (Object.keys(labels) as Field[]).filter((k) => keys.includes(k));
  const photoFields = PRODUCT_PHOTO_KEYS.filter((k) => keys.includes('photo:' + k));
  const priceRows = keys.includes('prices');
  const products = await tx.product.findMany({
    where: {
      id: { in: ids },
      deletedAt: null,
      ...(requireIntake
        ? {
            branch: { company: { companyCode: 'SHOP' } },
            OR: [
              { stockInDate: { not: null } },
              {
                receivingItem: {
                  status: 'PASS',
                  deletedAt: null,
                  receiving: {
                    deletedAt: null,
                    po: { deletedAt: null, status: { not: 'CANCELLED' } },
                  },
                },
              },
              {
                tradeIns: {
                  some: {
                    deletedAt: null,
                    status: { in: ['ACCEPTED', 'COMPLETED'] },
                    idCardVerifiedAt: { not: null },
                  },
                },
              },
            ],
          }
        : {}),
    },
    select: {
      ...Object.fromEntries(fields.map((k) => [k, true])),
      stockInDate: true,
      id: true,
      branchId: true,
      branch: nameOnly,
      name: true,
      model: true,
      color: true,
      storage: true,
      imeiSerial: true,
      serialNumber: true,
      supplier: fields.includes('supplierId') ? nameOnly : false,
      prices: priceRows && {
        where: { deletedAt: null },
        select: { id: true, label: true, amount: true, isDefault: true },
      },
      productPhotos: (photoFields.length > 0 || keys.includes('photo:complete')) && {
        select: {
          ...Object.fromEntries(photoFields.map((k) => [k, true])),
          deletedAt: true,
          isCompleted: true,
        },
      },
    },
  });
  return products.map((p) => {
    const entries = new Map<string, Entry>();
    const values: Record<string, unknown> = p;
    for (const key of fields) {
      const raw = values[key];
      if (key === 'gallery' || key === 'photos') {
        const images = ((raw ?? []) as string[]).map(digest);
        entries.set(key, { label: labels[key], value: images.length + ' รูป', images });
      } else if (key === 'supplierId' || key === 'branchId') {
        entries.set(key, {
          label: labels[key],
          value: (key === 'branchId' ? p.branch : p.supplier)?.name ?? null,
          identity: String(raw ?? ''),
        });
      } else entries.set(key, { label: labels[key], value: format(raw) });
    }
    for (const price of p.prices ?? [])
      entries.set('price:' + price.id, {
        label: 'ราคาขาย',
        value: price.label + ' ' + format(price.amount) + (price.isDefault ? ' (ค่าเริ่มต้น)' : ''),
      });
    const photo = p.productPhotos?.deletedAt ? null : p.productPhotos;
    for (const key of photoFields) {
      const raw = (photo as Record<string, unknown> | null)?.[key];
      const images = typeof raw === 'string' && raw ? [digest(raw)] : [];
      entries.set('photo:' + key, {
        label: 'รูป' + photoLabels[key],
        value: images.length + ' รูป',
        images,
      });
    }
    if (keys.includes('photo:complete'))
      entries.set('photo:complete', {
        label: 'ยืนยันรูปครบ',
        value: photo?.isCompleted ? 'ยืนยันแล้ว' : 'ยังไม่ยืนยัน',
      });
    return {
      stockInDate: p.stockInDate,
      id: p.id,
      branchId: p.branchId,
      branch: p.branch.name,
      model: [p.model || p.name, colorDisplayName(p.color), p.storage].filter(Boolean).join(' · '),
      imei: p.imeiSerial,
      serial: p.serialNumber,
      entries,
    } satisfies Snapshot;
  });
}

function diff(before: Snapshot, after: Snapshot) {
  const changes: ProductEditChange[] = [];
  for (const key of new Set([...before.entries.keys(), ...after.entries.keys()])) {
    const a = before.entries.get(key),
      b = after.entries.get(key);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const change = { label: (b ?? a)!.label, before: a?.value ?? null, after: b?.value ?? null };
    if (a?.images && b?.images) {
      const remaining = [...a.images];
      let added = 0;
      for (const image of b.images) {
        const index = remaining.indexOf(image);
        if (index < 0) added++;
        else remaining.splice(index, 1);
      }
      const notes = [
        added && 'เพิ่ม ' + added + ' รูป',
        remaining.length && 'ลบ ' + remaining.length + ' รูป',
      ].filter(Boolean);
      change.after += ' (' + (notes.join(', ') || 'สลับลำดับ') + ')';
    } else if (a?.identity !== b?.identity && change.before === change.after) {
      change.before += ' (' + a?.identity + ')';
      change.after += ' (' + b?.identity + ')';
    }
    changes.push(change);
  }
  return changes;
}

/** One card per person per device: wait this long after the last edit before sending. */
export const PRODUCT_EDIT_MERGE_WINDOW_MS = 2 * 60_000;
/** Continuous editing still produces a card this long after the first edit of the group. */
export const PRODUCT_EDIT_MERGE_CAP_MS = 10 * 60_000;

/** Stored on page 1 of a waiting group: what the device looked like before the person's first edit. */
interface MergeState {
  v: 1;
  actorId: string;
  firstAt: string;
  fields: string[];
  pages: number;
  before: Record<string, Entry>;
}
interface WaitingRow {
  id: string;
  reference: string;
  eventKey: string;
  merge: MergeState | null;
}
interface WaitingGroup {
  ids: string[];
  state: MergeState | null;
}

/** Price rows are captured under the `prices` field; every other entry key is its own field. */
const entryField = (key: string) => (key.startsWith('price:') ? 'prices' : key);

/** Lock the product's waiting pages so a worker claim cannot interleave with the merge. */
async function lockWaitingGroups(tx: Tx, ids: string[]) {
  const rows = await tx.$queryRaw<WaitingRow[]>`
    SELECT id, reference, event_key AS "eventKey", payload->'mergeState' AS merge
    FROM shop_report_jobs
    WHERE event = ${EVENT} AND reference IN (${Prisma.join(ids)}) AND deleted_at IS NULL
      AND status = 'PENDING' AND detail = ${PRODUCT_EDIT_AWAITING_MERGE}
    ORDER BY id FOR UPDATE`;
  const byProduct = new Map<string, Map<string, WaitingGroup>>();
  for (const row of rows) {
    const groups = byProduct.get(row.reference) ?? new Map<string, WaitingGroup>();
    byProduct.set(row.reference, groups);
    const key = row.eventKey.split(':')[0];
    const group = groups.get(key) ?? { ids: [], state: null };
    groups.set(key, group);
    group.ids.push(row.id);
    if (row.eventKey.endsWith(':1') && row.merge?.v === 1) group.state = row.merge;
  }
  return byProduct;
}

@Injectable()
export class ProductEditTracker {
  async capture<T>(tx: Tx, actorId: string, ids: string[], fields: string[], work: Work<T>) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('staff_notify_rules'))`;
    const config = await tx.systemConfig.findFirst({
      where: { key: STAFF_NOTIFY_RULES_KEY, deletedAt: null },
      select: { value: true },
    });
    let enabled = false;
    try {
      enabled = JSON.parse(config?.value ?? '{}')?.[EVENT]?.enabled === true;
    } catch {
      /* Default disabled */
    }
    if (!enabled || !ids.length) return work(tx);
    await tx.$queryRaw`SELECT id FROM products WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const before = await snapshots(tx, ids, fields, true);
    const result = await work(tx);
    if (!before.length) return result;
    const at = new Date();
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { name: true, nickname: true, isSystemUser: true },
    });
    const waiting = await lockWaitingGroups(
      tx,
      before.map((p) => p.id),
    );
    const own = new Map<string, WaitingGroup[]>();
    const release: string[] = [];
    for (const [productId, groups] of waiting)
      for (const group of groups.values()) {
        // Another person's (or a half-claimed) group is sent as it is, before this edit's card.
        if (
          actor &&
          !actor.isSystemUser &&
          group.state?.actorId === actorId &&
          group.state.pages === group.ids.length
        )
          own.set(productId, [...(own.get(productId) ?? []), group]);
        else release.push(...group.ids);
      }
    if (release.length)
      await tx.shopReportJob.updateMany({
        where: { id: { in: release } },
        data: { detail: null, nextAttemptAt: at },
      });
    if (!actor || actor.isSystemUser) return result;

    // Earliest value per field wins; fields first touched by this edit start from `prior`.
    const plans = before.map((prior) => {
      const groups = (own.get(prior.id) ?? []).sort(
        (a, b) => Date.parse(a.state!.firstAt) - Date.parse(b.state!.firstAt),
      );
      const covered = new Set<string>();
      const entries = new Map<string, Entry>();
      for (const { state } of groups) {
        const added = state!.fields.filter((field) => !covered.has(field));
        for (const [key, entry] of Object.entries(state!.before))
          if (added.includes(entryField(key))) entries.set(key, entry);
        added.forEach((field) => covered.add(field));
      }
      const fresh = fields.filter((field) => !covered.has(field));
      for (const [key, entry] of prior.entries)
        if (fresh.includes(entryField(key))) entries.set(key, entry);
      fresh.forEach((field) => covered.add(field));
      return {
        prior,
        groups,
        union: [...covered],
        start: { ...prior, entries } satisfies Snapshot,
        firstAt: groups.length ? new Date(groups[0].state!.firstAt) : at,
      };
    });
    const after = new Map<string, Snapshot>();
    const bySignature = new Map<string, string[]>();
    for (const plan of plans) {
      const signature = JSON.stringify([...plan.union].sort());
      bySignature.set(signature, [...(bySignature.get(signature) ?? []), plan.prior.id]);
    }
    for (const [signature, productIds] of bySignature)
      for (const snapshot of await snapshots(tx, productIds, JSON.parse(signature), false))
        after.set(snapshot.id, snapshot);

    const jobs: Prisma.ShopReportJobCreateManyInput[] = [];
    const merged: string[] = [];
    for (const { prior, groups, union, start, firstAt } of plans) {
      const current = after.get(prior.id);
      if (!current) continue;
      // For a first photo-based stock confirmation the intake card owns this action;
      // an earlier waiting card of the same person is left to go out as it is.
      if (
        fields.length === 1 &&
        fields[0] === 'photo:complete' &&
        !prior.stockInDate &&
        current.stockInDate
      )
        continue;
      merged.push(...groups.flatMap((group) => group.ids));
      const key = randomUUID();
      const pages = shopProductEditCards(
        { ...current, actor: staffDisplayName(actor), at },
        diff(start, current),
      );
      const sendAt = new Date(
        Math.min(
          at.getTime() + PRODUCT_EDIT_MERGE_WINDOW_MS,
          firstAt.getTime() + PRODUCT_EDIT_MERGE_CAP_MS,
        ),
      );
      const mergeState: MergeState = {
        v: 1,
        actorId,
        firstAt: firstAt.toISOString(),
        fields: union,
        pages: pages.length,
        before: Object.fromEntries(start.entries),
      };
      pages.forEach((card, i) => {
        const eventKey = key + ':' + (i + 1);
        jobs.push({
          id: key + ':' + String(i + 1).padStart(8, '0'),
          event: EVENT,
          eventKey,
          reference: current.id,
          branchId: current.branchId,
          createdAt: at,
          nextAttemptAt: sendAt,
          detail: PRODUCT_EDIT_AWAITING_MERGE,
          payload: {
            ...card,
            branchId: current.branchId,
            dedupeKey: eventKey,
            ...(i === 0 ? { mergeState } : {}),
          } as unknown as Prisma.InputJsonValue,
        });
      });
    }
    // The superseded pages keep their rows (soft-deleted) so delivery sees them as withdrawn.
    if (merged.length)
      await tx.shopReportJob.updateMany({
        where: { id: { in: merged } },
        data: { status: 'SKIPPED', detail: 'merged', deletedAt: at },
      });
    if (jobs.length) await tx.shopReportJob.createMany({ data: jobs });
    return result;
  }
}

/** Join an existing domain transaction through its Prisma adapter. Single-statement callers keep their old path when untracked. */
export function productEditWrite<T>(
  db: PrismaService,
  tracker: ProductEditTracker | undefined,
  actor: string | null | undefined,
  ids: string[],
  fields: string[],
  work: Work<T>,
  originallyTransactional = false,
): Promise<T> {
  if (actor && tracker)
    return db.$transaction((tx) => tracker.capture(tx, actor, ids, fields, work), {
      timeout: 30000,
    });
  return originallyTransactional ? db.$transaction(work) : work(db);
}
