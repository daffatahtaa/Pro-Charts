import { describe, expect, it } from 'vitest';
import { allPanesOn, defaultPaneConfig, defaultPanes, LAYOUTS, layoutSpec, MAX_PANES, paneIdsFor } from '../layouts';

describe('layouts', () => {
  it('fills the grid: panes = columns x rows, never above the maximum', () => {
    for (const l of LAYOUTS) expect(l.cols * l.rows).toBeLessThanOrEqual(MAX_PANES);
    expect(paneIdsFor('16')).toHaveLength(16);
    expect(paneIdsFor('1')).toEqual(['pane-1']);
    expect(paneIdsFor('2v')).toEqual(['pane-1', 'pane-2']);
  });

  it('keeps the ids of the layouts unique and falls back to a single chart', () => {
    expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(LAYOUTS.length);
    expect(layoutSpec('nope' as never).id).toBe('1');
  });
});

describe('default panes', () => {
  it('keeps the first three secondary panes as before', () => {
    expect(defaultPaneConfig('pane-2')).toEqual({ id: 'pane-2', symbol: 'EURUSD', timeframe: '1h' });
    expect(defaultPaneConfig('pane-3')).toEqual({ id: 'pane-3', symbol: 'GBPUSD', timeframe: '4h' });
    expect(defaultPaneConfig('pane-4')).toEqual({ id: 'pane-4', symbol: 'USDJPY', timeframe: '1D' });
  });

  it('has a config for every secondary pane up to 16', () => {
    const panes = defaultPanes();
    expect(Object.keys(panes)).toHaveLength(15);
    expect(panes['pane-16'].id).toBe('pane-16');
    expect(panes['pane-16'].symbol).toBeTruthy();
  });
});

describe('allPanesOn', () => {
  it('changes only what it is given, on every pane', () => {
    const next = allPanesOn(defaultPanes(), { symbol: 'XAUUSD' });
    expect(Object.values(next).every((p) => p.symbol === 'XAUUSD')).toBe(true);
    expect(next['pane-3'].timeframe).toBe('4h');
    expect(allPanesOn(defaultPanes(), { timeframe: '15m' })['pane-2'].symbol).toBe('EURUSD');
  });
});
