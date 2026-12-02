import { colorDisplayName } from '@installment/shared';

const SEP = ' · ';

function clean(value: string | null | undefined): string {
  return (value ?? '').trim();
}

/**
 * "รุ่น · ความจุ · สี" — blank parts are skipped. Display only: สีอังกฤษแสดง "Sierra Blue (สีฟ้า)"
 * ผ่าน colorDisplayName (ค่าไทยแสดงตามเดิม).
 */
export function formatDeviceTitle(p: {
  model: string;
  storage?: string | null;
  color?: string | null;
}): string {
  return [p.model, p.storage, colorDisplayName(p.color)]
    .map(clean)
    .filter((part) => part !== '')
    .join(SEP);
}

/** "IMEI: …" (wins) or "รหัส: …", optionally followed by the branch name. */
export function formatDeviceCode(
  p: { imeiSerial: string | null; legacyProductCode?: string | null },
  branchName?: string,
): string | null {
  const imei = clean(p.imeiSerial);
  const legacy = clean(p.legacyProductCode);
  const code = imei ? `IMEI: ${imei}` : legacy ? `รหัส: ${legacy}` : '';
  const branch = clean(branchName);
  const parts = [code, branch].filter((part) => part !== '');
  return parts.length > 0 ? parts.join(SEP) : null;
}
