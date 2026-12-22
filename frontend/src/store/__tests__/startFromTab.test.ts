import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakeStorage';

// A reload reads the saved tabs from local storage before the store exists, so each case sets storage first and imports the store fresh.

const tab = (id: string, symbol: string, timeframe: string, chartType = 'candle_solid') => ({
  id,
  isNewTab: false,
  symbol,
  timeframe,
  chartType,
  layoutMode: '1',
  activePaneId: 'pane-1',
  secondaryPanes: {},
  activeIndicators: [],
});

describe('chart start after a reload', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('opens on the active tab, not on the first one or the default', async () => {
    vi.stubGlobal(
      'localStorage',
      fakeStorage({
        tv_workspace_tabs_v1: JSON.stringify({
          activeTabId: 'tab-2',
          tabs: [tab('tab-1', 'XAUUSD', '15m'), tab('tab-2', 'EURUSD', '1h', 'line')],
        }),
      })
    );
    const { useChartStore } = await import('../useChartStore');
    const s = useChartStore.getState();
    expect([s.symbol, s.timeframe, s.chartType, s.activeTabId]).toEqual(['EURUSD', '1h', 'line', 'tab-2']);
    expect(s.symbolInfo.symbol).toBe('EURUSD');
  });

  it('opens on the defaults when nothing is saved', async () => {
    vi.stubGlobal('localStorage', fakeStorage());
    const { useChartStore } = await import('../useChartStore');
    const s = useChartStore.getState();
    expect([s.symbol, s.timeframe, s.chartType]).toEqual(['XAUUSD', '15m', 'candle_solid']);
    expect(s.symbolInfo.description).toBe('Gold vs US Dollar');
  });
});
