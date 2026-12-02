import { useState } from 'react';
import { staffDisplayName } from '@installment/shared';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import { usersApi, userKeys } from '@/lib/api/users';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import PageHeader from '@/components/ui/PageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Plus, Mail, Link2, Users, UserCheck, Shield } from '@/lib/icons';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { User, InviteToken } from './types';
import { UserTable, InviteTable } from './components/UserTable';
import InviteModal from './components/InviteModal';
import ResetPasswordDialog from './components/ResetPasswordDialog';

export default function UsersPage() {
  useDocumentTitle('ผู้ใช้งาน');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const { copy } = useCopyToClipboard();
  const isOwner = currentUser?.role === 'OWNER';

  const [activeTab, setActiveTab] = useState<'users' | 'invites'>('users');
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    message: string;
    action: () => void;
  }>({ open: false, message: '', action: () => {} });

  // ผู้ใช้ที่กำลังถูกรีเซ็ตรหัสผ่าน (null = dialog ปิด)
  const [resetTarget, setResetTarget] = useState<User | null>(null);

  // Invite state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'SALES', branchId: '' });
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);

  const {
    data: users = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<User[]>({
    queryKey: ['users'],
    queryFn: async () => {
      const { data } = await api.get('/users');
      return Array.isArray(data) ? data : data.data ?? [];
    },
  });

  const { data: branches = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/branches')).data,
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/users/${id}`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('อัพเดทสถานะสำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // รีเซ็ตรหัสผ่านให้ผู้ใช้ที่ "มีบัญชีแล้ว" — ใช้ปลายทางเดียวกับหน้ารายละเอียดผู้ใช้
  // (PUT /users/:id/profile) ซึ่งส่งเฉพาะ field ที่แนบไปเท่านั้น จึงไม่แตะข้อมูลอื่น
  // ฝั่ง API จะเพิกถอน refresh token ทุกอันให้ด้วยเมื่อรหัสผ่านเปลี่ยน
  const resetPasswordMutation = useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) =>
      usersApi.saveProfile(id, { password }),
    onSuccess: (saved, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: userKeys.detail(variables.id) });
      // ใช้ชื่อจาก response ไม่ใช่ `resetTarget` — ถ้าผู้ใช้ปิด dialog (Esc / คลิกนอกกล่อง)
      // ระหว่างที่ยังบันทึกไม่เสร็จ resetTarget จะเป็น null แล้ว toast จะขึ้นชื่อว่าง
      toast.success(`ตั้งรหัสผ่านใหม่ให้ "${staffDisplayName(saved)}" แล้ว — แจ้งรหัสใหม่ให้เขาด้วย`);
      setResetTarget(null);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const { data: invitesData, isLoading: invitesLoading } = useQuery<{
    data: InviteToken[];
    total: number;
  }>({
    queryKey: ['invites'],
    queryFn: async () => (await api.get('/invite?limit=100')).data,
    enabled: isOwner,
  });

  const createInviteMutation = useMutation({
    mutationFn: async (data: { email: string; role: string; branchId?: string }) => {
      const payload: Record<string, string> = { email: data.email, role: data.role };
      if (data.branchId) payload.branchId = data.branchId;
      return api.post('/invite', payload);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      const inviteUrl = res.data.inviteUrl;
      setLastInviteUrl(inviteUrl);
      toast.success('สร้างคำเชิญสำเร็จ อีเมลถูกส่งแล้ว');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/invite/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      toast.success('ยกเลิกคำเชิญสำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const resendInviteMutation = useMutation({
    mutationFn: async (id: string) => api.post(`/invite/${id}/resend`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      toast.success('ส่งคำเชิญซ้ำสำเร็จ อีเมลถูกส่งแล้ว');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLastInviteUrl(null);
    createInviteMutation.mutate({
      email: inviteForm.email,
      role: inviteForm.role,
      branchId: inviteForm.branchId || undefined,
    });
  };

  const copyToClipboard = (text: string) => {
    copy(text);
    toast.success('คัดลอกลิงก์แล้ว');
  };

  const openCreate = () => navigate('/users/new');

  const openEdit = (u: User) => navigate(`/users/${u.id}`);

  const handleToggleActive = (id: string, isActive: boolean, name: string) => {
    setConfirmDialog({
      open: true,
      message: `ต้องการ${isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}ผู้ใช้ "${name}" หรือไม่?`,
      action: () => toggleActiveMutation.mutate({ id, isActive: !isActive }),
    });
  };

  const handleBulkDeactivate = (selected: User[]) => {
    const active = selected.filter((u) => u.isActive);
    if (active.length === 0) {
      toast.error('ไม่มีผู้ใช้ที่ใช้งานอยู่ในรายการที่เลือก');
      return;
    }
    setConfirmDialog({
      open: true,
      message: `ต้องการปิดใช้งานผู้ใช้ ${active.length} คนที่เลือกหรือไม่?`,
      action: () => {
        active.forEach((u) => toggleActiveMutation.mutate({ id: u.id, isActive: false }));
      },
    });
  };

  const handleResendInvite = (id: string, email: string) => {
    setConfirmDialog({
      open: true,
      message: `ต้องการส่งคำเชิญซ้ำไปยัง "${email}" หรือไม่?`,
      action: () => resendInviteMutation.mutate(id),
    });
  };

  const handleRevokeInvite = (id: string, email: string) => {
    setConfirmDialog({
      open: true,
      message: `ต้องการยกเลิกคำเชิญ "${email}" หรือไม่?`,
      action: () => revokeInviteMutation.mutate(id),
    });
  };

  return (
    <div>
      <PageHeader
        title="จัดการผู้ใช้"
        subtitle={`ทั้งหมด ${users.length} คน`}
        action={
          <div className="flex flex-wrap gap-2">
            {isOwner && (
              <button data-ui-control="button"
                onClick={() => {
                  setInviteForm({ email: '', role: 'SALES', branchId: '' });
                  setLastInviteUrl(null);
                  setIsInviteModalOpen(true);
                }}
                className="min-h-11 px-4 py-2 border border-primary text-primary rounded-lg text-sm font-medium hover:bg-primary/5 transition-colors flex items-center gap-1.5"
              >
                <Mail className="size-4" />
                เชิญผู้ใช้ใหม่
              </button>
            )}
            <button data-ui-control="button"
              onClick={openCreate}
              className="min-h-11 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              <Plus className="inline size-4 align-text-bottom" aria-hidden="true" />{' '}เพิ่มผู้ใช้
            </button>
          </div>
        }
      />

      {/* Tabs (only for OWNER) */}
      {isOwner && (
        <div className="flex gap-1 mb-4 border-b border-border/60">
          <button data-ui-control="button"
            onClick={() => setActiveTab('users')}
            aria-pressed={activeTab === 'users'}
            className={`min-h-11 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'users'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            ผู้ใช้ ({users.length})
          </button>
          <button data-ui-control="button"
            onClick={() => setActiveTab('invites')}
            aria-pressed={activeTab === 'invites'}
            className={`min-h-11 px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'invites'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Link2 className="size-3.5" />
            คำเชิญ ({invitesData?.total || 0})
          </button>
        </div>
      )}

      {/* User Stats Summary */}
      {activeTab === 'users' && users.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
          <Card className="rounded-xl border border-border/50 shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className="w-1 shrink-0 bg-primary" />
              <CardContent className="p-5 flex-1">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <Users className="size-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold tabular-nums text-foreground">
                      {users.length}
                    </div>
                    <div className="text-xs text-muted-foreground">ผู้ใช้ทั้งหมด</div>
                  </div>
                </div>
              </CardContent>
            </div>
          </Card>
          <Card className="rounded-xl border border-border/50 shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className="w-1 shrink-0 bg-success" />
              <CardContent className="p-5 flex-1">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-success/10">
                    <UserCheck className="size-5 text-success" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold tabular-nums text-foreground">
                      {users.filter((u) => u.isActive).length}
                    </div>
                    <div className="text-xs text-muted-foreground">ใช้งานอยู่</div>
                  </div>
                </div>
              </CardContent>
            </div>
          </Card>
          {(() => {
            const ownerCount = users.filter((u) => u.role === 'OWNER' && u.isActive).length;
            const tooMany = ownerCount > 2;
            return (
              <Card className="rounded-xl border border-border/50 shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
                <div className="flex h-full">
                  <div className={`w-1 shrink-0 ${tooMany ? 'bg-destructive' : 'bg-warning'}`} />
                  <CardContent className="p-5 flex-1">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${tooMany ? 'bg-destructive/10' : 'bg-warning/10'}`}>
                        <Shield className={`size-5 ${tooMany ? 'text-destructive' : 'text-warning-strong'}`} />
                      </div>
                      <div>
                        <div className="text-2xl font-bold tabular-nums text-foreground">
                          {ownerCount}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {tooMany ? 'เจ้าของร้าน (ควรมีไม่เกิน 2 คน)' : 'เจ้าของร้าน'}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </div>
              </Card>
            );
          })()}
          <Card className="rounded-xl border border-border/50 shadow-sm overflow-hidden">
            <div className="flex h-full">
              <div className="w-1 shrink-0 bg-info" />
              <CardContent className="p-5 flex-1">
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {users.filter((u) => u.employeeProfile).length}
                </div>
                <div className="text-xs text-muted-foreground">พนักงาน (มีโปรไฟล์ HR)</div>
              </CardContent>
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'users' ? (
        <UserTable
          users={users}
          branches={branches}
          isLoading={isLoading}
          isError={isError}
          error={error}
          onRetry={refetch}
          onEdit={openEdit}
          onResetPassword={setResetTarget}
          onToggleActive={handleToggleActive}
          onBulkDeactivate={handleBulkDeactivate}
        />
      ) : (
        <InviteTable
          invites={invitesData?.data || []}
          isLoading={invitesLoading}
          onResend={handleResendInvite}
          onRevoke={handleRevokeInvite}
          isResendPending={resendInviteMutation.isPending}
        />
      )}

      {/* Invite Modal */}
      {isInviteModalOpen && (
        <InviteModal
          inviteForm={inviteForm}
          setInviteForm={setInviteForm}
          lastInviteUrl={lastInviteUrl}
          isPending={createInviteMutation.isPending}
          branches={branches}
          onClose={() => setIsInviteModalOpen(false)}
          onSubmit={handleInviteSubmit}
          onCopyUrl={copyToClipboard}
        />
      )}

      <ResetPasswordDialog
        user={resetTarget}
        isSelf={!!resetTarget && resetTarget.id === currentUser?.id}
        isPending={resetPasswordMutation.isPending}
        onClose={() => setResetTarget(null)}
        onSubmit={(password) =>
          resetTarget && resetPasswordMutation.mutate({ id: resetTarget.id, password })
        }
      />

      <ConfirmDialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog((prev) => ({ ...prev, open }))}
        description={confirmDialog.message}
        onConfirm={confirmDialog.action}
      />
    </div>
  );
}
