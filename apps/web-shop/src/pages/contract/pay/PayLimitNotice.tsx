import { Card, CardBody } from '@/components';
import { PhoneLink } from '@/components/contract/PortalLinks';
import { AlertTriangle } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';

/** กระดาน 8 — "สร้าง QR ครบจำนวนแล้ว" · ข้อความเพดานมาจาก server ตามตัวอักษร (หน้าร้าน 5 ครั้ง/สัญญา/24 ชม.) */
export function PayLimitNotice({ message }: { message: string }) {
  const p = portalCopy.pay;
  return (
    <Card variant="plain" role="alert">
      <CardBody className="space-y-2">
        <h2 className="flex items-center gap-2 font-head text-lg font-bold text-primary">
          <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
          {p.limitTitle}
        </h2>
        <p className="text-sm text-foreground">
          {message} {p.limitTail} <PhoneLink phone={PORTAL_PHONES.finance} />
        </p>
      </CardBody>
    </Card>
  );
}
