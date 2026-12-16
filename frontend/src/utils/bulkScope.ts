import type { BulkScope, PositionItem } from '../types/chart';

/**
 * Positions a bulk action applies to. Positions opened by other Expert Advisors are only taken
 * when the user ticked them one by one, or asked to include them.
 */
export function bulkTargets(
  positions: PositionItem[],
  scope: BulkScope,
  pair: string,
  selected: number[],
  includeExternal: boolean
): PositionItem[] {
  if (scope === 'selected') return positions.filter((p) => selected.includes(p.ticket));
  return positions.filter(
    (p) => (scope === 'all' || p.symbol === pair) && (includeExternal || p.source !== 'ea')
  );
}
