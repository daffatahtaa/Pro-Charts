import { describe, expect, it } from 'vitest';
import { pushRecent, toggleIn } from '../lists';

describe('pushRecent', () => {
  it('puts the newest first without repeats', () => {
    expect(pushRecent(['A', 'B', 'C'], 'B')).toEqual(['B', 'A', 'C']);
    expect(pushRecent([], 'A')).toEqual(['A']);
  });
  it('keeps at most max', () => {
    expect(pushRecent(['A', 'B', 'C'], 'D', 3)).toEqual(['D', 'A', 'B']);
  });
});

describe('toggleIn', () => {
  it('adds a missing item at the end and removes a present one', () => {
    expect(toggleIn(['A'], 'B')).toEqual(['A', 'B']);
    expect(toggleIn(['A', 'B'], 'A')).toEqual(['B']);
  });
});
