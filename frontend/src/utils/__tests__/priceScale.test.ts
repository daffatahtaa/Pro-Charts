import { describe, expect, it } from 'vitest';
import { indexedLabel, indexedText, zoomRange } from '../priceScale';

describe('indexed to 100', () => {
  it('puts the first bar at 100 and adds the percent change', () => {
    expect(indexedText('0.00')).toBe('100.00');
    expect(indexedText(2.45)).toBe('102.45');
    expect(indexedText('-3.5')).toBe('96.50');
  });

  it('turns the library\'s percent crosshair label into an index', () => {
    expect(indexedLabel('2.45%')).toBe('102.45');
    expect(indexedLabel('-0.50%')).toBe('99.50');
    expect(indexedLabel('2650.10')).toBe('2650.10'); // not a percent: left alone
    expect(indexedLabel('')).toBe('');
  });
});

describe('zoomRange (lock price to bar ratio)', () => {
  const range = { from: 100, to: 120, range: 20, realFrom: 100, realTo: 120, realRange: 20 };

  it('shrinks the price range around its middle when the bars get wider', () => {
    expect(zoomRange(range, 2, false)).toEqual({ from: 105, to: 115, range: 10, realFrom: 105, realTo: 115, realRange: 10 });
  });

  it('grows it when the bars get narrower, and comes back to where it was', () => {
    const wide = zoomRange(range, 0.5, false)!;
    expect(wide).toMatchObject({ from: 90, to: 130, range: 40 });
    expect(zoomRange(wide, 2, false)).toEqual(range);
  });

  it('zooms a log axis in log units and gives the real prices back', () => {
    const log = { from: 2, to: 3, range: 1, realFrom: 100, realTo: 1000, realRange: 900 };
    const zoomed = zoomRange(log, 2, true)!;
    expect(zoomed.from).toBeCloseTo(2.25);
    expect(zoomed.to).toBeCloseTo(2.75);
    expect(zoomed.realFrom).toBeCloseTo(10 ** 2.25);
    expect(zoomed.realTo).toBeCloseTo(10 ** 2.75);
  });

  it('does nothing for a factor that makes no sense', () => {
    for (const bad of [0, -1, NaN, Infinity]) expect(zoomRange(range, bad, false)).toBeNull();
  });
});
