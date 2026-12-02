import { toast } from 'sonner';
import { Copy } from '@/lib/icons';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';

/** Small copy icon next to an IMEI or phone number. Keeps a 44px hit area without growing the line. */
export default function CopyButton({ value, label }: { value: string; label: string }) {
  const { copy } = useCopyToClipboard();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        if (await copy(value)) toast.success('คัดลอกแล้ว');
        else toast.error('คัดลอกไม่สำเร็จ');
      }}
      className="-my-3 inline-flex size-11 shrink-0 items-center justify-center rounded-md align-middle text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Copy aria-hidden className="size-3.5" />
    </button>
  );
}
