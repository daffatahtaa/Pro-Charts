import { describe, expect, it } from 'vitest';
import type { WorkspaceTab } from '../../types/chart';
import { startFromTab, withActiveSnapshot } from '../workspaceTabs';

const tab = (over: Partial<WorkspaceTab> = {}): WorkspaceTab => ({
  id: 'tab-1',
  symbol: 'XAUUSD',
  timeframe: '15m',
  chartType: 'candle_solid',
  layoutMode: '1',
  activePaneId: 'pane-1',
  secondaryPanes: {} as WorkspaceTab['secondaryPanes'],
  activeIndicators: [],
  ...over,
});

describe('startFromTab', () => {
  it('opens on the active tab\'s symbol, interval and chart type', () => {
    expect(startFromTab(tab({ symbol: 'EURUSD', timeframe: '1h', chartType: 'renko' }))).toEqual({
      symbol: 'EURUSD',
      timeframe: '1h',
      chartType: 'renko',
    });
  });

  it('keeps custom intervals', () => {
    expect(startFromTab(tab({ timeframe: '45m' })).timeframe).toBe('45m');
  });

  it('falls back to the defaults for a missing tab or unusable values', () => {
    const defaults = { symbol: 'XAUUSD', timeframe: '15m', chartType: 'candle_solid' };
    expect(startFromTab(undefined)).toEqual(defaults);
    expect(startFromTab(tab({ symbol: '  ', timeframe: 'soon', chartType: 'no_such_type' as never }))).toEqual(defaults);
  });
});

describe('withActiveSnapshot', () => {
  const tabs = [tab({ id: 'a', symbol: 'GBPUSD' }), tab({ id: 'b', symbol: 'USDJPY' })];
  const now = { symbol: 'EURUSD', timeframe: '4h', chartType: 'line' as const, layoutMode: '4' as const, activePaneId: 'pane-2' as const, secondaryPanes: { x: 1 } as never };

  it('updates only the active tab and leaves the input alone', () => {
    const next = withActiveSnapshot(tabs, 'b', now);
    expect(next[0]).toBe(tabs[0]);
    expect(next[1]).toMatchObject({ id: 'b', symbol: 'EURUSD', timeframe: '4h', chartType: 'line', layoutMode: '4', activePaneId: 'pane-2' });
    expect(tabs[1].symbol).toBe('USDJPY');
  });

  it('does not copy anything else from the state it is given', () => {
    const next = withActiveSnapshot(tabs, 'a', { ...now, candles: [1, 2, 3], liveTick: {} } as never);
    expect(Object.keys(next[0]).sort()).toEqual(Object.keys(tabs[0]).sort());
  });
});
