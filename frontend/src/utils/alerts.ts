import type { AlertCondition, AlertHistoryEntry, PriceAlertItem } from '../types/chart';

export const ALERT_HISTORY_LIMIT = 200;

/** The history with a new entry on top; the oldest fall off the end. */
export const pushHistory = (history: AlertHistoryEntry[], entry: AlertHistoryEntry): AlertHistoryEntry[] =>
  [entry, ...history].slice(0, ALERT_HISTORY_LIMIT);

/** What was saved as the alert history, or an empty list when it is missing or damaged. */
export function parseHistory(raw: string | null): AlertHistoryEntry[] {
  try {
    const saved = JSON.parse(raw || '[]');
    return Array.isArray(saved) ? saved.slice(0, ALERT_HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

export const CONDITION_LABEL: Record<AlertCondition, string> = {
  CROSSING: 'Crossing',
  CROSSING_UP: 'Crossing up',
  CROSSING_DOWN: 'Crossing down',
};

/** True when the bid went through the alert's price in a direction the alert watches. */
export function alertHit(
  alert: Pick<PriceAlertItem, 'price' | 'condition'>,
  prevBid: number,
  curBid: number
): boolean {
  const up = prevBid < alert.price && curBid >= alert.price;
  const down = prevBid > alert.price && curBid <= alert.price;
  return (
    (alert.condition === 'CROSSING' && (up || down)) ||
    (alert.condition === 'CROSSING_UP' && up) ||
    (alert.condition === 'CROSSING_DOWN' && down)
  );
}
