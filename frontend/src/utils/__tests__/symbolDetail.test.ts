import { describe, expect, it } from 'vitest';
import type { Candle } from '../../types/chart';
import {
  DETAIL_DEFAULT,
  DETAIL_MAX,
  DETAIL_MIN,
  clampDetailHeight,
  eventTime,
  nearest,
  performance,
  placeIn,
  quoteTime,
  rangeSince,
  tileAlpha,
} from '../symbolDetail';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const candle = (timestamp: number, close: number, low = close, high = close): Candle => ({
  timestamp,
  open: close,
  high,
  low,
  close,
  volume: 0,
});

describe('symbol detail helpers', () => {
  const now = new Date(2026, 11, 18, 14, 30); // 18 December 2026
  const daily = [
    candle(day(2025, 12, 17), 80),
    candle(day(2026, 6, 18), 100),
    candle(day(2026, 9, 18), 110),
    candle(day(2026, 11, 18), 120),
    candle(day(2026, 12, 11), 125),
    candle(day(2026, 12, 17), 130),
  ];

  it('measures each period from the last close at or before its start', () => {
    const p = performance(daily, 130, now);
    expect(p['1W']).toBeCloseTo((130 / 125 - 1) * 100, 6); // the candle of 11 Dec, seven days back
    expect(p['1M']).toBeCloseTo((130 / 120 - 1) * 100, 6); // a candle on 18 Nov itself counts
    expect(p['3M']).toBeCloseTo((130 / 110 - 1) * 100, 6);
    expect(p['6M']).toBeCloseTo((130 / 100 - 1) * 100, 6);
    expect(p['1Y']).toBeCloseTo((130 / 80 - 1) * 100, 6);
  });

  it('measures the year to date from the last close of the year before', () => {
    expect(performance(daily, 130, now).YTD).toBeCloseTo((130 / 80 - 1) * 100, 6);
    // a candle opening on 1 January is not the base
    const withNewYear = [...daily, candle(day(2026, 1, 1), 90)];
    expect(performance(withNewYear, 130, now).YTD).toBeCloseTo((130 / 80 - 1) * 100, 6);
  });

  it('gives null where the history does not reach back', () => {
    const short = [candle(day(2026, 12, 15), 120), candle(day(2026, 12, 17), 130)];
    const p = performance(short, 130, now);
    expect(Object.values(p).every((v) => v === null)).toBe(true);
    expect(performance([], 130, now)['1W']).toBeNull();
    expect(performance(daily, 0, now)['1W']).toBeNull();
  });

  it('keeps the same day of the month, or the last day of a shorter month', () => {
    const march31 = new Date(2026, 2, 31);
    const feb28 = candle(day(2026, 2, 28), 50);
    expect(performance([feb28], 60, march31)['1M']).toBeCloseTo(20, 6);
  });

  it('widens a range to the live price and places the price in it', () => {
    const c = [candle(day(2026, 12, 17), 100, 95, 105)];
    expect(rangeSince(c, 0, 100)).toEqual({ low: 95, high: 105 });
    expect(rangeSince(c, 0, 110)).toEqual({ low: 95, high: 110 });
    expect(rangeSince(c, day(2026, 12, 18), 100)).toEqual({ low: 100, high: 100 });
    expect(placeIn(100, 95, 105)).toBe(50);
    expect(placeIn(200, 95, 105)).toBe(100);
    expect(placeIn(1, 95, 105)).toBe(0);
    expect(placeIn(5, 5, 5)).toBe(50);
  });

  it('picks the events closest to now, newest first', () => {
    const at = (h: number) => ({ id: h, event_time_ms: new Date(2026, 11, 18, h).getTime() });
    const picked = nearest([at(1), at(9), at(12), at(15), at(23)], new Date(2026, 11, 18, 13).getTime(), 3);
    expect(picked.map((e) => e.id)).toEqual([15, 12, 9]);
  });

  it('shows the clock time for today and the date for other days', () => {
    const noon = new Date(2026, 11, 18, 12, 30).getTime();
    expect(eventTime(noon, new Date(2026, 11, 18, 20).getTime())).toBe('12:30');
    expect(eventTime(noon, new Date(2026, 11, 19, 8).getTime())).toBe('18 Dec');
  });

  it('keeps the details height within its limits', () => {
    expect(clampDetailHeight(10)).toBe(DETAIL_MIN);
    expect(clampDetailHeight(5000)).toBe(DETAIL_MAX);
    expect(clampDetailHeight(NaN)).toBe(DETAIL_DEFAULT);
  });

  it('colours a bigger move more strongly, up to a limit', () => {
    expect(tileAlpha(-1)).toBeLessThan(tileAlpha(10));
    expect(tileAlpha(40)).toBe(tileAlpha(15));
  });

  it("shows a MetaTrader quote on the server's clock, with the date when it is old", () => {
    const at = Date.UTC(2026, 11, 31, 4, 59);
    expect(quoteTime(at, true, at + 3_600_000)).toBe('04:59 server time');
    expect(quoteTime(at, true, at + 3 * 86_400_000)).toBe('31 Dec, 04:59 server time');
  });

  it('shows other quotes in local time with the zone', () => {
    const at = new Date(2026, 11, 31, 4, 59).getTime();
    expect(quoteTime(at, false, at)).toMatch(/^04:59 GMT[+-]\d{1,2}(:\d\d)?$/);
  });
});
