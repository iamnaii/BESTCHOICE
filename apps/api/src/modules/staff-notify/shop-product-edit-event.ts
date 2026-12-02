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
    const after = new Map(
      (
        await snapshots(
          tx,
          before.map((p) => p.id),
          fields,
          false,
        )
      ).map((p) => [p.id, p]),
    );
    const at = new Date();
    const jobs: Prisma.ShopReportJobCreateManyInput[] = [];
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { name: true, nickname: true, isSystemUser: true },
    });
    if (!actor || actor.isSystemUser) return result;
    for (const prior of before) {
      const current = after.get(prior.id);
      if (!current) continue;
      // For a first photo-based stock confirmation the intake card owns this action.
      if (
        fields.length === 1 &&
        fields[0] === 'photo:complete' &&
        !prior.stockInDate &&
        current.stockInDate
      )
        continue;
      const key = randomUUID();
      const pages = shopProductEditCards(
        { ...current, actor: staffDisplayName(actor), at },
        diff(prior, current),
      );
      pages.forEach((card, i) => {
        const eventKey = key + ':' + (i + 1);
        jobs.push({
          id: key + ':' + String(i + 1).padStart(8, '0'),
          event: EVENT,
          eventKey,
          reference: current.id,
          branchId: current.branchId,
          createdAt: at,
          nextAttemptAt: at,
          payload: {
            ...card,
            branchId: current.branchId,
            dedupeKey: eventKey,
          } as unknown as Prisma.InputJsonValue,
        });
      });
    }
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
