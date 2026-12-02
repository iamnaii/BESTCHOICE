import { Combobox, type ComboOption } from '@/components/ui/combobox';
import { staffDisplayName } from '@installment/shared';
import { cn } from '@/lib/utils';
import { bangkokInput, bangkokInstant } from '@/pages/UnifiedInboxPage/components/chat-work-time';
import { getRequestCompany } from '@/lib/company-scope';
import { useId as useUiFieldId, useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api, { getErrorMessage } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  CheckSquare,
  Plus,
  Calendar,
  Flag,
  X,
  CheckCircle2,
  Paperclip,
  FileText,
  Image as ImageIcon,
  Upload,
  User as UserIcon,
  Tag,
  AlignLeft,
  Type as TypeIcon,
  MessageSquare,
  Send,
} from '@/lib/icons';
import {
  type Todo,
  type TodoComment,
  type TodoPriority,
  type AssigneeRef,
  type Attachment,
  type ChecklistItem,
  priorityConfig,
  formatBytes,
  emptyForm,
} from '../types';
import { formatDateMedium } from '@/utils/formatters';
import { formControlClass, formLabelClass } from '@/components/ui/form-styles';

interface TodoFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Todo | null;
  staffUsers: AssigneeRef[];
  /** ค่าตั้งต้นตอนสร้างใหม่ — แผงขวาของแชทใช้ผูกนัดกับห้อง (roomId) + ชื่อนัดล่วงหน้า */
  defaults?: Partial<typeof emptyForm>;
}

/** Format a date string as a relative time label (Thai) */
function formatRelative(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'เมื่อสักครู่';
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชั่วโมงที่แล้ว`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} วันที่แล้ว`;
  return formatDateMedium(new Date(dateStr));
}

export function TodoForm({ open, onOpenChange, editing, staffUsers, defaults }: TodoFormProps) {
  const uiFieldId = useUiFieldId();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<typeof emptyForm>({ ...emptyForm });
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');

  const requestId = useRef('');
  const [revision, setRevision] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<Todo | null>(null);
  const roomId = editing?.roomId || defaults?.roomId;
  const eligible = useQuery<AssigneeRef[]>({ queryKey: ['todo-eligible', roomId, getRequestCompany()], queryFn: () => api.get(`/staff-chat/rooms/${roomId}/eligible-staff`).then(r => r.data), enabled: open && !!roomId });
  // Fetch comments when editing an existing todo
  const { data: comments = [] } = useQuery<TodoComment[]>({
    queryKey: ['todo-comments', editing?.id],
    queryFn: async () => {
      const { data } = await api.get(`/todos/${editing!.id}/comments`);
      return data;
    },
    enabled: !!editing?.id && open,
  });

  const addCommentMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post(`/todos/${editing!.id}/comments`, {
        content: commentText.trim(),
      });
      return data;
    },
    onSuccess: () => {
      setCommentText('');
      queryClient.invalidateQueries({ queryKey: ['todo-comments', editing?.id] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  // Sync form when editing changes or dialog opens
  useEffect(() => {
    if (!open) return;
    requestId.current = crypto.randomUUID(); setRevision(editing?.revision ?? 0); setConflict(false); setLatest(null);
    if (editing) {
      setForm({
        title: editing.title,
        description: editing.description || '',
        priority: editing.priority,
        status: editing.status,
        dueDate: editing.roomId ? bangkokInput(editing.dueDate) : editing.dueDate?.slice(0, 10) ?? '',
        assigneeId: editing.assigneeId || '',
        tags: editing.tags || [],
        checklist: Array.isArray(editing.checklist) ? editing.checklist : [],
        attachments: Array.isArray(editing.attachments) ? editing.attachments : [],
        tagsInput: '',
        roomId: editing.roomId ?? undefined,
      });
    } else {
      setForm({ ...emptyForm, ...(defaults ?? {}) });
    }
    // defaults เป็น object ใหม่ทุก render ของผู้เรียก — ผูกกับ open/editing พอ ไม่งั้นฟอร์มถูกล้างขณะพิมพ์
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Drop blank-text items so saving with only "+" clicks doesn't leave
      // empty rows in DB — and trim whitespace to keep data clean.
      const checklist = (form.checklist || [])
        .map((c) => ({ ...c, text: (c.text || '').trim() }))
        .filter((c) => c.text.length > 0);
      const payload = {
        ...(editing ? { expectedRevision: revision } : { clientRequestId: requestId.current }),
        title: form.title?.trim(),
        description: form.description || undefined,
        priority: form.priority,
        status: form.status,
        dueDate: form.dueDate ? (roomId ? bangkokInstant(form.dueDate) : form.dueDate) : undefined,
        assigneeId: form.assigneeId || undefined,
        tags: form.tags || [],
        checklist,
        attachments: form.attachments || [],
        ...(form.roomId ? { roomId: form.roomId } : {}),
      };
      if (!payload.title) throw new Error('กรุณาระบุชื่องาน');
      if (editing) {
        const { data } = await api.patch(`/todos/${editing.id}`, payload);
        return data;
      }
      const { data } = await api.post('/todos', payload);
      return data;
    },
    onSuccess: () => {
      toast.success(editing ? 'อัปเดตรายการแล้ว' : 'สร้างรายการแล้ว');
      queryClient.invalidateQueries({ queryKey: ['todos'] });
      queryClient.invalidateQueries({ queryKey: ['chat-work'] });
      onOpenChange(false);
    },
    onError: (e) => { if ((e as { response?: { status?: number } }).response?.status === 409) setConflict(true); else toast.error(getErrorMessage(e)); },
  });

  const uploadAttachment = async (file: File) => {
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post('/todos/upload-attachment', fd);
      setForm((prev) => ({
        ...prev,
        attachments: [...(prev.attachments || []), data as Attachment],
      }));
      toast.success('อัปโหลดไฟล์สำเร็จ');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const removeAttachment = (url: string) =>
    setForm((prev) => ({
      ...prev,
      attachments: (prev.attachments || []).filter((a) => a.url !== url),
    }));

  /**
   * Fetch a single attachment as a blob and return an object URL.
   * The /todos/attachments/* endpoint requires JWT auth and our
   * token lives in memory (not cookies), so plain <img src> or
   * <a href> wouldn't work — we have to go through the api client
   * which attaches the Authorization header.
   */
  const fetchAttachmentBlob = async (att: Attachment): Promise<string | null> => {
    try {
      // att.url may be stored as "/api/todos/attachments/..." but api client
      // already has baseURL ending in /api, so strip the leading /api prefix
      const url = att.url.startsWith('/api/') ? att.url.slice(4) : att.url;
      const response = await api.get(url, { responseType: 'blob' });
      return URL.createObjectURL(response.data as Blob);
    } catch (err) {
      console.warn('Failed to fetch attachment', att.url, err);
      return null;
    }
  };

  /**
   * Open a non-image attachment in a new tab (PDFs, docs, etc).
   * For images we use the lightbox instead — see openLightbox below.
   */
  const openAttachment = async (att: Attachment) => {
    try {
      const objectUrl = await fetchAttachmentBlob(att);
      if (!objectUrl) {
        toast.error('ไม่สามารถเปิดไฟล์ได้');
        return;
      }
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
      // Free the blob after the new tab has had time to load it
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  // When the dialog opens, prefetch a blob URL for every image
  // attachment so we can show inline thumbnails. When the dialog
  // closes (or attachment list changes), revoke them to free memory.
  useEffect(() => {
    if (!open) return;
    const images = (form.attachments || []).filter((a) =>
      a.mimeType?.startsWith('image/'),
    );
    if (images.length === 0) return;

    let cancelled = false;
    const created: string[] = [];

    (async () => {
      for (const img of images) {
        // Skip if we already loaded this one (form mutation re-runs effect)
        if (thumbUrls[img.url]) continue;
        const objectUrl = await fetchAttachmentBlob(img);
        if (cancelled || !objectUrl) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          continue;
        }
        created.push(objectUrl);
        setThumbUrls((prev) => ({ ...prev, [img.url]: objectUrl }));
      }
    })();

    return () => {
      cancelled = true;
      // Revoke any blob URLs created in THIS run only — entries that
      // were already in thumbUrls before the effect started stay alive
      // for the rest of the dialog session.
      created.forEach((u) => URL.revokeObjectURL(u));
    };
    // thumbUrls is intentionally read but not in deps — adding it would
    // cause an infinite loop because we setState on it inside the effect.
  }, [open, form.attachments]); // thumbUrls intentionally excluded — adding it causes infinite loop

  // When the dialog closes, drop all thumbnails and revoke their URLs.
  useEffect(() => {
    if (open) return;
    setThumbUrls((prev) => {
      Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
      return {};
    });
  }, [open]);

  // Open the full-size lightbox for an image attachment.
  // Reuses the already-loaded thumbnail blob URL when available.
  const openLightbox = async (att: Attachment) => {
    const cached = thumbUrls[att.url];
    if (cached) {
      setLightboxUrl(cached);
      return;
    }
    const objectUrl = await fetchAttachmentBlob(att);
    if (objectUrl) setLightboxUrl(objectUrl);
  };

  // Close lightbox on Escape key
  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  const addTag = () => {
    const v = (form.tagsInput || '').trim();
    if (!v) return;
    if (form.tags?.includes(v)) return;
    setForm({ ...form, tags: [...(form.tags || []), v], tagsInput: '' });
  };
  const removeTag = (t: string) =>
    setForm({ ...form, tags: (form.tags || []).filter((x) => x !== t) });

  const addChecklist = () => {
    const next: ChecklistItem = { id: crypto.randomUUID(), text: '', done: false };
    setForm({ ...form, checklist: [...(form.checklist || []), next] });
  };
  const updateChecklist = (id: string, patch: Partial<ChecklistItem>) =>
    setForm({
      ...form,
      checklist: (form.checklist || []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  const removeChecklist = (id: string) =>
    setForm({ ...form, checklist: (form.checklist || []).filter((c) => c.id !== id) });

  const assigneeList = roomId ? (eligible.data ?? []) : staffUsers;
  const assigneeOptions: ComboOption[] = [
    { value: '', label: 'ไม่ระบุ' },
    ...assigneeList.map((u) => ({
      value: u.id,
      label: staffDisplayName(u),
      keywords: u.nickname ? [u.name] : undefined,
    })),
  ];
  // Editing a todo whose assignee is not in this list (e.g. GET /users is OWNER-only): show the
  // saved assignee's name instead of the native select's first row. The id is sent unchanged.
  const assigneeFallback: ComboOption | null =
    form.assigneeId &&
    editing?.assigneeId === form.assigneeId &&
    editing.assignee &&
    !assigneeList.some((u) => u.id === form.assigneeId)
      ? { value: form.assigneeId, label: staffDisplayName(editing.assignee) }
      : null;

  return (
    <>
      {/* Create / Edit Dialog */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-0 gap-0">
          {/* Gradient header */}
          <DialogHeader className="px-6 py-5 bg-linear-to-r from-primary/10 via-primary/5 to-transparent border-b border-border">
            <DialogTitle className="flex items-center gap-2.5 text-lg">
              <div className="size-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                <CheckSquare className="size-5" />
              </div>
              {editing ? 'แก้ไขงาน' : 'เพิ่มงานใหม่'}
            </DialogTitle>
          </DialogHeader>

          <div className="px-6 py-5 space-y-5">
            {/* Title */}
            <div>
              <label htmlFor={`${uiFieldId}-1`} className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                <TypeIcon className="size-3.5" />
                ชื่องาน <span className="text-destructive">*</span>
              </label>
              <input id={`${uiFieldId}-1`}
                type="text"
                value={form.title || ''}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-4 py-2.5 border border-input rounded-xl text-sm bg-card focus-visible:ring-2 focus-visible:ring-primary/20 focus:border-primary/50 outline-hidden transition-colors"
                placeholder="เช่น โทรตามลูกค้า A"
                autoFocus
              />
            </div>

            {/* Description */}
            <div>
              <label htmlFor={`${uiFieldId}-2`} className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                <AlignLeft className="size-3.5" />
                รายละเอียด
              </label>
              <textarea id={`${uiFieldId}-2`}
                value={form.description || ''}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                ref={(el) => {
                  if (el) {
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 480)}px`;
                  }
                }}
                rows={3}
                placeholder="อธิบายรายละเอียดงาน..."
                className="w-full px-4 py-2.5 border border-input rounded-xl text-sm bg-card focus-visible:ring-2 focus-visible:ring-primary/20 focus:border-primary/50 outline-hidden transition-colors resize-none overflow-y-auto min-h-[88px]"
              />
            </div>

            {/* Priority + Status as button groups */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                  <Flag className="size-3.5" />
                  ความสำคัญ
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['LOW', 'MEDIUM', 'HIGH'] as TodoPriority[]).map((p) => {
                    const cfg = priorityConfig[p];
                    const active = form.priority === p;
                    return (
                      <button data-ui-control="button"
                        key={p}
                        type="button"
                        onClick={() => setForm({ ...form, priority: p })}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold border-2 transition-all ${
                          active
                            ? `${cfg.badge} border-current`
                            : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
                        }`}
                      >
                        <span className={`size-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                  <CheckCircle2 className="size-3.5" />
                  สถานะ
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { v: 'TODO', label: 'รอทำ', color: 'bg-muted-foreground' },
                    { v: 'DOING', label: 'กำลังทำ', color: 'bg-warning' },
                    { v: 'REVIEW', label: 'รอแก้ไข', color: 'bg-warning' },
                    { v: 'DONE', label: 'เสร็จ', color: 'bg-success' },
                    { v: 'CANCELLED', label: 'ยกเลิก', color: 'bg-muted-foreground' },
                  ] as const).map((s) => {
                    const active = form.status === s.v;
                    return (
                      <button data-ui-control="button"
                        key={s.v}
                        type="button"
                        onClick={() => setForm({ ...form, status: s.v })}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold border-2 transition-all ${
                          active
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
                        }`}
                      >
                        <span className={`size-1.5 rounded-full ${s.color}`} />
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Date + Assignee */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${uiFieldId}-3`} className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                  <Calendar className="size-3.5" />
                  {roomId ? 'ครบกำหนด (เวลาไทย)' : 'ครบกำหนด'}
                </label>
                <input id={`${uiFieldId}-3`}
                  type={roomId ? "datetime-local" : "date"}
                  value={form.dueDate || ''}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className={formControlClass}
                />
              </div>
              <div>
                <label htmlFor={`${uiFieldId}-4`} className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                  <UserIcon className="size-3.5" />
                  ผู้รับมอบหมาย
                </label>
                <Combobox
                  id={`${uiFieldId}-4`}
                  value={form.assigneeId || ''}
                  onChange={(value) => setForm({ ...form, assigneeId: value })}
                  options={assigneeOptions}
                  selectedOption={assigneeFallback}
                  // an id outside the list with no saved name: the native select showed "ไม่ระบุ"
                  placeholder="ไม่ระบุ"
                />
              </div>
            </div>

            {/* Tags */}
            <div>
              <label htmlFor={`${uiFieldId}-5`} className={cn(formLabelClass, 'flex items-center gap-1.5')}>
                <Tag className="size-3.5" />
                แท็ก
              </label>
              <div data-field-frame className="flex min-h-11 flex-wrap items-center gap-1.5 px-3 py-1 border border-input rounded-xl bg-card focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-colors">
                {(form.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary"
                  >
                    #{tag}
                    <button
                      onClick={() => removeTag(tag)}
                      className="hover:text-destructive"
                      aria-label="ลบป้ายกำกับ"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <input id={`${uiFieldId}-5`} data-field-embedded
                  type="text"
                  value={form.tagsInput || ''}
                  onChange={(e) => setForm({ ...form, tagsInput: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder={form.tags?.length ? '' : 'พิมพ์แล้วกด Enter'}
                  className="flex-1 min-w-[120px] outline-hidden bg-transparent text-sm py-0.5"
                />
              </div>
            </div>

            {/* Checklist */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  <CheckSquare className="size-3.5" />
                  รายการตรวจสอบ
                  {(form.checklist?.length || 0) > 0 && (
                    <span className="text-2xs font-normal text-muted-foreground/70">
                      ({form.checklist?.filter((c) => c.done).length}/{form.checklist?.length})
                    </span>
                  )}
                </label>
                <button data-ui-control="button"
                  type="button"
                  onClick={addChecklist}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:bg-primary/10 px-2 py-1 rounded-md transition-colors"
                >
                  <Plus className="size-3" />
                  เพิ่มรายการ
                </button>
              </div>
              <div className="space-y-1.5">
                {(form.checklist || []).length === 0 && (
                  <p className="text-xs text-muted-foreground italic">ยังไม่มีรายการย่อย</p>
                )}
                {(form.checklist || []).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors group"
                  >
                    <button
                      type="button"
                      onClick={() => updateChecklist(c.id, { done: !c.done })}
                      className={`size-4 rounded-md border-2 flex items-center justify-center transition-all shrink-0 ${
                        c.done
                          ? 'bg-success border-success text-success-foreground'
                          : 'border-muted-foreground/30 hover:border-primary'
                      }`}
                    >
                      {c.done && <CheckCircle2 className="size-3" />}
                    </button>
                    <input
                      type="text"
                      value={c.text}
                      onChange={(e) => updateChecklist(c.id, { text: e.target.value })}
                      className={`flex-1 bg-transparent outline-hidden text-sm ${
                        c.done ? 'line-through text-muted-foreground' : ''
                      }`}
                      placeholder="รายการย่อย..."
                    />
                    <button
                      type="button"
                      onClick={() => removeChecklist(c.id)}
                      className="text-muted-foreground/50 hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Attachments */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  <Paperclip className="size-3.5" />
                  ไฟล์แนบ
                  {(form.attachments?.length || 0) > 0 && (
                    <span className="text-2xs font-normal text-muted-foreground/70">
                      ({form.attachments?.length})
                    </span>
                  )}
                </label>
              </div>

              {/* Upload zone */}
              <label
                className="flex flex-col items-center justify-center gap-2 px-4 py-6 border-2 border-dashed border-border rounded-xl cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const file = e.dataTransfer.files?.[0];
                  if (file) uploadAttachment(file);
                }}
              >
                <Upload className="size-6 text-muted-foreground" />
                <div className="text-xs text-center">
                  <span className="font-semibold text-primary">คลิกเพื่ออัปโหลด</span>{' '}
                  <span className="text-muted-foreground">หรือลากไฟล์มาวาง</span>
                </div>
                <p className="text-2xs text-muted-foreground">ไฟล์สูงสุด 10MB</p>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadAttachment(file);
                      e.target.value = '';
                    }
                  }}
                />
              </label>

              {/* Attachment list */}
              {(form.attachments || []).length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {(form.attachments || []).map((a) => {
                    const isImage = a.mimeType?.startsWith('image/');
                    const thumb = isImage ? thumbUrls[a.url] : undefined;
                    return (
                      <div
                        key={a.url}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors group"
                      >
                        {isImage ? (
                          <button
                            type="button"
                            onClick={() => openLightbox(a)}
                            disabled={!thumb}
                            aria-label={`ดูรูป ${a.name}`}
                            className="size-12 rounded-md overflow-hidden shrink-0 border border-border bg-muted flex items-center justify-center hover:ring-2 hover:ring-primary/40 transition-all disabled:cursor-wait"
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={a.name}
                                className="size-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="size-4 text-muted-foreground animate-pulse" />
                            )}
                          </button>
                        ) : (
                          <div className="size-12 rounded-md flex items-center justify-center shrink-0 bg-info/10 text-info">
                            <FileText className="size-5" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => (isImage ? openLightbox(a) : openAttachment(a))}
                            className="text-sm font-medium truncate block hover:text-primary transition-colors text-left w-full"
                          >
                            {a.name || 'ไฟล์แนบ'}
                          </button>
                          <p className="text-2xs text-muted-foreground">
                            {formatBytes(a.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAttachment(a.url)}
                          className="text-muted-foreground/50 hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Comments — only show when editing an existing todo */}
            {editing && (
              <div>
                <label htmlFor={`${uiFieldId}-6`} className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                  <MessageSquare className="size-3.5" />
                  ความคิดเห็น
                  {comments.length > 0 && (
                    <span className="text-2xs font-normal text-muted-foreground/70">
                      ({comments.length})
                    </span>
                  )}
                </label>

                {/* Comment list */}
                {comments.length > 0 ? (
                  <div className="space-y-3 mb-3 max-h-64 overflow-y-auto pr-1">
                    {comments.map((c) => (
                      <div key={c.id} className="flex gap-2.5">
                        <div className="size-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-[10px] font-bold shrink-0">
                          {(c.user?.nickname || c.user?.name || '?')[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold leading-snug text-foreground">
                              {staffDisplayName(c.user)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {formatRelative(c.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm text-foreground/80 mt-0.5 whitespace-pre-wrap break-words">
                            {c.content}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground italic mb-3">ยังไม่มีความคิดเห็น</p>
                )}

                {/* Add comment input */}
                <div className="flex gap-2">
                  <input id={`${uiFieldId}-6`}
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && commentText.trim()) {
                        e.preventDefault();
                        addCommentMutation.mutate();
                      }
                    }}
                    placeholder="เพิ่มความคิดเห็น..."
                    className="flex-1 px-3 py-2 border border-input rounded-lg text-sm bg-card focus-visible:ring-2 focus-visible:ring-primary/20 outline-hidden transition-colors"
                  />
                  <button data-ui-control="button"
                    type="button"
                    onClick={() => addCommentMutation.mutate()}
                    disabled={!commentText.trim() || addCommentMutation.isPending}
                    className="px-3 py-2 bg-foreground text-background rounded-lg text-sm font-medium hover:bg-foreground/90 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Send className="size-3.5" />
                    ส่ง
                  </button>
                </div>
              </div>
            )}
          </div>

          {conflict && <div role="alert" className="mx-6 mb-4 space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"><p>มีคนแก้ไขงานนี้แล้ว ฉบับร่างยังอยู่ กรุณาเทียบข้อมูลล่าสุดก่อนบันทึก</p><button type="button" className="min-h-10 text-primary" onClick={async () => { try { setLatest((await api.get<Todo>(`/todos/${editing!.id}`)).data); } catch (e) { toast.error(getErrorMessage(e)); } }}>โหลดข้อมูลล่าสุดเพื่อเทียบ</button>{latest && <><p>{latest.title} · {latest.dueDate ? new Date(latest.dueDate).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : 'ไม่มีกำหนดเวลา'} · {latest.status}</p><button type="button" className="min-h-10 text-primary" onClick={() => { setRevision(latest.revision ?? 0); setConflict(false); }}>ใช้ฉบับร่างนี้กับข้อมูลล่าสุด</button></>}</div>}
          <DialogFooter className="px-6 py-4 border-t border-border bg-muted/20">
            <button data-ui-control="button"
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-5 py-2.5 text-sm font-medium border border-input rounded-xl hover:bg-muted transition-colors"
            >
              ยกเลิก
            </button>
            <button data-ui-control="button"
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || conflict || (!!roomId && (eligible.isLoading || eligible.isError))}
              className="px-5 py-2.5 text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl disabled:opacity-50 shadow-sm transition-all"
            >
              {saveMutation.isPending ? 'กำลังบันทึก...' : editing ? 'บันทึกการแก้ไข' : 'สร้างงาน'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lightbox: full-size image preview. Click backdrop or press Escape
          to close. Sits at z-60 to appear above the edit Dialog (z-50). */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ภาพขยาย"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4 cursor-zoom-out animate-in fade-in"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxUrl(null);
            }}
            className="absolute top-4 right-4 size-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            aria-label="ปิด"
          >
            <X className="size-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="ภาพแนบ"
            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl cursor-default"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
