import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { run } from '../interpreter';
import type { Bar, ExecContext } from '../values';
import { CTX } from './helpers';

const T0 = Date.UTC(2024, 0, 1);
const bars = (rows: Array<[number, number, number, number]>): Bar[] =>
  rows.map(([open, high, low, close], i) => ({ time: T0 + i * 3600000, open, high, low, close, volume: 100 }));

// ten hourly bars: a climb to 105 on bar 5, a drop on bar 6, then a slide
const CLIMB = bars([
  [100, 101, 99, 100], [100, 102, 99, 101], [101, 103, 100, 102], [102, 104, 101, 103], [103, 105, 102, 104],
  [104, 106, 103, 105], [105, 106, 100, 101], [101, 102, 99, 100], [100, 101, 98, 99], [99, 100, 97, 98],
]);

const CTX2: ExecContext = { ...CTX, digits: 2, point: 0.01 };
const HEAD = '//@version=6\nstrategy("t", overlay=true, initial_capital=1000, default_qty_type=strategy.fixed, default_qty_value=1';
const strat = (body: string, args = '') => `${HEAD}${args})\n${body}`;
const go = (code: string, b: Bar[] = CLIMB, ctx: ExecContext = CTX2) => run(compileScript(code), b, ctx);

describe('placing orders from a script', () => {
  it('fills an entry at the next open and a close at the one after', () => {
    const r = go(strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nif bar_index == 5\n    strategy.close("L")'));
    expect(r.strategy!.trades).toHaveLength(1);
    expect(r.strategy!.trades[0]).toMatchObject({ direction: 'long', entryId: 'L', entryBar: 3, entryPrice: 102, exitBar: 6, exitPrice: 105, profit: 3, open: false });
    expect(r.strategy!.endEquity).toBeCloseTo(1003 - 0, 9);
    expect(r.orders.map((o) => [o.kind, o.bar, o.price])).toEqual([['entry', 3, 102], ['exit', 6, 105]]);
  });

  it('keeps a trade that has not been closed open and marks it to the last close', () => {
    const r = go(strat('if bar_index == 2\n    strategy.entry("L", strategy.long)'));
    const t = r.strategy!.trades[0];
    expect(t.open).toBe(true);
    expect(t.exitPrice).toBeNull();
    expect(t.profit).toBeCloseTo(98 - 102, 9);
    expect(r.strategy!.stats.all).toMatchObject({ totalClosed: 0, totalOpen: 1, netProfit: 0 });
    expect(r.strategy!.endEquity).toBe(996);
  });

  it('sends exit levels along and takes the first one the price reaches', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nif strategy.position_size > 0\n    strategy.exit("X", "L", stop=100.5, limit=106)');
    const r = go(code);
    // in at 102 on bar 3; bar 4 and 5 stay inside the levels, bar 5 high 106 reaches the target
    expect(r.strategy!.trades[0]).toMatchObject({ exitId: 'X', exitBar: 5, exitPrice: 106, profit: 4 });
  });

  it('takes exit levels in ticks from the entry price', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nstrategy.exit("X", "L", profit=300, loss=150)');
    const t = go(code).strategy!.trades[0];
    // 300 ticks of 0.01 are 3.00 above 102
    expect(t).toMatchObject({ exitId: 'X', exitPrice: 105 });
  });

  it('reverses with an entry in the other direction and lists both trades', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nif bar_index == 5\n    strategy.entry("S", strategy.short)');
    const r = go(code);
    expect(r.strategy!.trades.map((t) => [t.direction, t.entryId, t.exitId, t.open])).toEqual([['long', 'L', 'S', false], ['short', 'S', '', true]]);
    expect(r.strategy!.stats.long.totalClosed).toBe(1);
    expect(r.strategy!.stats.short).toMatchObject({ totalOpen: 1, totalClosed: 0 });
  });

  it('turns an order away when it is not the direction allowed', () => {
    const code = strat('strategy.risk.allow_entry_in(strategy.direction.long)\nif bar_index == 2\n    strategy.entry("S", strategy.short)');
    const r = go(code);
    expect(r.strategy!.trades).toHaveLength(0);
    expect(r.strategy!.notices.join(' ')).toMatch(/not allowed in that direction/);
  });

  it('does nothing for an order whose when argument is false (versions 1 to 5)', () => {
    const code = '//@version=5\nstrategy("t", initial_capital=1000)\nstrategy.entry("L", strategy.long, when=bar_index == 3)\nstrategy.close("L", when=bar_index == 5)';
    const r = go(code);
    expect(r.strategy!.trades).toHaveLength(1);
    expect(r.strategy!.trades[0]).toMatchObject({ entryBar: 4, exitBar: 6 });
  });

  it('cancels an order that has not filled', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long, limit=90)\nif bar_index == 4\n    strategy.cancel("L")');
    expect(go(code).strategy!.trades).toHaveLength(0);
    const kept = strat('if bar_index == 2\n    strategy.entry("L", strategy.long, limit=98.5)');
    expect(go(kept).strategy!.trades[0]).toMatchObject({ entryBar: 8, entryPrice: 98.5 });
  });

  it('fills market orders at the close of their bar with process_orders_on_close', () => {
    const r = go(strat('if bar_index == 2\n    strategy.entry("L", strategy.long)', ', process_orders_on_close=true'));
    expect(r.strategy!.trades[0]).toMatchObject({ entryBar: 2, entryPrice: 102 });
  });

  it('only lets a strategy place orders', () => {
    expect(() => compileScript('//@version=6\nindicator("t")\nstrategy.entry("L", strategy.long)')).toThrow(/strategy\.entry\(\) can only be used in a script declared with strategy\(\)/);
    expect(() => compileScript('//@version=6\nindicator("t")\nplot(strategy.position_size)')).not.toThrow();
  });

  it('reads the broker once per run even when it asks other timeframes', () => {
    const code = strat('x = request.security(syminfo.tickerid, "120", close)\nif bar_index == 2\n    strategy.entry("L", strategy.long)\nplot(x)');
    expect(go(code).strategy!.trades).toHaveLength(1);
  });
});

describe('the position and the account in a script', () => {
  const plots = (code: string, b = CLIMB) => go(code, b).plots.map((p) => Array.from(p.values));

  it('shows the position size, its average price and its entry name', () => {
    const [size, avg] = plots(strat('if bar_index == 2\n    strategy.entry("L", strategy.long, qty=2)\nif bar_index == 6\n    strategy.close_all()\nplot(strategy.position_size)\nplot(strategy.position_avg_price)'));
    expect(size).toEqual([0, 0, 0, 2, 2, 2, 2, 0, 0, 0]);
    expect(avg.slice(3, 7)).toEqual([102, 102, 102, 102]);
    expect(avg[2]).toBeNaN();
    expect(avg[7]).toBeNaN();
  });

  it('shows the equity marked to the close of the bar the script is on', () => {
    const [equity, open, net] = plots(strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nif bar_index == 5\n    strategy.close("L")\nplot(strategy.equity)\nplot(strategy.openprofit)\nplot(strategy.netprofit)'));
    expect(equity.slice(0, 8)).toEqual([1000, 1000, 1000, 1001, 1002, 1003, 1003, 1003]);
    expect(open.slice(2, 7)).toEqual([0, 1, 2, 3, 0]);
    expect(net.slice(5, 8)).toEqual([0, 3, 3]);
  });

  it('counts trades and tells wins from losses', () => {
    const code = strat('if bar_index == 1\n    strategy.entry("A", strategy.long)\nif bar_index == 3\n    strategy.close("A")\nif bar_index == 5\n    strategy.entry("B", strategy.long)\nif bar_index == 7\n    strategy.close("B")\nplot(strategy.closedtrades)\nplot(strategy.wintrades)\nplot(strategy.losstrades)\nplot(strategy.grossprofit)\nplot(strategy.grossloss)\nplot(strategy.avg_trade)');
    const [closed, wins, losses, gp, gl, avg] = plots(code);
    expect(closed[9]).toBe(2);
    expect(wins[9]).toBe(1);
    expect(losses[9]).toBe(1);
    expect(gp[9]).toBe(2); // A: in at 101 (bar 2 open), out at 103 (bar 4 open)
    expect(gl[9]).toBe(5); // B: in at 105 (bar 6 open), out at 100 (bar 8 open): a loss is a positive number here
    expect(avg[9]).toBe(-1.5);
  });

  it('gives each trade by number', () => {
    const code = strat('if bar_index == 1\n    strategy.entry("A", strategy.long, qty=2)\nif bar_index == 3\n    strategy.close("A")\nif bar_index == 5\n    strategy.entry("B", strategy.short)\nplot(strategy.closedtrades.profit(0))\nplot(strategy.closedtrades.entry_price(0))\nplot(strategy.closedtrades.exit_price(0))\nplot(strategy.closedtrades.size(0))\nplot(strategy.opentrades.size(0))\nplot(strategy.opentrades.profit(0))\nplot(strategy.closedtrades.profit(5))');
    const [profit, entry, exit, size, openSize, openProfit, none] = plots(code);
    expect([profit[9], entry[9], exit[9], size[9]]).toEqual([4, 101, 103, 2]);
    expect(openSize[9]).toBe(-1);
    expect(openProfit[9]).toBe(105 - 98);
    expect(none[9]).toBeNaN();
  });

  it('can be told apart from its own earlier value', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long)\nplot(strategy.position_size[1])');
    const [prev] = plots(code);
    expect(prev.slice(2, 6)).toEqual([0, 0, 1, 1]); // the order fills on bar 3, which sees 0 behind it
  });

  it('knows how big an order is when it does not say', () => {
    const code = strat('plot(strategy.default_entry_qty(50))', ', default_qty_type=strategy.percent_of_equity, default_qty_value=10');
    expect(plots(code)[0][5]).toBeCloseTo(2, 6); // 10% of 1000 at a price of 50
  });
});

describe('what a strategy reports', () => {
  it('counts the costs it declared', () => {
    const code = strat('if bar_index == 2\n    strategy.entry("L", strategy.long, qty=10)\nif bar_index == 5\n    strategy.close("L")', ', commission_type=strategy.commission.percent, commission_value=0.1, slippage=10');
    const t = go(code).strategy!.trades[0];
    // slippage of 10 ticks of 0.01 against the trader: bought 0.10 higher, sold 0.10 lower
    expect(t.entryPrice).toBeCloseTo(102.1, 9);
    expect(t.exitPrice).toBeCloseTo(104.9, 9);
    expect(t.commission).toBeCloseTo(10 * 102.1 * 0.001 + 10 * 104.9 * 0.001, 9);
    expect(t.profit).toBeCloseTo(10 * (104.9 - 102.1) - t.commission, 9);
  });

  it('carries the declaration into the report', () => {
    const r = go(strat('', ', currency=currency.EUR, initial_capital=2500')).strategy!;
    expect(r).toMatchObject({ title: 't', currency: 'EUR', initialCapital: 2500, endEquity: 2500 });
    expect(r.equity).toHaveLength(CLIMB.length);
    expect(r.equity[0]).toEqual({ time: T0 / 1000, equity: 2500, drawdown: 0 });
  });

  it('measures the buy and hold return from the first open to the last close', () => {
    const r = go(strat('')).strategy!;
    expect(r.buyHoldReturn).toBeCloseTo(1000 * (98 / 100 - 1), 9);
    expect(r.buyHoldReturnPct).toBeCloseTo(-2, 9);
  });

  it('puts figures that cannot be worked out as null, and losses as negative numbers', () => {
    const code = strat('if bar_index == 1\n    strategy.entry("A", strategy.long)\nif bar_index == 3\n    strategy.close("A")\nif bar_index == 5\n    strategy.entry("B", strategy.long)\nif bar_index == 7\n    strategy.close("B")');
    const all = go(code).strategy!.stats.all;
    expect(all).toMatchObject({ grossProfit: 2, grossLoss: -5, netProfit: -3, winners: 1, losers: 1, totalClosed: 2, percentProfitable: 50, largestWin: 2, largestLoss: -5, avgWin: 2, avgLoss: -5 });
    expect(all.profitFactor).toBeCloseTo(0.4, 12);
    expect(all.ratioAvgWinLoss).toBeCloseTo(0.4, 12);
    const none = go(strat('')).strategy!.stats.all;
    expect(none).toMatchObject({ totalClosed: 0, profitFactor: null, percentProfitable: null, avgTrade: null, avgWin: null, largestLoss: null, netProfitPct: null });
    expect(go(strat('')).strategy!.sharpe).toBeNull();
  });

  it('lists the trades in the order they were entered, with a running total of closed profit', () => {
    const code = strat('if bar_index == 1\n    strategy.entry("A", strategy.long)\nif bar_index == 3\n    strategy.close("A")\nif bar_index == 4\n    strategy.entry("B", strategy.long)\nif bar_index == 6\n    strategy.close("B")');
    const trades = go(code).strategy!.trades;
    expect(trades.map((t) => [t.id, t.entryId, t.cumProfit])).toEqual([[1, 'A', 2], [2, 'B', 2 + (101 - 104)]]);
    expect(trades[0].entryTime).toBe((T0 + 2 * 3600000) / 1000);
  });

  it('tells what it cannot simulate', () => {
    const r = go(strat('', ', calc_on_order_fills=true, use_bar_magnifier=true')).strategy!;
    expect(r.notices.join(' ')).toMatch(/calc_on_order_fills/);
    expect(r.notices.join(' ')).toMatch(/use_bar_magnifier/);
    const risk = go(strat('strategy.risk.max_drawdown(10, strategy.percent_of_equity)'));
    expect(risk.warnings.join(' ')).toMatch(/strategy\.risk\.max_drawdown\(\) is not simulated/);
  });

  it('draws the fills on the chart and explains a strategy that never orders', () => {
    const r = go(strat('if bar_index == 2\n    strategy.entry("L", strategy.long)'));
    expect(r.explain).toEqual([]);
    expect(r.orders).toHaveLength(1);
    expect(go(strat('')).explain[0]).toMatch(/placed no orders/);
  });

  describe('declared without the settings that the version of the language fills in', () => {
    const entry = 'if bar_index == 2\n    strategy.entry("L", strategy.long)';
    const first = (version: number, args = '') => go(`//@version=${version}\nstrategy("t"${args})\n${entry}`).strategy!;

    it.each([
      [3, 1_000_000, 1], [4, 100_000, 1], [5, 1_000_000, 1], [6, 100_000, 100_000 / 102],
    ])('v%i starts with %i and sizes the first entry as %d', (version, capital, qty) => {
      const r = first(version);
      expect(r.initialCapital).toBe(capital);
      expect(r.trades[0].qty).toBeCloseTo(qty, 4);
    });

    it('lets the script say otherwise', () => {
      const r = first(6, ', initial_capital=5000, default_qty_type=strategy.fixed, default_qty_value=3');
      expect([r.initialCapital, r.trades[0].qty]).toEqual([5000, 3]);
    });
  });

  describe('close_entries_rule', () => {
    const code = (rule: string) => `//@version=6\nstrategy("t", pyramiding=2, default_qty_type=strategy.fixed, default_qty_value=1${rule})\nif bar_index == 1\n    strategy.entry("A", strategy.long, qty=5)\nif bar_index == 2\n    strategy.entry("B", strategy.long, qty=10)\nif bar_index == 4\n    strategy.close("B")\nplot(strategy.position_size)`;
    const sizeAfter = (rule: string) => plotsOf(code(rule))[0][5];
    const plotsOf = (src: string) => run(compileScript(src), CLIMB, CTX2).plots.map((p) => Array.from(p.values) as number[]);

    it('closes the oldest trades first by default and the ones of the entry with ANY', () => {
      expect(sizeAfter('')).toBe(5);
      expect(go(code('')).strategy!.trades.filter((t) => !t.open).map((t) => [t.entryId, t.qty])).toEqual([['A', 5], ['B', 5]]);
      expect(go(code(', close_entries_rule="FIFO"')).strategy!.trades.filter((t) => !t.open).map((t) => t.entryId)).toEqual(['A', 'B']);
      expect(go(code(', close_entries_rule="ANY"')).strategy!.trades.filter((t) => !t.open).map((t) => [t.entryId, t.qty])).toEqual([['B', 10]]);
    });
  });

  describe('margin', () => {
    const notices = (version: number, args: string) => go(`//@version=${version}\nstrategy("t"${args})\nplot(close)`).strategy!.notices.join(' ');

    it('is only mentioned when the script asks for it', () => {
      for (const v of [4, 5, 6]) expect(notices(v, '')).not.toMatch(/Margin/);
      expect(notices(5, ', margin_long=0, margin_short=0')).not.toMatch(/Margin/);
      expect(notices(5, ', margin_long=50')).toMatch(/Margin is not simulated/);
      expect(notices(6, ', margin_short=100')).toMatch(/Margin is not simulated/);
    });
  });

  describe('funds', () => {
    const stacked = (version: number, args: string) =>
      go(`//@version=${version}\nstrategy("t", pyramiding=2${args})\nif bar_index == 1\n    strategy.entry("A", strategy.long)\nif bar_index == 2\n    strategy.entry("B", strategy.long)\nplot(close)`).strategy!.notices.join(' ');
    const ALL = ', default_qty_type=strategy.percent_of_equity, default_qty_value=100';

    it('says when version 6 takes a position beyond the funds of its default margin', () => {
      expect(stacked(6, '')).toMatch(/beyond the funds/);
      expect(stacked(6, ', margin_long=0')).not.toMatch(/beyond the funds/);
      expect(stacked(6, ', default_qty_value=40')).not.toMatch(/beyond the funds/);
    });

    it('does so before version 6 only where the script sets a margin', () => {
      expect(stacked(5, ALL)).not.toMatch(/beyond the funds/);
      expect(stacked(5, `${ALL}, margin_long=100`)).toMatch(/beyond the funds/);
    });
  });

  it('has no report for an indicator', () => {
    const r = run(compileScript('//@version=6\nindicator("t")\nplot(close)'), CLIMB, CTX2);
    expect(r.strategy).toBeNull();
    expect(r.orders).toEqual([]);
  });
});
