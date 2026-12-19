import { describe, expect, it } from 'vitest';
import type { LayoutSnapshot } from '../../types/chart';
import { cleanName, removeNamed, renameNamed, sameName, saveNamed, snapshotLayout } from '../namedItems';

const item = (id: string, name: string) => ({ id, name });

describe('cleanName', () => {
  it('trims, collapses spaces and caps the length', () => {
    expect(cleanName('  My   setup \n')).toBe('My setup');
    expect(cleanName('x'.repeat(100))).toHaveLength(60);
  });
  it('treats case and spacing as the same name', () => {
    expect(sameName('Swing  A', ' swing a')).toBe(true);
    expect(sameName('Swing A', 'Swing B')).toBe(false);
  });
});

describe('saveNamed', () => {
  it('puts the newest first', () => {
    expect(saveNamed([item('1', 'A')], item('2', 'B')).map((x) => x.id)).toEqual(['2', '1']);
  });
  it('replaces the item that has the same name', () => {
    const next = saveNamed([item('1', 'Swing'), item('2', 'Scalp')], item('3', ' swing '));
    expect(next.map((x) => x.id)).toEqual(['3', '2']);
  });
});

describe('renameNamed', () => {
  const list = [item('1', 'A'), item('2', 'B')];
  it('renames with a clean name', () => {
    expect(renameNamed(list, '1', '  Alpha  ')[0].name).toBe('Alpha');
  });
  it('keeps everything when the name is empty or taken by another item', () => {
    expect(renameNamed(list, '1', '   ')).toEqual(list);
    expect(renameNamed(list, '1', 'b')).toEqual(list);
  });
  it('lets an item keep its own name in another case', () => {
    expect(renameNamed(list, '1', 'a')[0].name).toBe('a');
  });
});

describe('removeNamed', () => {
  it('drops one item', () => {
    expect(removeNamed([item('1', 'A'), item('2', 'B')], '1')).toEqual([item('2', 'B')]);
  });
});

describe('snapshotLayout', () => {
  const state = {
    symbol: 'EURUSD',
    timeframe: '15m',
    chartType: 'candle_solid',
    layoutMode: '1',
    activePaneId: 'pane-1',
    secondaryPanes: { 'pane-2': { symbol: 'GBPUSD', timeframe: '1h' } },
    activeIndicators: [
      { id: 'EMA_1', name: 'EMA', paneId: 'candle_pane', isMain: true, calcParams: [20], visible: true },
      { id: 'RSI_1', name: 'RSI', paneId: 'pane_abc', isMain: false, calcParams: [14], visible: true },
    ],
  } as unknown as LayoutSnapshot;

  it('keeps the price-pane indicators where they are and frees the others', () => {
    const snap = snapshotLayout(state);
    expect(snap.activeIndicators.map((i) => i.paneId)).toEqual(['candle_pane', '']);
  });
  it('is a copy: changing the workspace later does not change it', () => {
    const snap = snapshotLayout(state);
    state.activeIndicators[0].calcParams.push(50);
    (state.secondaryPanes as Record<string, { symbol: string }>)['pane-2'].symbol = 'USDJPY';
    expect(snap.activeIndicators[0].calcParams).toEqual([20]);
    expect((snap.secondaryPanes as Record<string, { symbol: string }>)['pane-2'].symbol).toBe('GBPUSD');
  });
});
