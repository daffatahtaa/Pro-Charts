import { describe, expect, it } from 'vitest';
import {
  SECTION_PREFIX,
  addToSection,
  changeOf,
  classOfSection,
  flashDirection,
  moveToSection,
  nextFlag,
  nextSelection,
  sortRun,
  stepSymbol,
  visibleSymbols,
} from '../watchlist';

const run = (...names: string[]) => names.map((entry, idx) => ({ entry, idx }));
const quotes = {
  A: { bid: 10, change_pct: 1 },
  B: { bid: 200, change_pct: -2 },
  C: { bid: 3, change_pct: 5 },
};

describe('watchlist helpers', () => {
  it('opens the matching class from a class section and All from any other', () => {
    expect(classOfSection('OIL & GAS')).toBe('Oil & Gas');
    expect(classOfSection(' forex ')).toBe('Forex');
    expect(classOfSection('MY SETUPS')).toBe('All');
  });

  it('recovers the move in price units from the percentage', () => {
    expect(changeOf({ bid: 102, change_pct: 2 })).toBeCloseTo(2, 10);
    expect(changeOf({ bid: 98, change_pct: -2 })).toBeCloseTo(-2, 10);
  });

  it('sorts by a column in either direction and keeps symbols without a quote last', () => {
    const names = (r: { entry: string }[]) => r.map((x) => x.entry);
    expect(names(sortRun(run('A', 'B', 'C'), quotes, 'pct', -1))).toEqual(['C', 'A', 'B']);
    expect(names(sortRun(run('A', 'B', 'C'), quotes, 'last', 1))).toEqual(['C', 'A', 'B']);
    expect(names(sortRun(run('A', 'X', 'B'), quotes, 'last', -1))).toEqual(['B', 'A', 'X']);
    expect(names(sortRun(run('B', 'A'), quotes, null, -1))).toEqual(['B', 'A']);
  });

  it('cycles the flag colours and ends on none', () => {
    expect(nextFlag(undefined)).toBe('red');
    expect(nextFlag('red')).toBe('orange');
    expect(nextFlag('purple')).toBeUndefined();
  });

  it('adds a symbol at the end of its section, or of the list without one', () => {
    const list = ['###SECTION:A', 'x', '###SECTION:B', 'y'];
    expect(addToSection(list, 'n', '###SECTION:A')).toEqual(['###SECTION:A', 'x', 'n', '###SECTION:B', 'y']);
    expect(addToSection(list, 'n', '###SECTION:B')).toEqual([...list, 'n']);
    expect(addToSection(list, 'n', null)).toEqual([...list, 'n']);
    expect(addToSection(list, 'n', '###SECTION:GONE')).toEqual([...list, 'n']);
  });
});

describe('watchlist keyboard, selection and moving', () => {
  const FOREX = `${SECTION_PREFIX}FOREX`;
  const METALS = `${SECTION_PREFIX}METALS`;
  const items = [FOREX, 'EURUSD', 'GBPUSD', METALS, 'XAUUSD', 'XAGUSD'];
  const rows = items.map((entry) => ({ entry }));

  it('lists the symbols on screen and leaves out those in a folded section', () => {
    expect(visibleSymbols(rows, {})).toEqual(['EURUSD', 'GBPUSD', 'XAUUSD', 'XAGUSD']);
    expect(visibleSymbols(rows, { [FOREX]: true })).toEqual(['XAUUSD', 'XAGUSD']);
  });

  it('steps up and down the list, and stops at the ends', () => {
    const vis = ['EURUSD', 'GBPUSD', 'XAUUSD'];
    expect(stepSymbol(vis, 'EURUSD', 1)).toBe('GBPUSD');
    expect(stepSymbol(vis, 'XAUUSD', -1)).toBe('GBPUSD');
    expect(stepSymbol(vis, 'XAUUSD', 1)).toBeNull();
    expect(stepSymbol(vis, 'EURUSD', -1)).toBeNull();
    expect(stepSymbol(vis, 'USDJPY', 1)).toBe('EURUSD');
    expect(stepSymbol([], 'EURUSD', 1)).toBeNull();
  });

  it('selects one, toggles one, or takes a range from the anchor', () => {
    const vis = ['A', 'B', 'C', 'D', 'E'];
    expect(nextSelection(['A', 'B'], vis, 'D', 'A', 'plain')).toEqual(['D']);
    expect(nextSelection(['A'], vis, 'C', 'A', 'toggle')).toEqual(['A', 'C']);
    expect(nextSelection(['A', 'C'], vis, 'C', 'A', 'toggle')).toEqual(['A']);
    expect(nextSelection(['B'], vis, 'D', 'B', 'range')).toEqual(['B', 'C', 'D']);
    expect(nextSelection(['D'], vis, 'B', 'D', 'range')).toEqual(['B', 'C', 'D']);
    expect(nextSelection([], vis, 'C', null, 'range')).toEqual(['C']);
  });

  it('moves symbols to the end of another section, keeping the order they had', () => {
    expect(moveToSection(items, ['EURUSD', 'XAGUSD'], METALS)).toEqual([
      FOREX, 'GBPUSD', METALS, 'XAUUSD', 'EURUSD', 'XAGUSD',
    ]);
    expect(moveToSection(items, ['XAUUSD'], FOREX)).toEqual([
      FOREX, 'EURUSD', 'GBPUSD', 'XAUUSD', METALS, 'XAGUSD',
    ]);
  });

  it('says which way a price went, or nothing when it did not move', () => {
    expect(flashDirection(1.1, 1.2)).toBe('up');
    expect(flashDirection(1.2, 1.1)).toBe('down');
    expect(flashDirection(1.1, 1.1)).toBeNull();
    expect(flashDirection(undefined, 1.1)).toBeNull();
  });
});
