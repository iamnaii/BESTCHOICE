/**
 * POS freebies (owner ruling 2026-12-02): identical accessories are interchangeable, so the
 * quick-pick shows one row per kind and the system picks the unit. "Same kind" is the
 * `accessoryGroupWhere` identity (name, model, accessoryType, accessoryBrand, color, branch) —
 * branch is already fixed by the caller (the main device's branch).
 */
export interface CompatibleCandidate {
  id: string;
  name: string;
  model: string;
  accessoryType: string | null;
  accessoryBrand: string | null;
  color: string | null;
  createdAt: Date;
}

export interface CompatibleKind {
  key: string;
  representativeId: string;
  available: number;
  unitIds: string[];
}

/** unitIds is a pick list for the web, not an inventory export — `available` still counts all. */
export const COMPATIBLE_KIND_UNIT_CAP = 20;

const kindKey = (u: CompatibleCandidate) =>
  JSON.stringify([u.name, u.model, u.accessoryType, u.accessoryBrand, u.color]);

// First received goes first (FIFO), id breaks ties so the order is stable across requests.
const receivedFirst = (a: CompatibleCandidate, b: CompatibleCandidate) =>
  a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Extra field on each grouped `GET /products` row (consumed by the POS page). */
export type CompatibleGroup = Pick<CompatibleKind, 'key' | 'available' | 'unitIds'>;

/**
 * Order fetched representative rows by kind order and attach `compatibleGroup`. A representative
 * missing from `rows` (sold/deleted between the scan and the fetch) is skipped, not an error.
 */
export function attachCompatibleGroups<T extends { id: string }>(
  rows: T[],
  kinds: CompatibleKind[],
): Array<T & { compatibleGroup: CompatibleGroup }> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return kinds.flatMap(({ key, representativeId, available, unitIds }) => {
    const row = byId.get(representativeId);
    return row ? [{ ...row, compatibleGroup: { key, available, unitIds } }] : [];
  });
}

export function groupCompatibleAccessories(units: CompatibleCandidate[]): CompatibleKind[] {
  const byKey = new Map<string, CompatibleCandidate[]>();
  for (const unit of units) {
    const key = kindKey(unit);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(unit);
    else byKey.set(key, [unit]);
  }
  return [...byKey.entries()]
    .map(([key, members]) => {
      const sorted = [...members].sort(receivedFirst);
      return { key, name: sorted[0].name, sorted };
    })
    .sort(
      (a, b) => a.name.localeCompare(b.name, 'th') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    )
    .map(({ key, sorted }) => ({
      key,
      representativeId: sorted[0].id,
      available: sorted.length,
      unitIds: sorted.slice(0, COMPATIBLE_KIND_UNIT_CAP).map((u) => u.id),
    }));
}
