import { partsHistoryText, type PartsHistoryValue } from '@installment/shared';
import { ChevronDown } from '@/lib/icons';

export interface DeviceDisclosureInfo {
  deviceOrigin?: 'THAI' | 'IMPORTED' | null;
  shopWarrantyDays?: number | null;
  effectiveShopWarrantyDays?: number | null;
  warrantyTerms?: string | null;
  /** ประวัติอะไหล่ — ไม่ระบุ/สำเนาเก่าที่ไม่มีคีย์ = ไม่แสดงบรรทัดนี้ */
  partsHistory?: PartsHistoryValue | null;
  partsHistoryNote?: string | null;
}

export function deviceOriginLabel(origin?: string | null) {
  return origin === 'THAI' ? 'เครื่องไทย' : origin === 'IMPORTED' ? 'เครื่องนอก' : 'ยังไม่ระบุไทย/นอก';
}

function shopWarrantyLabel(product: DeviceDisclosureInfo) {
  const days =
    product.effectiveShopWarrantyDays !== undefined
      ? product.effectiveShopWarrantyDays
      : product.shopWarrantyDays;
  return days == null
    ? 'ประกันตามเงื่อนไขร้าน'
    : days === 0
      ? 'ไม่มีประกันร้าน'
      : `ประกันร้าน ${days} วัน`;
}

/** First line of the disclosure as text — "เครื่องไทย · ประกันร้าน 60 วัน" (no long warranty terms). */
export function deviceDisclosureHeadline(product: DeviceDisclosureInfo): string {
  return `${deviceOriginLabel(product.deviceOrigin)} · ${shopWarrantyLabel(product)}`;
}

export function DeviceDisclosureSummary({
  product,
  termsCollapsible = false,
}: {
  product: DeviceDisclosureInfo;
  /** พับเงื่อนไขประกันร้านไว้ใน `<details>` ที่ปิดก่อน (แผงใบขาย) · ไม่ส่ง = ย่อหน้าเปิดตามเดิม */
  termsCollapsible?: boolean;
}) {
  return (
    <div className="mt-1 space-y-1 text-xs text-muted-foreground">
      <div>
        <span className="font-medium text-foreground">
          {deviceOriginLabel(product.deviceOrigin)}
        </span>{' '}
        · {shopWarrantyLabel(product)}
      </div>
      {product.partsHistory && (
        <div className="text-foreground">
          {partsHistoryText(product.partsHistory, product.partsHistoryNote)}
        </div>
      )}
      {product.warrantyTerms &&
        (termsCollapsible ? (
          <details className="group rounded-lg border border-border bg-muted/50 px-3">
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-medium leading-snug text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span>เงื่อนไขประกันร้าน</span>
              <ChevronDown className="size-3.5 shrink-0 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="whitespace-pre-wrap break-words pb-2 leading-snug">
              {product.warrantyTerms}
            </p>
          </details>
        ) : (
          <p className="whitespace-pre-wrap break-words">{product.warrantyTerms}</p>
        ))}
    </div>
  );
}
