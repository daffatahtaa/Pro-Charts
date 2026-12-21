import { describe, expect, it } from 'vitest';
import { COMPARE_COLORS, MAX_COMPARE, compareValues } from '../compare';

const bars = (closes: number[], start = 1000) => closes.map((close, i) => ({ timestamp: start + i * 1000, close }));

describe('compareValues', () => {
  it('starts the other line at the main price on the anchor bar', () => {
    const v = compareValues(bars([100, 110, 120]), bars([2, 3, 4]), 1000);
    expect(v[0]).toBe(100);
    expect(v[1]).toBeCloseTo(150); // 3 / 2 of the way from the start
    expect(v[2]).toBeCloseTo(200);
  });
  it('re-bases when the view starts later', () => {
    const v = compareValues(bars([100, 110, 120]), bars([2, 3, 4]), 2000);
    expect(v[1]).toBe(110);
    expect(v[0]).toBeCloseTo(110 * (2 / 3));
  });
  it('is empty before the other symbol has data and holds the last close after it', () => {
    const v = compareValues(bars([100, 110, 120, 130]), bars([2, 4], 2000), 2000);
    expect(v[0]).toBeNull();
    expect(v[3]).toBeCloseTo(220);
  });
  it('gives nothing when there is nothing to compare', () => {
    expect(compareValues(bars([100, 110]), [], 1000)).toEqual([null, null]);
  });
  it('has a colour for each of the allowed symbols', () => {
    expect(COMPARE_COLORS).toHaveLength(MAX_COMPARE);
  });
});
