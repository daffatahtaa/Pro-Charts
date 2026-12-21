import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakeStorage';

describe('watchlist columns', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('start as Last, Chg and Chg%', async () => {
    const { useChartStore } = await import('../useChartStore');
    expect(useChartStore.getState().watchlistColumns).toEqual(['last', 'chg', 'pct']);
  });

  it('come back as they were chosen after a reload', async () => {
    const first = await import('../useChartStore');
    first.useChartStore.getState().setWatchlistColumns(['last', 'ask', 'spread']);
    vi.resetModules();
    const second = await import('../useChartStore');
    expect(second.useChartStore.getState().watchlistColumns).toEqual(['last', 'ask', 'spread']);
  });
});
