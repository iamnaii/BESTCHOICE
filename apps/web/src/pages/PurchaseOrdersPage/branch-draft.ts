import { toBangkokDateString } from '@/lib/date';
import type { ItemForm, PoFormState } from './types';

export const draftTtlMs = 24 * 60 * 60 * 1000;
export const branchDraftKey = (userId: string, branchId: string) =>
  'bestchoice-stock-po:' + encodeURIComponent(userId) + ':' + encodeURIComponent(branchId);

export function emptyPoForm(): PoFormState {
  return {
    supplierId: '',
    orderDate: toBangkokDateString(),
    expectedDate: '',
    notes: '',
    discount: '',
    discountAfterVat: '',
    paymentStatus: 'UNPAID',
    paymentMethod: '',
    paidAmount: '',
    paymentNotes: '',
  };
}
export type PoDraft = {
  step: number;
  mode?: 'receive' | 'po';
  form: PoFormState;
  items: ItemForm[];
  savedAt: string;
};
export function loadPoDraft(key: string): PoDraft | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const data: PoDraft = JSON.parse(raw);
    if (
      data?.form &&
      Array.isArray(data.items) &&
      Date.now() - Date.parse(data.savedAt) <= draftTtlMs
    )
      return data;
  } catch {
    /* Ignore malformed or expired local drafts. */
  }
  localStorage.removeItem(key);
  return null;
}
