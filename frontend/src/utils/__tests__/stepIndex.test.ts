import { describe, expect, it } from 'vitest';
import { stepIndex } from '../../components/ui/useListNav';

describe('stepIndex', () => {
  it('moves down and up', () => {
    expect(stepIndex(0, 1, 5)).toBe(1);
    expect(stepIndex(3, -1, 5)).toBe(2);
  });
  it('wraps at both ends', () => {
    expect(stepIndex(4, 1, 5)).toBe(0);
    expect(stepIndex(0, -1, 5)).toBe(4);
  });
  it('stays at 0 for an empty list', () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});
