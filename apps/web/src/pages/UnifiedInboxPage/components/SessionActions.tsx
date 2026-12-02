import { useState, useRef, useEffect } from 'react';
import { staffDisplayName } from '@installment/shared';
import { UserPlus, CheckCircle, Bot, X, FileSignature, ArrowRightLeft, ChevronRight, Loader2, Hand } from '@/lib/icons';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api from '@/lib/api';
import { buildContractCreateUrl } from './contract-create-url';

interface SessionActionsProps {
  session: any;
  onAssign: (staffId: string) => void;
  onTransfer: (staffId: string) => void;
  onResolve: () => void;
  onReturnToAI: () => void;
  onClose: () => void;
  currentUserId: string;
}

export default function SessionActions({
  session,
  onAssign,
  onTransfer,
  onResolve,
  onReturnToAI,
  onClose,
  currentUserId,
}: SessionActionsProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showStaffList, setShowStaffList] = useState(false);
  const [isTakingOver, setIsTakingOver] = useState(false);
  const transferRef = useRef<HTMLDivElement>(null);
  const [showProductList, setShowProductList] = useState(false);
  const contractRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showStaffList) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowStaffList(false);
    };
    const onClick = (e: MouseEvent) => {
      if (transferRef.current && !transferRef.current.contains(e.target as Node))
        setShowStaffList(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [showStaffList]);

  useEffect(() => {
    if (!showProductList) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowProductList(false);
    };
    const onClick = (e: MouseEvent) => {
      if (contractRef.current && !contractRef.current.contains(e.target as Node))
        setShowProductList(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [showProductList]);

  // Fetch online staff only when transfer dropdown is opened
  const staffQuery = useQuery({
    queryKey: ['staff-online'],
    queryFn: () => api.get('/staff-chat/staff/online').then((r: any) => r.data),
    enabled: showStaffList,
    staleTime: 30_000,
  });

  // เครื่องที่ลูกค้าเอ่ยถึงในแชท — เป็นแค่ "ตัวช่วยเลือก" ฝั่ง inbox
  // เลือก 1 เครื่อง = กลายเป็น productId ใน URL ของ wizard
  const prefillQuery = useQuery({
    queryKey: ['chat-contract-prefill', session?.id],
    queryFn: () =>
      api.get(`/staff-chat/rooms/${session.id}/contract-prefill`).then((r: any) => r.data),
    enabled: showProductList && !!session?.id,
    staleTime: 60_000,
  });
  const suggestedProducts: { id: string; name: string; brand: string }[] =
    prefillQuery.data?.suggestedProducts ?? [];

  const assignedToMe = session?.assignedStaffId === currentUserId;
  const assignedStaffName =
    staffDisplayName(session?.assignedStaff) || session?.assignedStaff?.email || null;

  // Take-over is the symmetric inverse of "Return to AI Bot": shows only when
  // AI is actively replying (not paused, not in handoff). Once clicked, the
  // room is aiPaused → button disappears and the existing "Return to AI Bot"
  // button takes its place (it renders when session.handoffMode, but the
  // post-takeOver state has aiPaused=true, so neither button is shown until
  // the bot escalates).
  const canTakeOver = !session?.aiPaused && !session?.handoffMode;

  return (
    <div className="inbox-session-actions border-b border-border bg-muted px-4 py-2">
      <div className="flex items-center gap-2 flex-wrap">
        {/* Assign to me */}
        {!assignedToMe && (
          <button data-ui-control="button"
            onClick={() => {
              onAssign(currentUserId);
              onClose();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            รับเรื่องนี้
          </button>
        )}

        {/* Current assignment badge */}
        {assignedStaffName && (
          <span className="text-xs text-muted-foreground px-2 py-1.5 bg-card border border-border rounded-lg">
            มอบหมายให้: <span className="font-medium text-foreground">{assignedStaffName}</span>
          </span>
        )}

        {/* Transfer to other staff */}
        <div className="relative" ref={transferRef}>
          <button data-ui-control="button"
            onClick={() => setShowStaffList((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={showStaffList}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs leading-snug bg-warning/10 text-warning-strong rounded-lg hover:bg-warning/20 transition-colors"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            โอนให้พนักงาน
            <ChevronRight className={`w-3 h-3 transition-transform ${showStaffList ? 'rotate-90' : ''}`} />
          </button>

          {showStaffList && (
            <div role="menu" className="absolute left-0 top-full mt-1 w-48 bg-card border border-border rounded-lg shadow-lg z-20 py-1">
              {staffQuery.isLoading && (
                <div className="flex items-center justify-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  กำลังโหลด...
                </div>
              )}
              {staffQuery.isError && (
                <div className="px-3 py-2 text-xs text-destructive">โหลดรายชื่อไม่ได้</div>
              )}
              {staffQuery.data &&
                (staffQuery.data as any[] | undefined)?.filter((s: any) => s.id !== currentUserId)
                  .length === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground">ไม่มีพนักงานให้โอน</div>
                )}
              {(staffQuery.data as any[] | undefined)
                ?.filter((s: any) => s.id !== currentUserId)
                .map((staff: any) => (
                  <button
                    key={staff.id}
                    role="menuitem"
                    onClick={() => {
                      onTransfer(staff.id);
                      setShowStaffList(false);
                      onClose();
                    }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors"
                  >
                    <span
                      className="truncate flex-1 leading-snug"
                      title={staffDisplayName(staff) || staff.email}
                    >
                      {staffDisplayName(staff) || staff.email}
                    </span>
                    {typeof staff.activeCount === 'number' && staff.activeCount > 0 && (
                      <span className="shrink-0 text-[10px] text-muted-foreground leading-snug">
                        {staff.activeCount} ห้อง
                      </span>
                    )}
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* Resolve */}
        <button data-ui-control="button"
          onClick={onResolve}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-success/10 text-success rounded-lg hover:bg-success/20 transition-colors"
        >
          <CheckCircle className="w-3.5 h-3.5" />
          ปิดการสนทนา
        </button>

        {/* Create contract — เลือกเครื่องก่อน แล้ว prefill ทั้ง customerId + productId */}
        {session.customerId && (
          <div className="relative" ref={contractRef}>
            <button data-ui-control="button"
              onClick={() => setShowProductList((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={showProductList}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
            >
              <FileSignature className="w-3.5 h-3.5" />
              สร้างสัญญา
              <ChevronRight className={`w-3 h-3 transition-transform ${showProductList ? 'rotate-90' : ''}`} />
            </button>

            {showProductList && (
              <div role="menu" className="absolute left-0 top-full mt-1 w-60 bg-card border border-border rounded-lg shadow-lg z-20 py-1">
                {prefillQuery.isLoading && (
                  <div className="flex items-center justify-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    กำลังโหลด...
                  </div>
                )}
                {prefillQuery.isError && (
                  <div className="px-3 py-2 text-xs text-destructive leading-snug">
                    โหลดรายการเครื่องไม่สำเร็จ
                  </div>
                )}
                {!prefillQuery.isLoading && !prefillQuery.isError && suggestedProducts.length === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground leading-snug">
                    ไม่พบเครื่องที่พูดถึงในแชท — เลือกเครื่องในขั้นตอนถัดไป
                  </div>
                )}
                {suggestedProducts.map((p) => (
                  <button
                    key={p.id}
                    role="menuitem"
                    onClick={() => {
                      navigate(buildContractCreateUrl(session.customerId, p.id));
                      setShowProductList(false);
                      onClose();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-left hover:bg-muted transition-colors"
                  >
                    <span className="truncate flex-1 leading-snug">{p.name}</span>
                  </button>
                ))}
                <button
                  role="menuitem"
                  onClick={() => {
                    navigate(buildContractCreateUrl(session.customerId));
                    setShowProductList(false);
                    onClose();
                  }}
                  className="mt-1 w-full border-t border-border px-3 py-2 text-left text-xs text-muted-foreground hover:bg-muted transition-colors leading-snug"
                >
                  ไม่ระบุเครื่อง — ไปเลือกในหน้าสร้างสัญญา
                </button>
              </div>
            )}
          </div>
        )}

        {/* Take over from AI (symmetric inverse of "ส่งกลับ Bot") */}
        {canTakeOver && (
          <button data-ui-control="button"
            onClick={async () => {
              if (!session?.id || isTakingOver) return;
              setIsTakingOver(true);
              try {
                await api.post(`/chat-ai/take-over/${session.id}`);
                queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
                queryClient.invalidateQueries({ queryKey: ['chat-room', session.id] });
                toast.success('รับช่วงต่อแล้ว — AI หยุดตอบห้องนี้');
              } catch (err) {
                toast.error(
                  err instanceof Error ? err.message : 'รับช่วงต่อไม่สำเร็จ',
                );
              } finally {
                setIsTakingOver(false);
              }
            }}
            disabled={isTakingOver}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-warning/10 text-warning-strong rounded-lg hover:bg-warning/20 transition-colors disabled:opacity-50"
            title="หยุด AI แล้วตอบเอง"
          >
            <Hand className="w-3.5 h-3.5" />
            รับช่วงต่อ
          </button>
        )}

        {/* Return to AI bot */}
        {session.handoffMode && (
          <button data-ui-control="button"
            onClick={onReturnToAI}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-muted text-muted-foreground rounded-lg hover:bg-accent transition-colors"
          >
            <Bot className="w-3.5 h-3.5" />
            ส่งกลับบอต
          </button>
        )}

        <div className="ml-auto">
          <button
            onClick={onClose}
            className="p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
