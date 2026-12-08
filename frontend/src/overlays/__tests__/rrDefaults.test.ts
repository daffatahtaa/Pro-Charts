import { describe, expect, it } from 'vitest';

import {
  buildDefaultRRPoints,
  DEFAULT_RR_DISTANCE_PCT,
  resolveRiskRewardPrices,
} from '../riskRewardOverlay';

describe('buildDefaultRRPoints (#39)', () => {
  it('creates 3 points at the clicked bar with 1:1 distances around entry', () => {
    const pts = buildDefaultRRPoints(100, 42);
    expect(pts).toHaveLength(3);
    expect(pts.every((p) => p.dataIndex === 42)).toBe(true);
    const vals = pts.map((p) => p.value);
    expect(vals).toContain(100);
    expect(vals).toContain(100 * (1 + DEFAULT_RR_DISTANCE_PCT));
    expect(vals).toContain(100 * (1 - DEFAULT_RR_DISTANCE_PCT));
  });

  it('preserves timestamp when provided', () => {
    const pts = buildDefaultRRPoints(1.2345, 7, 1700000000000);
    expect(pts.every((p) => p.timestamp === 1700000000000)).toBe(true);
  });

  it('resolves to valid long order (SL < Entry < TP) at exactly 1:1', () => {
    const pts = buildDefaultRRPoints(1.2345, 7);
    const r = resolveRiskRewardPrices(true, pts[0].value, pts[1].value, pts[2].value);
    expect(r.entry).toBeCloseTo(1.2345, 6);
    expect(r.tp).toBeGreaterThan(r.entry);
    expect(r.sl).toBeLessThan(r.entry);
    expect(r.tp - r.entry).toBeCloseTo(r.entry - r.sl, 8);
  });

  it('resolves to valid short order (TP < Entry < SL)', () => {
    const pts = buildDefaultRRPoints(1.2345, 7);
    const r = resolveRiskRewardPrices(false, pts[0].value, pts[1].value, pts[2].value);
    expect(r.entry).toBeCloseTo(1.2345, 6);
    expect(r.sl).toBeGreaterThan(r.entry);
    expect(r.tp).toBeLessThan(r.entry);
    expect(r.entry - r.tp).toBeCloseTo(r.sl - r.entry, 8);
  });
});
