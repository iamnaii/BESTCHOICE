import { Info } from '@/lib/icons';
import { LIFF_BRANCH_PHONE } from '../liff-contact';
import type { LiffDeviceWarranty } from '@installment/shared';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatDateMedium } from '@/utils/formatters';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device: LiffDeviceWarranty;
  /** ข้อความเงื่อนไขชุดเดียวกับใบเสร็จขายสด (API แตกเป็นบรรทัดแล้ว) */
  terms: string[];
}

/** หน้าต่าง "เงื่อนไขประกันร้าน" (CRM ก้อน 2 · แบบหน้าจอกระดาน TermsSheet) */
export default function WarrantyTermsSheet({ open, onOpenChange, device, terms }: Props) {
  const start = device.shopWarrantyStartDate ?? device.purchasedAt;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-3xl px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="text-lg font-bold leading-snug">เงื่อนไขประกันร้าน</SheetTitle>
          <SheetDescription className="leading-snug">
            {device.title}
            {start ? ` · รับเครื่อง ${formatDateMedium(start)}` : ''}
          </SheetDescription>
        </SheetHeader>

        <ol className="space-y-3">
          {terms.map((line, i) => (
            <li key={`${i}-${line}`} className="flex items-start gap-2.5 text-[14.5px] leading-snug text-foreground">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <Info className="size-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ol>

        {(device.exchangeDaysLeft !== null || device.shopWarrantyEndDate) && (
          <div className="space-y-1.5 rounded-2xl border border-border/60 bg-muted/40 px-3.5 py-3 text-sm leading-snug">
            <div className="text-xs font-semibold text-muted-foreground">ของเครื่องนี้</div>
            {device.exchangeDaysLeft !== null && device.exchangeUntil && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">เปลี่ยนเครื่องได้ถึง</span>
                <span className="text-right font-semibold">{formatDateMedium(device.exchangeUntil)}</span>
              </div>
            )}
            {device.shopWarrantyEndDate && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">ซ่อมตามประกันร้านถึง</span>
                <span className="text-right font-semibold">{formatDateMedium(device.shopWarrantyEndDate)}</span>
              </div>
            )}
          </div>
        )}

        <p className="text-[13px] leading-snug text-muted-foreground">
          เครื่องมีปัญหา แจ้งเจ้าหน้าที่ทางแชทนี้ หรือโทรหาสาขา {LIFF_BRANCH_PHONE}
        </p>

        <SheetClose asChild>
          <Button variant="primary" size="lg" className="w-full">
            เข้าใจแล้ว
          </Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}
