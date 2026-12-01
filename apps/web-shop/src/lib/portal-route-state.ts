import { isTrackingId } from './portal-storage';

/** CRM ก้อน 3 — ค่าที่ส่งระหว่างหน้าสัญญาทาง router state (ไม่ใส่ใน URL) */
export interface ContractRouteState {
  contractId?: string;
}

export interface PayRouteState {
  contractId?: string;
  trackingId?: string;
}

function field(state: unknown, key: string): unknown {
  return state && typeof state === 'object' ? (state as Record<string, unknown>)[key] : undefined;
}

export function readContractId(state: unknown): string | null {
  const value = field(state, 'contractId');
  return typeof value === 'string' && value ? value : null;
}

export function readTrackingId(state: unknown): string | null {
  const value = field(state, 'trackingId');
  return isTrackingId(value) ? value : null;
}
