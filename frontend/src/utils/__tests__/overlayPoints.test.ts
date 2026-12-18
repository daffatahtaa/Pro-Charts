import { describe, expect, it } from 'vitest';

import {
  enrichPointsWithTimestamps,
  haveOverlayPointsChanged,
  resolvePointsForChart,
} from '../overlayPoints';

const M3_MS = 3 * 60 * 1000;
const H1_MS = 60 * 60 * 1000;

function makeCandles(count: number, startTs: number, stepMs: number) {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: startTs + i * stepMs,
  }));
}

describe('overlayPoints', () => {
  it('enriches future-space points on M3 with virtual timestamps and resolves them cleanly on H1/D1', () => {
    const start = Date.UTC(2026, 5, 1, 0, 0, 0);
    // 100 M3 candles ending at 04:57 (index 99)
    const m3Candles = makeCandles(100, start, M3_MS);
    const p0Ts = m3Candles[80].timestamp; // 04:00
    // Point 1 placed 10 M3 bars (30 minutes) past the last M3 candle -> 05:27
    const enriched = enrichPointsWithTimestamps(
      [
        { timestamp: p0Ts, dataIndex: 80, value: 1.1 },
        { dataIndex: 109, value: 1.12 },
      ],
      m3Candles,
      '3m'
    );

    expect(enriched[0].timestamp).toBe(p0Ts);
    expect(enriched[1].timestamp).toBe(m3Candles[99].timestamp + 10 * M3_MS);

    // Switch to H1 with 500 bars ending at 04:00 (so raw M3 dataIndex 109 would have fallen inside H1!)
    const h1End = Date.UTC(2026, 5, 1, 4, 0, 0);
    const h1Candles = makeCandles(500, h1End - 499 * H1_MS, H1_MS);
    const resolvedOnH1 = resolvePointsForChart(enriched, h1Candles, '1h');

    // Point 0 stays anchored by timestamp inside H1 range
    expect(resolvedOnH1[0]).toEqual({ timestamp: p0Ts, value: 1.1 });
    // Point 1 (05:27) is 1.45 hours past 04:00 -> 1 bar past last H1 index (499 + 1 = 500), NOT 109!
    expect(resolvedOnH1[1]).toEqual({ dataIndex: 500, value: 1.12 });

    // Switch to H1 with only 50 bars (smaller than raw M3 index 109) -> still 1 bar past last index (49 + 1 = 50)
    const shortH1 = makeCandles(50, h1End - 49 * H1_MS, H1_MS);
    const resolvedShort = resolvePointsForChart(enriched, shortH1, '1h');
    expect(resolvedShort[1]).toEqual({ dataIndex: 50, value: 1.12 });
  });

  it('projects points older than earliest candle on lower timeframe as negative dataIndex instead of clamping', () => {
    const now = Date.UTC(2026, 5, 2, 12, 0, 0);
    const m1Candles = makeCandles(60, now - 59 * 60_000, 60_000); // starts 11:01
    const olderTs = now - 89 * 60_000; // 10:31 (30m before first M1 candle)

    const resolved = resolvePointsForChart(
      [
        { timestamp: olderTs, dataIndex: 10, value: 100 },
        { timestamp: now, dataIndex: 99, value: 110 },
      ],
      m1Candles,
      '1m'
    );

    expect(resolved[0]).toEqual({ dataIndex: -30, value: 100 });
    expect(resolved[1]).toEqual({ timestamp: now, value: 110 });
  });

  it('preserves horizontal/value-only points untouched', () => {
    const candles = makeCandles(20, 1_700_000_000_000, M3_MS);
    const enriched = enrichPointsWithTimestamps([{ value: 2345.6 }], candles, '3m');
    expect(enriched).toEqual([{ value: 2345.6 }]);
    expect(resolvePointsForChart(enriched, candles, '1h')).toEqual([{ value: 2345.6 }]);
  });

  it('detects real moves while ignoring plain clicks on cross-timeframe future-space points', () => {
    const start = Date.UTC(2026, 5, 1, 0, 0, 0);
    const m3Candles = makeCandles(100, start, M3_MS);
    const stored = enrichPointsWithTimestamps(
      [
        { timestamp: m3Candles[80].timestamp, dataIndex: 80, value: 1.1 },
        { dataIndex: 109, value: 1.12 },
      ],
      m3Candles,
      '3m'
    );

    const h1End = Date.UTC(2026, 5, 1, 4, 0, 0);
    const h1Candles = makeCandles(500, h1End - 499 * H1_MS, H1_MS);

    // Clicking without dragging on H1 leaves KLineCharts live points at dataIndex 500
    expect(
      haveOverlayPointsChanged(
        stored,
        [
          { timestamp: m3Candles[80].timestamp, dataIndex: 499, value: 1.1 },
          { dataIndex: 500, value: 1.12 },
        ],
        h1Candles,
        '1h'
      )
    ).toBe(false);

    // Dragging the future endpoint to dataIndex 502 reports changed
    expect(
      haveOverlayPointsChanged(
        stored,
        [
          { timestamp: m3Candles[80].timestamp, dataIndex: 499, value: 1.1 },
          { dataIndex: 502, value: 1.12 },
        ],
        h1Candles,
        '1h'
      )
    ).toBe(true);
  });
});
