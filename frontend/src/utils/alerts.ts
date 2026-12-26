import type { AlertCondition, AlertHistoryEntry, PriceAlertItem } from '../types/chart';
import { type AlertLine, channelAt, linePriceAt } from './lineAlerts';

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
  ENTERING_CHANNEL: 'Entering channel',
  EXITING_CHANNEL: 'Exiting channel',
  CROSSING_UPPER: 'Crossing upper line',
  CROSSING_LOWER: 'Crossing lower line',
};

/** The name of a condition in the lists, for the alerts on prices and the ones scripts raise. */
export const conditionLabel = (condition: AlertCondition | 'SCRIPT'): string =>
  condition === 'SCRIPT' ? 'Script alert' : CONDITION_LABEL[condition];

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

/**
 * The border of a channel the price went through on this tick, or null. Touching a border from outside
 * enters the channel; the price has to go beyond it to leave. Crossing a border works as for any line.
 */
export function channelHit(
  condition: AlertCondition,
  band: { upper: number; lower: number },
  prevBid: number,
  curBid: number
): number | null {
  const side = (p: number) => (p > band.upper ? 1 : p < band.lower ? -1 : 0);
  const [from, to] = [side(prevBid), side(curBid)];
  const border = (s: number) => (s > 0 ? band.upper : band.lower);
  switch (condition) {
    case 'ENTERING_CHANNEL':
      return from !== 0 && to === 0 ? border(from) : null;
    case 'EXITING_CHANNEL':
      return from === 0 && to !== 0 ? border(to) : null;
    case 'CROSSING_UPPER':
      return alertHit({ price: band.upper, condition: 'CROSSING' }, prevBid, curBid) ? band.upper : null;
    case 'CROSSING_LOWER':
      return alertHit({ price: band.lower, condition: 'CROSSING' }, prevBid, curBid) ? band.lower : null;
    default:
      return null;
  }
}

/**
 * The price the alert fired at on this tick, or null when it did not fire: the alert's own price, the
 * price of the line it follows at `now` (a slanted line moves), or the channel border that was crossed.
 */
export function levelHit(
  alert: Pick<PriceAlertItem, 'price' | 'condition'>,
  line: AlertLine | undefined,
  now: number,
  prevBid: number,
  curBid: number
): number | null {
  const band = line && channelAt(line, now);
  if (band) return channelHit(alert.condition, band, prevBid, curBid);
  const level = line ? linePriceAt(line, now) : alert.price;
  return level !== null && alertHit({ price: level, condition: alert.condition }, prevBid, curBid) ? level : null;
}
