import { describe, expect, it } from 'vitest';
import { describeModify, describeOrder } from '../orderSummary';

describe('describeOrder', () => {
  it('names side, size, symbol and a market fill', () => {
    const r = describeOrder({ symbol: 'EURUSD', side: 'BUY', order_mode: 'MARKET', volume: 0.1 });
    expect(r.title).toBe('Buy EURUSD');
    expect(r.message).toBe('Buy 0.1 lot EURUSD at market');
    expect(r.confirmLabel).toBe('Buy');
    expect(r.tone).toBe('buy');
  });

  it('shows the pending price and the protective levels', () => {
    const r = describeOrder({
      symbol: 'XAUUSD',
      side: 'SELL',
      order_mode: 'PENDING',
      entry_price: 2650.5,
      volume: 0.05,
      sl: 2660,
      tp: 2640,
    });
    expect(r.message).toBe('Sell 0.05 lot XAUUSD pending at 2650.5\nSL 2660 · TP 2640');
    expect(r.tone).toBe('sell');
  });

  it('describes a risk-based size', () => {
    const r = describeOrder({ symbol: 'EURUSD', side: 'BUY', order_mode: 'MARKET', risk_pct: 1 });
    expect(r.message).toBe('Buy risking 1% EURUSD at market');
  });
});

describe('describeModify', () => {
  it('lists the new levels and says "none" for a removed one', () => {
    const r = describeModify({ ticket: 7, symbol: 'EURUSD', isPending: false, sl: 1.08, tp: 0 });
    expect(r.message).toBe('EURUSD #7: SL 1.08 · TP none');
    expect(r.tone).toBe('neutral');
  });

  it('includes the entry only for a pending order', () => {
    const r = describeModify({ ticket: 9, symbol: 'EURUSD', isPending: true, entry: 1.09, sl: 1.08, tp: 1.1 });
    expect(r.message).toBe('EURUSD #9: Entry 1.09 · SL 1.08 · TP 1.1');
  });
});
