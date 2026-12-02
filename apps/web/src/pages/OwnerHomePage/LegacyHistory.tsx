import { LEGACY_FOOTNOTE, LEGACY_LABEL } from './owner-home';

/** Muted line under a period's date: the figures include Tooltify history. */
export function LegacyPeriodLabel() {
  return (
    <span className="block text-xs font-normal leading-snug text-muted-foreground">
      {LEGACY_LABEL}
    </span>
  );
}

export function LegacyFootnote({ className = '' }: { className?: string }) {
  return (
    <p className={'text-xs leading-snug text-muted-foreground ' + className}>{LEGACY_FOOTNOTE}</p>
  );
}
