export const SHOP_CARD_EVENTS = ['shop.product_edited', 'shop.intake', 'shop.sale', 'shop.sale_voided', 'shop.daily'] as const;
export type ShopCardEvent = typeof SHOP_CARD_EVENTS[number];
export const SHOP_DELIVERY_SUBJECT = 'SHOP_GROUP_FLEX';

export function isShopCardEvent(event: string): event is ShopCardEvent {
  return (SHOP_CARD_EVENTS as readonly string[]).includes(event);
}

export function validShopGroupTargets(targets: readonly string[]): string[] {
  return [...new Set(targets.map(id => id.trim()).filter(id => /^C[0-9a-fA-F]{32}$/.test(id)))];
}

export function shopCardEventFromRelatedId(relatedId: string | null): ShopCardEvent | undefined {
  const event = relatedId?.split(':', 3);
  return event?.[0] === 'staff' && isShopCardEvent(event[1]) && event[2] ? event[1] : undefined;
}

export function previousProductEditKey(key: string | undefined): string | null {
  const [id, page] = (key ?? '').split(':');
  return Number(page) > 1 ? id + ':' + (Number(page) - 1) : null;
}

/** Product-edit pages that may still absorb the same person's next edit of the same device. */
export const PRODUCT_EDIT_AWAITING_MERGE = 'awaiting_merge';

/** Remove the merge bookkeeping before a staged payload is handed to delivery. */
export function withoutMergeState<T extends object>(payload: T): Omit<T, 'mergeState'> {
  const { mergeState: _state, ...rest } = payload as T & { mergeState?: unknown };
  return rest;
}
