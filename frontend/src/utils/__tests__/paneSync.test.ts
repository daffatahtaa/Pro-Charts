import { describe, expect, it, vi } from 'vitest';
import { barAtOrBefore, createBus, matchBarSpace } from '../paneSync';

const bars = [100, 200, 300, 400].map((timestamp) => ({ timestamp }));

describe('barAtOrBefore', () => {
  it('finds the bar the time falls in', () => {
    expect(barAtOrBefore(bars, 250)).toBe(1);
    expect(barAtOrBefore(bars, 300)).toBe(2);
    expect(barAtOrBefore(bars, 99999)).toBe(3);
  });
  it('gives -1 before the first bar and for an empty list', () => {
    expect(barAtOrBefore(bars, 50)).toBe(-1);
    expect(barAtOrBefore([], 50)).toBe(-1);
  });
});

describe('matchBarSpace', () => {
  const a = { tfSec: 900, width: 800 };
  it('keeps the bar width for the same interval and width', () => {
    expect(matchBarSpace(8, a, { tfSec: 900, width: 800 })).toBe(8);
  });
  it('widens bars for a longer interval so both panes show the same time', () => {
    expect(matchBarSpace(8, a, { tfSec: 3600, width: 800 })).toBe(32);
  });
  it('scales with the width of the other pane', () => {
    expect(matchBarSpace(8, a, { tfSec: 900, width: 400 })).toBe(4);
  });
  it('leaves the bar width alone when the source is unusable', () => {
    expect(matchBarSpace(8, { tfSec: 0, width: 800 }, a)).toBe(8);
  });
});

describe('createBus', () => {
  it('delivers to subscribers until they leave', () => {
    const bus = createBus<number>();
    const fn = vi.fn();
    const off = bus.subscribe(fn);
    bus.publish('pane-2', 5);
    off();
    bus.publish('pane-2', 6);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('pane-2', 5);
  });
});
