import type { SymbolInfo } from '../types/chart';

type Loaded = Pick<
  SymbolInfo,
  'symbol' | 'digits' | 'point' | 'tick_size' | 'tick_value' | 'tick_value_profit' | 'tick_value_loss' | 'contract_size' | 'currency_profit'
>;

/**
 * A symbol's details from a candles response. The name and class stay only for the symbol they were
 * set for: a pane that opens on another symbol starts without them, not with the previous symbol's.
 */
export function symbolInfoFrom(known: SymbolInfo, res: Loaded): SymbolInfo {
  const same = known.symbol === res.symbol;
  return {
    symbol: res.symbol,
    description: same ? known.description : res.symbol,
    digits: res.digits,
    point: res.point,
    category: same ? known.category : 'Other',
    tick_size: res.tick_size ?? null,
    tick_value: res.tick_value ?? null,
    tick_value_profit: res.tick_value_profit ?? null,
    tick_value_loss: res.tick_value_loss ?? null,
    contract_size: res.contract_size ?? null,
    currency_profit: res.currency_profit ?? null,
  };
}
