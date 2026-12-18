import type { Candle } from '../types/chart';

export const PERF_PERIODS = ['1W', '1M', '3M', '6M', 'YTD', '1Y'] as const;
export type PerfPeriod = (typeof PERF_PERIODS)[number];

const DAY = 86_400_000;
const MONTHS: Record<string, number> = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };

/** The same day of the month `months` ago, or the month's last day when it has no such day. */
function monthsBack(now: Date, months: number): number {
  const y = now.getFullYear();
  const m = now.getMonth() - months;
  const lastDay = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(now.getDate(), lastDay)).getTime();
}

function startOf(period: PerfPeriod, now: Date): number {
  if (period === '1W') return now.getTime() - 7 * DAY;
  // The last close of the year before: a candle that opens on 1 January is not part of it.
  if (period === 'YTD') return new Date(now.getFullYear(), 0, 1).getTime() - 1;
  return monthsBack(now, MONTHS[period]);
}

/**
 * Change of `price` since the close of the last daily candle at or before each period's start,
 * in percent; null where the history does not reach back that far.
 */
export function performance(
  daily: Candle[],
  price: number,
  now: Date = new Date()
): Record<PerfPeriod, number | null> {
  const out = {} as Record<PerfPeriod, number | null>;
  for (const period of PERF_PERIODS) {
    const start = startOf(period, now);
    let base: Candle | undefined;
    for (const c of daily) {
      if (c.timestamp <= start && (!base || c.timestamp > base.timestamp)) base = c;
    }
    out[period] = base && base.close > 0 && price > 0 ? (price / base.close - 1) * 100 : null;
  }
  return out;
}

/** Lowest low and highest high of the candles from `since` on, widened to include `price`. */
export function rangeSince(candles: Candle[], since: number, price: number) {
  let low = price;
  let high = price;
  for (const c of candles) {
    if (c.timestamp < since) continue;
    if (c.low < low) low = c.low;
    if (c.high > high) high = c.high;
  }
  return { low, high };
}

/** Where `price` sits between `low` and `high`, 0 to 100; the middle when they are equal. */
export const placeIn = (price: number, low: number, high: number): number =>
  high > low ? Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100)) : 50;

/** The `n` events closest in time to `now`, newest first. */
export function nearest<T extends { event_time_ms: number }>(events: T[], now: number, n: number): T[] {
  return [...events]
    .sort((a, b) => Math.abs(a.event_time_ms - now) - Math.abs(b.event_time_ms - now))
    .slice(0, n)
    .sort((a, b) => b.event_time_ms - a.event_time_ms);
}

/** Clock time for an event today, the date for any other day. */
export function eventTime(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  return d.toDateString() === new Date(now).toDateString()
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
