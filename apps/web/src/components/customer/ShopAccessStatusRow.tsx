import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Smartphone } from '@/lib/icons';
import api, { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { THAI_MONTHS_SHORT } from '@/lib/date';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

/**
 * CRM ก้อน 3 (mockup กระดาน 15) — แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้าสองที่ ต่อจากแถว LINE น้องเบส:
 * จำนวนเครื่องที่ยืนยันเบอร์ด้วยรหัส SMS ในหน้า "สัญญาของฉัน" ของเว็บร้าน (`shopAccount` จาก `GET /customers/:id`)
 * + ปุ่มยกเลิกทุกเครื่อง (OWNER/BRANCH_MANAGER ไม่จำกัดสาขา — ชุดเดียวกับปุ่มยกเลิกผูก LINE) · ไม่แสดงรุ่นเครื่อง/IP
 * · แก้เบอร์ลูกค้า = ทุกเครื่องที่ยืนยันด้วยเบอร์เดิมหลุดเอง (API) ไม่ต้องกดปุ่มนี้ · LINE น้องเบสไม่กระทบ
 */
export const SHOP_ACCESS_LABEL = 'เข้าระบบหน้าร้าน';

/** `shopAccount` ของ `GET /customers/:id` — นับแถวที่ยังใช้ได้ (ไม่ถูกยกเลิก · ไม่หมดอายุ) */
export interface ShopAccountStatus {
  activeSessions: number;
  lastSeenAt: string | null;
}

interface RevokeResult {
  id: string;
  revokedCount: number;
}

const LAST_SEEN_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "30 พ.ย. 2569 14:20" เวลาไทย (กระดาน 15 — `formatThaiDateTime` ให้รูปตัวเลข 30/11/2569) */
export function formatShopLastSeen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  const part: Record<string, string> = {};
  for (const p of LAST_SEEN_PARTS.formatToParts(date)) part[p.type] = p.value;
  const month = THAI_MONTHS_SHORT[Number(part.month) - 1];
  return `${Number(part.day)} ${month} ${Number(part.year) + 543} ${part.hour}:${part.minute}`;
}

/** ยกเลิกทุกเครื่องทันที (ไม่ต้องบันทึกฟอร์ม) — `POST /customers/:id/shop-account-sessions/revoke` */
export function useRevokeShopAccess(customerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<RevokeResult>(
        `/customers/${customerId}/shop-account-sessions/revoke`,
      );
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        data.revokedCount > 0
          ? `ยกเลิกแล้ว ${data.revokedCount} เครื่อง`
          : 'ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่',
      );
      queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });
}

interface ShopAccessStatusRowProps {
  customerId: string;
  /** ไม่มีฟิลด์ (API ก่อน ข-1 / โหลดข้อมูลฉบับเต็มไม่ได้) = ไม่แสดงแถว — ไม่เดา */
  shopAccount: ShopAccountStatus | null | undefined;
  /** OWNER/BRANCH_MANAGER — ชุดเดียวกับปุ่มยกเลิกผูก LINE · ไม่มีสิทธิ์ = เห็นจำนวนอย่างเดียว */
  canRevoke: boolean;
  /** ให้ป้ายกำกับเข้ากับป้ายของช่องอื่นในฟอร์มนั้น */
  labelClassName?: string;
}

export function ShopAccessStatusRow({
  customerId,
  shopAccount,
  canRevoke,
  labelClassName,
}: ShopAccessStatusRowProps) {
  const labelId = useId();
  const [revokedHere, setRevokedHere] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const revoke = useRevokeShopAccess(customerId);

  if (!shopAccount) return null;
  const count = revokedHere ? 0 : shopAccount.activeSessions;

  const confirmRevoke = () => {
    revoke.mutate(undefined, {
      onSuccess: () => {
        setRevokedHere(true);
        setConfirmOpen(false);
      },
    });
  };

  return (
    <div className="col-span-full flex flex-col gap-1.5">
      {/* ไม่มีป้าย "ใหม่" ข้างชื่อแถว (คำตัดสินเจ้าของ 30 พ.ย. — mockup กระดาน 15 มี) */}
      <span id={labelId} className={cn('text-xs font-medium text-foreground', labelClassName)}>
        {SHOP_ACCESS_LABEL}
      </span>
      {count > 0 ? (
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-border py-3 pl-3.5 pr-3"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold leading-snug text-foreground">
              <Smartphone className="size-4 shrink-0" aria-hidden="true" />
              {`ใช้อยู่ ${count} เครื่อง`}
            </span>
            <span className="text-xs leading-snug text-muted-foreground">
              {shopAccount.lastSeenAt
                ? `ใช้ล่าสุด ${formatShopLastSeen(shopAccount.lastSeenAt)} · ยืนยันด้วยเบอร์ในระบบ`
                : 'ยืนยันด้วยเบอร์ในระบบ'}
            </span>
          </div>
          {canRevoke && (
            <Button
              type="button"
              variant="outline"
              size="md"
              aria-haspopup="dialog"
              className="shrink-0 border-destructive/40 text-destructive hover:text-destructive"
              onClick={() => setConfirmOpen(true)}
            >
              ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง
            </Button>
          )}
        </div>
      ) : (
        <div
          role="group"
          aria-labelledby={labelId}
          className="rounded-lg border border-border bg-muted px-3.5 py-3 text-sm leading-snug text-muted-foreground"
        >
          ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่
        </div>
      )}

      {/* closeOnConfirm=false — ปิดเองหลังสำเร็จ · ผิดพลาด = ค้างไว้ให้ลองใหม่ (แบบ FinanceLineStatusRow) */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!revoke.isPending) setConfirmOpen(open);
        }}
        title="ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง?"
        description="ลูกค้าต้องยืนยันเบอร์ด้วยรหัส SMS ใหม่ก่อนดูสัญญาในหน้าร้าน · LINE น้องเบสไม่กระทบ"
        confirmLabel="ยกเลิกทุกเครื่อง"
        cancelLabel="ไม่ใช่ตอนนี้"
        variant="destructive"
        loading={revoke.isPending}
        closeOnConfirm={false}
        onConfirm={confirmRevoke}
      />
    </div>
  );
}
