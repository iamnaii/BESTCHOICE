import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components';
import { portalCopy } from '@/lib/portal-copy';

/** ข้อความเงื่อนไขประกันร้าน (ค่าเดียวกับใบเสร็จขายสด — `warrantyTerms` จาก API) · ปุ่มปิด 44px (ไม่ใช้ X เล็ก) */
export function WarrantyTermsDialog({
  open,
  onOpenChange,
  terms,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  terms: string[];
}) {
  const c = portalCopy.devices;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{c.terms}</DialogTitle>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-snug text-foreground">
          {terms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" size="lg" variant="outline" onClick={() => onOpenChange(false)}>
            {c.termsClose}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
