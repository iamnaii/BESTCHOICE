import { useId, useState, type ReactNode } from 'react';
import { FileText, RefreshCw, Shield, ShieldCheck, ShieldOff } from '@/lib/icons';
import type { LiffDeviceWarranty } from '@installment/shared';
import { formatDateMedium } from '@/utils/formatters';
import { liffDownloadPath, onLiffDownloadClick } from '@/lib/liff-download';
import { warrantyTimeline } from './warranty-timeline';
import WarrantyTermsSheet from './WarrantyTermsSheet';
import { LIFF_BRANCH_PHONE } from '../liff-contact';

interface Props {
  device: LiffDeviceWarranty;
  terms: string[];
  /** เครื่องที่ซื้อสด/ไฟแนนซ์นอก — แสดงแถวการซื้อ + ปุ่มดูใบเสร็จ */
  purchase?: { saleId: string; saleType: 'CASH' | 'EXTERNAL_FINANCE' };
}

const BADGE: Record<LiffDeviceWarranty['status'], { label: string; Icon: typeof Shield; className: string }> = {
  IN_SHOP_WARRANTY: { label: 'อยู่ในประกันร้าน', Icon: ShieldCheck, className: 'border-primary/30 bg-primary/10 text-primary' },
  IN_MANUFACTURER: { label: 'อยู่ในประกันศูนย์', Icon: Shield, className: 'border-border bg-muted text-foreground' },
  EXPIRED: { label: 'หมดประกันแล้ว', Icon: ShieldOff, className: 'border-border bg-muted text-muted-foreground' },
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 flex flex-col text-right">{children}</dd>
    </div>
  );
}

/** การ์ดประกันของเครื่องหนึ่งเครื่อง (CRM ก้อน 2 · แบบหน้าจอกระดาน Main / Completed / CashBuyer) */
export default function LiffWarrantyCard({ device, terms, purchase }: Props) {
  const [termsOpen, setTermsOpen] = useState(false);
  const badge = BADGE[device.status];
  const timeline = warrantyTimeline(device);
  const titleId = `warranty-${useId()}`;
  const hasShopWarranty = !!device.shopWarrantyEndDate;
  const barStart = device.shopWarrantyStartDate;

  return (
    <section aria-labelledby={titleId} className="rounded-[22px] border border-border/50 bg-card p-[18px] shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <h2 id={titleId} className="break-words text-[15px] font-semibold leading-snug text-foreground">
            {device.title}
          </h2>
          {device.imeiSerial && (
            <div translate="no" className="font-mono text-xs text-muted-foreground">
              IMEI {device.imeiSerial}
            </div>
          )}
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-snug ${badge.className}`}>
          <badge.Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
          {badge.label}
        </span>
      </div>

      {device.exchangeDaysLeft !== null && device.exchangeUntil && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-primary/30 bg-primary/10 p-3">
          <RefreshCw className="mt-0.5 size-[18px] shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
          <div className="space-y-0.5 leading-snug text-primary">
            <div className="text-[13.5px] font-bold">ช่วงเปลี่ยนเครื่อง เหลืออีก {device.exchangeDaysLeft} วัน</div>
            <div className="text-[13px]">
              ถ้าพบตำหนิจากการผลิต เปลี่ยนเครื่องรุ่นเดิมได้ถึง {formatDateMedium(device.exchangeUntil)}
            </div>
          </div>
        </div>
      )}

      {timeline && barStart && device.shopWarrantyEndDate && (
        <figure className="m-0 space-y-2">
          <div
            role="img"
            aria-label={`ประกันร้าน${device.shopWarrantyDays ? ` ${device.shopWarrantyDays} วัน` : ''} ตั้งแต่ ${formatDateMedium(barStart)} ถึง ${formatDateMedium(device.shopWarrantyEndDate)} ${timeline.exchangePct > 0 ? '· 7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม' : '· ซ่อมตามประกันร้าน'}`}
            className="relative pt-5"
          >
            <span
              className="absolute top-0 whitespace-nowrap text-[11px] font-bold leading-snug text-foreground"
              style={{ left: `${timeline.todayPct}%`, transform: `translateX(-${Math.min(50, Math.max(0, timeline.todayPct * 10))}%)` }}
            >
              วันนี้
            </span>
            <span
              className="absolute top-4 -ml-px h-[18px] w-0.5 rounded-sm bg-foreground"
              style={{ left: `${timeline.todayPct}%` }}
            />
            <div className="flex h-2.5 overflow-hidden rounded-full">
              {timeline.exchangePct > 0 && (
                <span
                  className={timeline.exchangePassed ? 'bg-muted-foreground' : 'bg-primary'}
                  style={{ width: `${timeline.exchangePct}%` }}
                />
              )}
              <span className="flex-1 bg-primary/25" />
            </div>
          </div>
          <figcaption className="space-y-1.5">
            <div className="flex justify-between gap-3 text-xs leading-snug text-muted-foreground">
              <span>รับเครื่อง {formatDateMedium(barStart)}</span>
              <span>ถึง {formatDateMedium(device.shopWarrantyEndDate)}</span>
            </div>
            <div className="flex flex-wrap gap-3.5 text-xs leading-snug text-foreground">
              {timeline.exchangePct > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${timeline.exchangePassed ? 'bg-muted-foreground' : 'bg-primary'}`} />
                  เปลี่ยนเครื่อง 7 วันแรก{timeline.exchangePassed ? ' (ผ่านแล้ว)' : ''}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-[3px] border border-primary/50 bg-primary/25" />
                ซ่อมตามประกันร้าน
              </span>
            </div>
          </figcaption>
        </figure>
      )}

      <dl className="m-0 space-y-2 border-t border-border/60 pt-3 text-sm leading-snug">
        {purchase && device.purchasedAt && (
          <Row label={purchase.saleType === 'EXTERNAL_FINANCE' ? 'ซื้อผ่านไฟแนนซ์ภายนอก' : 'ซื้อเงินสด'}>
            <span className="font-medium">{formatDateMedium(device.purchasedAt)}</span>
          </Row>
        )}
        {hasShopWarranty && (
          <Row label={device.shopWarrantyDays ? `ประกันร้าน ${device.shopWarrantyDays} วัน` : 'ประกันร้าน'}>
            {device.shopWarrantyDaysLeft !== null ? (
              <>
                <span className="font-semibold">ถึง {formatDateMedium(device.shopWarrantyEndDate!)}</span>
                <span className="text-[12.5px] font-semibold text-primary">เหลือ {device.shopWarrantyDaysLeft} วัน</span>
              </>
            ) : (
              <span className="text-muted-foreground">หมดแล้ว {formatDateMedium(device.shopWarrantyEndDate!)}</span>
            )}
          </Row>
        )}
        {device.manufacturerWarrantyEndDate && (
          <Row label="ประกันศูนย์">
            {device.manufacturerWarrantyDaysLeft !== null ? (
              <>
                <span className="font-semibold">ถึง {formatDateMedium(device.manufacturerWarrantyEndDate)}</span>
                <span className="text-[12.5px] font-semibold text-foreground">เหลือ {device.manufacturerWarrantyDaysLeft} วัน</span>
              </>
            ) : (
              <span className="text-muted-foreground">หมดแล้ว {formatDateMedium(device.manufacturerWarrantyEndDate)}</span>
            )}
          </Row>
        )}
      </dl>

      {!hasShopWarranty && (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          ไม่มีประกันร้าน · ประกันศูนย์ตามเงื่อนไขผู้ผลิต
          {purchase?.saleType === 'EXTERNAL_FINANCE'
            ? ' · ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์ตามสัญญาของคุณ ไม่ได้ชำระที่หน้านี้'
            : ''}
        </p>
      )}
      {hasShopWarranty && purchase?.saleType === 'EXTERNAL_FINANCE' && (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์ตามสัญญาของคุณ ไม่ได้ชำระที่หน้านี้
        </p>
      )}

      <div className={`grid gap-2 ${purchase && hasShopWarranty ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {purchase && (
          <a
            href={liffDownloadPath('sale-receipt', purchase.saleId)}
            onClick={onLiffDownloadClick('sale-receipt', purchase.saleId)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-[14px] border border-border bg-card text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileText className="size-4" strokeWidth={1.75} aria-hidden="true" />
            ดูใบเสร็จ
          </a>
        )}
        {hasShopWarranty && (
          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            className="min-h-11 rounded-[14px] border border-border bg-card text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            ดูเงื่อนไขประกัน
          </button>
        )}
      </div>

      <p className="text-[12.5px] leading-snug text-muted-foreground">เครื่องมีปัญหา แจ้งเจ้าหน้าที่ทางแชทนี้ หรือโทรหาสาขา {LIFF_BRANCH_PHONE}</p>

      {hasShopWarranty && (
        <WarrantyTermsSheet open={termsOpen} onOpenChange={setTermsOpen} device={device} terms={terms} />
      )}
    </section>
  );
}
