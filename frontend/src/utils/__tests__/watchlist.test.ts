import { describe, expect, it } from 'vitest';
import { addToSection, changeOf, classOfSection, nextFlag, sortRun } from '../watchlist';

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
