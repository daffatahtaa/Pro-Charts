import { describe, expect, it } from 'vitest';
import type { SymbolInfo } from '../../types/chart';
import { symbolInfoFrom } from '../symbolInfo';

const gold: SymbolInfo = { symbol: 'XAUUSD', description: 'Gold vs US Dollar', digits: 2, point: 0.01, category: 'Metals' };

describe('symbolInfoFrom', () => {
  it('keeps the name and class for the same symbol', () => {
    const info = symbolInfoFrom(gold, { symbol: 'XAUUSD', digits: 3, point: 0.001, contract_size: 100 });
    expect(info).toMatchObject({ description: 'Gold vs US Dollar', category: 'Metals', digits: 3, point: 0.001, contract_size: 100 });
    expect(info.tick_size).toBeNull();
  });

  it('does not lend gold\'s name to another symbol', () => {
    const info = symbolInfoFrom(gold, { symbol: 'EURUSD', digits: 5, point: 0.00001 });
    expect(info).toMatchObject({ symbol: 'EURUSD', description: 'EURUSD', category: 'Other', digits: 5 });
  });
});
