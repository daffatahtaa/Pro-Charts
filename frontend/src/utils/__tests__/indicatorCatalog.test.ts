import { describe, expect, it } from 'vitest';
import {
  INDICATOR_CATALOG,
  INDICATOR_CATEGORIES,
  builtInsFor,
  newIndicator,
  parseParams,
  scriptsFor,
} from '../indicatorCatalog';

describe('catalog', () => {
  it('puts every indicator in a known category, once', () => {
    const known = INDICATOR_CATEGORIES.map((c) => c.id);
    expect(INDICATOR_CATALOG.every((t) => known.includes(t.category))).toBe(true);
    expect(new Set(INDICATOR_CATALOG.map((t) => t.name)).size).toBe(INDICATOR_CATALOG.length);
  });
});

describe('parseParams', () => {
  it('reads positive numbers and ignores the rest', () => {
    expect(parseParams('12, 26 ,9', [1])).toEqual([12, 26, 9]);
    expect(parseParams('20, abc, -3, 0', [1])).toEqual([20]);
  });
  it('falls back when nothing usable is typed', () => {
    expect(parseParams('', [14])).toEqual([14]);
    expect(parseParams(undefined, [14])).toEqual([14]);
    expect(parseParams('x', [14])).toEqual([14]);
  });
});

describe('newIndicator', () => {
  it('goes on the price pane when the indicator is an overlay', () => {
    const ema = INDICATOR_CATALOG.find((t) => t.name === 'EMA')!;
    const rsi = INDICATOR_CATALOG.find((t) => t.name === 'RSI')!;
    expect(newIndicator(ema, undefined, 5)).toMatchObject({ id: 'EMA_5', paneId: 'candle_pane', isMain: true, calcParams: [20, 50, 200] });
    expect(newIndicator(rsi, [7], 5)).toMatchObject({ paneId: '', isMain: false, calcParams: [7] });
  });
});

describe('views', () => {
  const scripts = [
    { name: 'my_rsi', title: 'My RSI Tweak', shortTitle: 'mRSI' },
    { name: 'band_play', title: 'Band Play', shortTitle: 'BP' },
  ];
  const names = (list: Array<{ name: string }>) => list.map((x) => x.name);

  it('shows everything under All and only its own under a category', () => {
    expect(builtInsFor('all', [], '')).toHaveLength(INDICATOR_CATALOG.length);
    expect(names(builtInsFor('volume', [], ''))).toEqual(['VOL']);
    expect(scriptsFor(scripts, 'trend', [], '')).toEqual([]);
    expect(builtInsFor('scripts', [], '')).toEqual([]);
    expect(scriptsFor(scripts, 'scripts', [], '')).toHaveLength(2);
  });

  it('keeps starred indicators and scripts under Favorites', () => {
    expect(names(builtInsFor('favorites', ['RSI', 'nope'], ''))).toEqual(['RSI']);
    expect(names(scriptsFor(scripts, 'favorites', ['band_play'], ''))).toEqual(['band_play']);
    expect(builtInsFor('favorites', [], '')).toEqual([]);
  });

  it('ranks matches by name or label and drops the rest', () => {
    expect(names(builtInsFor('all', [], 'macd'))).toEqual(['MACD']);
    expect(builtInsFor('all', [], 'zzz')).toEqual([]);
    expect(names(scriptsFor(scripts, 'all', [], 'band'))).toEqual(['band_play']);
  });

  it('searches inside the chosen view only', () => {
    expect(builtInsFor('trend', [], 'rsi')).toEqual([]);
  });
});
