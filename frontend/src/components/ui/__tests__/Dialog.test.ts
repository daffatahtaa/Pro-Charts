import { describe, expect, it } from 'vitest';
import { isOutside } from '../Dialog';

const rect = { left: 100, right: 300, top: 50, bottom: 250 };

describe('isOutside', () => {
  it('is false for points on or inside the panel', () => {
    expect(isOutside(rect, 150, 100)).toBe(false);
    expect(isOutside(rect, 100, 50)).toBe(false);
    expect(isOutside(rect, 300, 250)).toBe(false);
  });

  it('is true for points past any edge', () => {
    expect(isOutside(rect, 99, 100)).toBe(true);
    expect(isOutside(rect, 301, 100)).toBe(true);
    expect(isOutside(rect, 150, 49)).toBe(true);
    expect(isOutside(rect, 150, 251)).toBe(true);
  });
});
