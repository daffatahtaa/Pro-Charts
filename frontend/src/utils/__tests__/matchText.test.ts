import { describe, expect, it } from 'vitest';
import { highlightParts, matchRank, matchRanges, rankBy } from '../matchText';

describe('matchRanges', () => {
  it('finds each word and merges what touches', () => {
    expect(matchRanges('Relative Strength Index', 'strength rel')).toEqual([[0, 3], [9, 17]]);
    expect(matchRanges('Moving Average', 'mov ing')).toEqual([[0, 6]]);
  });
  it('is null when a word is missing, and empty for an empty query', () => {
    expect(matchRanges('EURUSD', 'eur gbp')).toBeNull();
    expect(matchRanges('EURUSD', '  ')).toEqual([]);
  });
});

describe('highlightParts', () => {
  it('marks the hit runs', () => {
    expect(highlightParts('XAUUSD', 'au')).toEqual([
      { text: 'X', hit: false },
      { text: 'AU', hit: true },
      { text: 'USD', hit: false },
    ]);
  });
  it('returns the text whole when nothing is hit', () => {
    expect(highlightParts('XAUUSD', 'zzz')).toEqual([{ text: 'XAUUSD', hit: false }]);
    expect(highlightParts('XAUUSD', '')).toEqual([{ text: 'XAUUSD', hit: false }]);
  });
});

describe('matchRank', () => {
  it('orders the same, prefix, word start and contains', () => {
    expect(matchRank('RSI', 'rsi')).toBe(0);
    expect(matchRank('RSI divergence', 'rsi')).toBe(1);
    expect(matchRank('Connors RSI', 'rsi')).toBe(2);
    expect(matchRank('Universal', 'rsi')).toBeNull();
    expect(matchRank('Bursting', 'rsi')).toBeNull();
    expect(matchRank('Bursts', 'urs')).toBe(3);
  });
});

describe('rankBy', () => {
  const names = ['Connors RSI', 'RSI', 'Stoch RSI', 'RSI divergence', 'MACD'];
  it('puts the best fits first, keeps the order among equals and drops misses', () => {
    expect(rankBy(names, 'rsi', (n) => n)).toEqual(['RSI', 'RSI divergence', 'Connors RSI', 'Stoch RSI']);
  });
  it('honours the limit', () => {
    expect(rankBy(names, 'rsi', (n) => n, 2)).toEqual(['RSI', 'RSI divergence']);
  });
});
