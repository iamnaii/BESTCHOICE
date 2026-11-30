import { AlertTriangle, ArrowRightLeft, Clock, Camera, ShieldAlert, ChevronRight } from '@/lib/icons';
import { useNavigate } from 'react-router';
import type { StockDashboard } from '../types';
import { formatDateShort } from '@/utils/formatters';

export interface StockActionZoneProps {
  dashboard: StockDashboard | undefined;
  receivingBranches?: {id:string;name:string}[];
  onReceive?: (branch:string)=>void;
  compact?: boolean;
  warrantyReady?: boolean;
  warrantyExpiring: { id: string; name: string; brand: string; model: string; warrantyExpireDate: string }[];
  onNavigateToList: (filters: { status?: string; aging?: 'over90' }) => void;
  onNavigateToTransfers?: () => void;
}

interface ActionCard {
  key: string;
  count: number;
  label: string;
  hint: string;
  icon: React.ReactNode;
  tone: 'warning' | 'destructive' | 'primary' | 'info';
  onClick: () => void;
}

const TONE_STYLES = {
  warning: {
    border: 'border-warning/40 hover:border-warning',
    bg: 'bg-warning/5 hover:bg-warning/10',
    accent: 'bg-warning/15 text-warning-strong',
    text: 'text-warning-strong',
    badge: 'bg-warning text-warning-foreground',
  },
  destructive: {
    border: 'border-destructive/40 hover:border-destructive',
    bg: 'bg-destructive/5 hover:bg-destructive/10',
    accent: 'bg-destructive/15 text-destructive',
    text: 'text-destructive',
    badge: 'bg-destructive text-destructive-foreground',
  },
  primary: {
    border: 'border-primary/40 hover:border-primary',
    bg: 'bg-primary/5 hover:bg-primary/10',
    accent: 'bg-primary/15 text-primary',
    text: 'text-primary',
    badge: 'bg-primary text-primary-foreground',
  },
  info: {
    border: 'border-info/40 hover:border-info',
    bg: 'bg-info/5 hover:bg-info/10',
    accent: 'bg-info/15 text-info',
    text: 'text-info',
    badge: 'bg-info text-info-foreground',
  },
} as const;

export function StockActionZone({ dashboard, receivingBranches=[], onReceive, compact = false, warrantyReady = true, warrantyExpiring, onNavigateToList, onNavigateToTransfers }: StockActionZoneProps) {
  const navigate = useNavigate();

  if (!dashboard) return null;

  const a = dashboard.actionRequired;
  const arrivals=compact && onReceive ? (a.receivingByBranch??[]) : [];
  const total = arrivals.reduce((sum,row)=>sum+row.count,0) + (a.qcPending || 0) + a.inspection + (a.photoPending || 0) + a.pendingTransfers + a.repossessed + a.agingOver90;

  if (total === 0 && !warrantyReady) return <p className="text-sm text-muted-foreground mb-6">ยังตรวจสอบงานด้านประกันไม่ได้</p>;
  if (total === 0 && warrantyExpiring.length === 0) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-4 mb-6 flex items-center gap-3">
        <div className="size-9 rounded-lg bg-success/15 text-success flex items-center justify-center">
          <ShieldAlert className="size-4" strokeWidth={1.5} />
        </div>
        <div>
          <div className="text-sm font-semibold text-foreground">ไม่มีรายการต้องทำ</div>
          <div className="text-xs text-muted-foreground">ไม่พบงานค้างในหมวดและสาขาที่เลือก</div>
        </div>
      </div>
    );
  }

  const cards: ActionCard[] = [];

  if (a.agingOver90 > 0) {
    cards.push({
      key: 'aging',
      count: a.agingOver90,
      label: 'ค้างสต๊อกเกิน 90 วัน',
      hint: 'ทุนจม — ต้องเร่งระบาย',
      icon: <Clock className="size-5" strokeWidth={1.5} />,
      tone: 'warning',
      onClick: () => onNavigateToList({ status: 'IN_STOCK', aging: 'over90' }),
    });
  }

  if (a.qcPending > 0) cards.push({ key: 'qc', count: a.qcPending, label: 'รอตรวจรับ / ตรวจสอบราคา', hint: 'แยกจากยอดพร้อมขาย', icon: <ShieldAlert className="size-5" />, tone: 'info', onClick: () => onNavigateToList({ status: 'QC_PENDING' }) });

  if (a.repossessed > 0) {
    cards.push({
      key: 'repo',
      count: a.repossessed,
      label: 'ยึดคืน รอปรับสภาพ',
      hint: 'ส่งซ่อม → QC → กลับเข้าคลัง',
      icon: <ShieldAlert className="size-5" strokeWidth={1.5} />,
      tone: 'destructive',
      onClick: () => onNavigateToList({ status: 'REPOSSESSED' }),
    });
  }

  if (a.pendingTransfers > 0) {
    cards.push({
      key: 'transfer',
      count: a.pendingTransfers,
      label: 'รอจัดส่งไปสาขาที่เลือก',
      hint: 'เปิดรายการโอนที่ยังรอจัดส่ง',
      icon: <ArrowRightLeft className="size-5" strokeWidth={1.5} />,
      tone: 'primary',
      onClick: onNavigateToTransfers ?? (() => navigate('/stock/transfers')),
    });
  }

  for (const entry of arrivals) {
    const branch=receivingBranches.find(b=>b.id===entry.branchId);
    cards.push({key:'receive-'+entry.branchId,count:entry.count,label:'รอตรวจรับของโอน'+(branch?' · '+branch.name:''),hint:'เปิดคิวรับเข้าของสาขา',icon:<ArrowRightLeft/>,tone:'primary',onClick:()=>onReceive?.(entry.branchId)});
  }
  if (a.inspection > 0) {
    cards.push({
      key: 'inspect',
      count: a.inspection,
      label: 'รอตรวจสอบ (QC)',
      hint: 'ตรวจสภาพก่อนเข้าคลัง',
      icon: <ShieldAlert className="size-5" strokeWidth={1.5} />,
      tone: 'warning',
      onClick: () => onNavigateToList({ status: 'INSPECTION' }),
    });
  }

  if ((a.photoPending || 0) > 0) {
    cards.push({
      key: 'photo',
      count: a.photoPending,
      label: 'รอถ่ายรูป',
      hint: 'ถ่าย 6 มุม → พร้อมขาย',
      icon: <Camera className="size-5" strokeWidth={1.5} />,
      tone: 'info',
      onClick: () => onNavigateToList({ status: 'PHOTO_PENDING' }),
    });
  }

  if (compact) return <section className="h-full rounded-xl border bg-card p-4">
    <h2 className="font-semibold">งานที่ต้องทำ</h2>
    <ul className="mt-2 divide-y">{cards.map(card=><li key={card.key}><button className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm hover:text-primary" onClick={card.onClick}><span>{card.label}</span><b className="tabular-nums">{card.count} ›</b></button></li>)}</ul>
    {warrantyExpiring.length>0 && <details><summary className="cursor-pointer text-sm">ประกันใกล้หมด {warrantyExpiring.length} รายการ</summary><ul>{warrantyExpiring.map(item=><li key={item.id}>{item.name} · {formatDateShort(item.warrantyExpireDate)}</li>)}</ul></details>}
  </section>;
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[15px] font-semibold flex items-center gap-2">
          <AlertTriangle className="size-4 text-warning-strong" strokeWidth={1.75} />
          งานที่ต้องทำ
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            ({total + warrantyExpiring.length} งาน)
          </span>
        </h2>
      </div>

      {/* Action cards grid */}
      {cards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3 mb-3">
          {cards.map((card) => {
            const t = TONE_STYLES[card.tone];
            return (
              <button
                key={card.key}
                onClick={card.onClick}
                className={`relative text-left rounded-xl border p-3.5 transition-all group ${t.border} ${t.bg}`}
              >
                <div className="flex items-start gap-3">
                  <div className={`size-10 shrink-0 rounded-lg flex items-center justify-center ${t.accent}`}>
                    {card.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 mb-0.5">
                      <span className={`text-2xl font-bold tabular-nums leading-none ${t.text}`}>
                        {card.count}
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
                    </div>
                    <div className="text-[13px] font-semibold text-foreground leading-tight">
                      {card.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{card.hint}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Warranty list — compact strip */}
      {warrantyExpiring.length > 0 && (
        <div className="rounded-xl border border-warning/30 bg-warning/5 p-3.5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-warning-strong" strokeWidth={1.75} />
              <span className="text-[13px] font-semibold text-warning-strong">
                รับประกันใกล้หมด ({warrantyExpiring.length})
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1">
            {warrantyExpiring.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between text-[12px] gap-2">
                <span className="text-foreground/90 truncate">
                  {p.brand} {p.model}
                </span>
                <span className="font-mono tabular-nums text-warning-strong shrink-0">
                  {formatDateShort(p.warrantyExpireDate)}
                </span>
              </div>
            ))}
          </div>
          {warrantyExpiring.length > 6 && (
            <div className="text-[11px] text-warning-strong/80 mt-1.5">
              + อีก {warrantyExpiring.length - 6} รายการ
            </div>
          )}
        </div>
      )}
    </div>
  );
}
