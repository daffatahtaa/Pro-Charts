// strategy.*: the declaration, the order functions, the position and the account as the script sees them, and the
// lists of closed and open trades. The work is done by the Broker (strategyBroker.ts); this connects it to scripts.

import type { CallCtx, Impl, VarSpec } from './builtins';
import { Broker, defaultConfig } from './strategyBroker';
import type { CommissionType, ExitSpec, OcaType, QtyType, Trade } from './strategyBroker';
import { NA, PineError, Rt } from './values';

type Def = (name: string, params: string | string[] | null, impl: Impl, opts?: object) => void;
type DefVar = (name: string, get: VarSpec['get'], opts?: Partial<VarSpec>) => void;

export interface StrategyHost {
  mintick: (rt: Rt) => number;
  currency: (rt: Rt) => string;
}

const DECLARATION = 'title,shorttitle,overlay,format,precision,scale,pyramiding,calc_on_order_fills,calc_on_every_tick,max_bars_back,backtest_fill_limits_assumption,default_qty_type,default_qty_value,initial_capital,currency,slippage,commission_type,commission_value,process_orders_on_close,close_entries_rule,margin_long,margin_short,explicit_plot_zorder,max_lines_count,max_labels_count,max_boxes_count,risk_free_rate,use_bar_magnifier,fill_orders_on_standard_ohlc,max_polylines_count,dynamic_requests,behind_chart,calc_bars_count,calc_on_every_history_tick';
const ORDER = 'id,direction,qty,limit,stop,oca_name,oca_type,comment,alert_message,disable_alert,when';
const EXIT = 'id,from_entry,qty,qty_percent,profit,limit,loss,stop,trail_price,trail_points,trail_offset,oca_name,comment,comment_profit,comment_loss,comment_trailing,alert_message,alert_profit,alert_loss,alert_trailing,disable_alert,when';

const num = (v: any): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: any): string => (typeof v === 'string' ? v : '');
/** a `when=` argument of the older versions: a false condition means the call does nothing */
const skipped = (v: any): boolean => v !== undefined && !(typeof v === 'number' ? v !== 0 && v === v : Boolean(v));

/** the direction of an order: `strategy.long` and `strategy.short`, or the true and false that versions 1 to 3 took */
function sideOf(v: any, fn: string, c: CallCtx): 1 | -1 {
  if (v === 'long' || v === true || v === 1) return 1;
  if (v === 'short' || v === false || v === 0) return -1;
  throw new PineError(`${fn}() needs strategy.long or strategy.short as its direction`, c.rt.line);
}

const pick = <T extends string>(v: any, allowed: readonly T[], fallback: T): T => (allowed.includes(v) ? v : fallback);

/** the broker of the run; a run that only collects other timeframes has none and the call does nothing */
function brokerOf(c: CallCtx, fn: string): Broker | null {
  const b = c.rt.broker;
  if (b) return b;
  if (c.rt.collecting) return null;
  throw new PineError(`${fn}() can only be used in a script declared with strategy(), not indicator()`, c.rt.line);
}

/** things that are accepted but have no effect here, said once in the script's warnings and in the tester's notices */
function notSimulated(c: CallCtx, b: Broker | null, what: string): void {
  b?.notice(`${what} is not simulated.`);
  c.rt.warn(`${what} is not simulated; it has no effect here.`, c.rt.line);
}

export function registerStrategy(def: Def, defVar: DefVar, host: StrategyHost): void {
  // ------------------------------------------------------------------ declaration
  def('strategy', DECLARATION, (a, c) => {
    const b = c.rt.broker;
    if (!b) return undefined;
    const at = (name: string) => a[DECLARATION.split(',').indexOf(name)];
    const d = defaultConfig(c.rt.rules.version);
    const capital = num(at('initial_capital'));
    const currency = text(at('currency'));
    b.configure({
      title: text(at('title')),
      initialCapital: capital !== undefined && capital >= 0 ? capital : d.initialCapital,
      currency: currency && currency !== 'NONE' ? currency : host.currency(c.rt),
      pyramiding: Math.max(0, Math.trunc(num(at('pyramiding')) ?? d.pyramiding)),
      qtyType: pick<QtyType>(at('default_qty_type'), ['fixed', 'cash', 'percent_of_equity'], d.qtyType),
      qtyValue: num(at('default_qty_value')) ?? d.qtyValue,
      commissionType: pick<CommissionType>(at('commission_type'), ['percent', 'cash_per_order', 'cash_per_contract'], d.commissionType),
      commissionValue: num(at('commission_value')) ?? 0,
      slippage: Math.max(0, num(at('slippage')) ?? 0),
      mintick: host.mintick(c.rt),
      processOnClose: at('process_orders_on_close') === true,
      riskFreeRate: num(at('risk_free_rate')) ?? d.riskFreeRate,
      closeRule: pick<'FIFO' | 'ANY'>(at('close_entries_rule'), ['FIFO', 'ANY'], d.closeRule),
      nearestExitLevel: d.nearestExitLevel,
      marginLong: Math.max(0, num(at('margin_long')) ?? d.marginLong),
      marginShort: Math.max(0, num(at('margin_short')) ?? d.marginShort),
    });
    if (at('calc_on_order_fills') === true) b.notice('calc_on_order_fills is not simulated: the script runs once per bar, after the fills of the bar.');
    if (at('use_bar_magnifier') === true) b.notice('use_bar_magnifier is not simulated: orders fill along the price path of each bar of the chart.');
    if ((num(at('backtest_fill_limits_assumption')) ?? 0) > 0) b.notice('backtest_fill_limits_assumption is not simulated: limit orders fill as soon as the price touches them.');
    if ((num(at('margin_long')) ?? 0) > 0 || (num(at('margin_short')) ?? 0) > 0) b.notice('Margin is not simulated: no order is refused for lack of funds and no position is liquidated.');
    return undefined;
  });

  // ------------------------------------------------------------------ orders
  const entryLike = (kind: 'entry' | 'order'): Impl => (a, c) => {
    const fn = `strategy.${kind}`;
    const b = brokerOf(c, fn);
    if (!b || skipped(a[10])) return undefined;
    const id = text(a[0]);
    const side = sideOf(a[1], fn, c);
    const spec = { qty: num(a[2]), limit: num(a[3]), stop: num(a[4]), oca: text(a[5]), ocaType: pick<OcaType>(a[6], ['none', 'cancel', 'reduce'], 'none'), comment: text(a[7]), alertMessage: text(a[8]) };
    if (kind === 'entry') b.entry(id, side, spec);
    else b.order(id, side, spec);
    return undefined;
  };
  def('strategy.entry', ORDER, entryLike('entry'));
  def('strategy.order', ORDER, entryLike('order'));

  def('strategy.exit', EXIT, (a, c) => {
    const b = brokerOf(c, 'strategy.exit');
    if (!b || skipped(a[21])) return undefined;
    const spec: ExitSpec = {
      qty: num(a[2]), qtyPct: num(a[3]), profit: num(a[4]), limit: num(a[5]), loss: num(a[6]), stop: num(a[7]),
      trailPrice: num(a[8]), trailPoints: num(a[9]), trailOffset: num(a[10]),
      comment: text(a[12]), commentProfit: text(a[13]), commentLoss: text(a[14]), commentTrailing: text(a[15]),
    };
    b.exit(text(a[0]), text(a[1]), spec);
    return undefined;
  });

  def('strategy.close', 'id,comment,qty,qty_percent,alert_message,immediately,disable_alert,when', (a, c) => {
    const b = brokerOf(c, 'strategy.close');
    if (!b || skipped(a[7])) return undefined;
    b.close(text(a[0]), { comment: text(a[1]), qty: num(a[2]), qtyPct: num(a[3]), alertMessage: text(a[4]), immediately: a[5] === true });
    return undefined;
  });
  def('strategy.close_all', 'comment,alert_message,immediately,disable_alert,when', (a, c) => {
    const b = brokerOf(c, 'strategy.close_all');
    if (!b || skipped(a[4])) return undefined;
    b.closeAll({ comment: text(a[0]), alertMessage: text(a[1]), immediately: a[2] === true });
    return undefined;
  });
  def('strategy.cancel', 'id,when', (a, c) => {
    const b = brokerOf(c, 'strategy.cancel');
    if (b && !skipped(a[1])) b.cancel(text(a[0]));
    return undefined;
  });
  def('strategy.cancel_all', 'when', (a, c) => {
    const b = brokerOf(c, 'strategy.cancel_all');
    if (b && !skipped(a[0])) b.cancelAll();
    return undefined;
  });

  // ------------------------------------------------------------------ risk rules
  def('strategy.risk.allow_entry_in', 'value', (a, c) => {
    brokerOf(c, 'strategy.risk.allow_entry_in')?.allowEntryIn(pick(a[0], ['all', 'long', 'short'] as const, 'all'));
    return undefined;
  });
  def('strategy.risk.max_position_size', 'contracts', (a, c) => {
    const n = num(a[0]);
    if (n !== undefined && n >= 0) brokerOf(c, 'strategy.risk.max_position_size')?.limitPosition(n);
    return undefined;
  });
  for (const name of ['max_drawdown', 'max_cons_loss_days', 'max_intraday_filled_orders', 'max_intraday_loss']) {
    def(`strategy.risk.${name}`, null, (_a, c) => {
      notSimulated(c, brokerOf(c, `strategy.risk.${name}`), `strategy.risk.${name}()`);
      return undefined;
    });
  }

  // ------------------------------------------------------------------ the constants that are variables to the checker
  const word = (name: string, value: string) => defVar(name, () => value);
  for (const [name, value] of [
    ['commission.percent', 'percent'], ['commission.cash_per_order', 'cash_per_order'], ['commission.cash_per_contract', 'cash_per_contract'],
    ['direction.all', 'all'], ['direction.long', 'long'], ['direction.short', 'short'],
    ['oca.none', 'none'], ['oca.cancel', 'cancel'], ['oca.reduce', 'reduce'],
  ]) word(`strategy.${name}`, value);

  // ------------------------------------------------------------------ the position and the account
  /** the price the account is marked to while the script runs on a bar: that bar's close */
  const mark = (rt: Rt) => rt.bars[rt.bar]?.close ?? NA;
  const v = (name: string, get: (b: Broker, rt: Rt) => any) => defVar(name, (rt) => (rt.broker ? get(rt.broker, rt) : NA));
  const finite = (x: number) => (Number.isFinite(x) ? x : NA);
  const closedPct = (b: Broker, which: 'all' | 'win' | 'loss'): number => {
    const rows = b.s.closed.filter((t) => (which === 'all' ? true : which === 'win' ? t.profit > 0 : t.profit < 0));
    if (!rows.length) return NA;
    return rows.reduce((n, t) => n + (t.profit / (t.entryPrice * t.qty * b.cfg.pointValue)) * 100, 0) / rows.length;
  };

  v('strategy.position_size', (b) => b.positionSize);
  v('strategy.position_avg_price', (b) => finite(b.positionAvgPrice));
  v('strategy.position_entry_name', (b) => (b.s.trades.length ? b.positionEntryName : NA));
  v('strategy.equity', (b, rt) => b.equity(mark(rt)));
  v('strategy.initial_capital', (b) => b.cfg.initialCapital);
  v('strategy.account_currency', (b) => b.cfg.currency);
  v('strategy.netprofit', (b) => b.s.closedProfit);
  v('strategy.netprofit_percent', (b) => (b.s.closedProfit / b.cfg.initialCapital) * 100);
  v('strategy.openprofit', (b, rt) => b.openProfit(mark(rt)));
  v('strategy.openprofit_percent', (b, rt) => (b.openProfit(mark(rt)) / b.cfg.initialCapital) * 100);
  v('strategy.grossprofit', (b) => b.s.grossProfit);
  v('strategy.grossprofit_percent', (b) => (b.s.grossProfit / b.cfg.initialCapital) * 100);
  v('strategy.grossloss', (b) => b.s.grossLoss);
  v('strategy.grossloss_percent', (b) => (b.s.grossLoss / b.cfg.initialCapital) * 100);
  v('strategy.closedtrades', (b) => b.s.closed.length);
  v('strategy.closedtrades.first_index', () => 0);
  v('strategy.opentrades', (b) => b.s.trades.length);
  v('strategy.opentrades.capital_held', (b) => b.s.trades.reduce((n, t) => n + t.qty * t.entryPrice * b.cfg.pointValue, 0));
  for (const name of ['wintrades', 'winning_trades']) v(`strategy.${name}`, (b) => b.s.wins);
  for (const name of ['losstrades', 'losing_trades']) v(`strategy.${name}`, (b) => b.s.losses);
  v('strategy.eventrades', (b) => b.s.even);
  v('strategy.max_drawdown', (b) => b.s.maxDrawdown);
  v('strategy.max_drawdown_percent', (b) => b.s.maxDrawdownPct);
  v('strategy.max_runup', (b) => b.s.maxRunup);
  v('strategy.max_runup_percent', (b) => b.s.maxRunupPct);
  v('strategy.max_contracts_held_all', (b) => b.s.maxAll);
  v('strategy.max_contracts_held_long', (b) => b.s.maxLong);
  v('strategy.max_contracts_held_short', (b) => b.s.maxShort);
  v('strategy.margin_liquidation_price', () => NA);
  v('strategy.avg_trade', (b) => (b.s.closed.length ? b.s.closedProfit / b.s.closed.length : NA));
  v('strategy.avg_trade_percent', (b) => closedPct(b, 'all'));
  v('strategy.avg_winning_trade', (b) => (b.s.wins ? b.s.grossProfit / b.s.wins : NA));
  v('strategy.avg_winning_trade_percent', (b) => closedPct(b, 'win'));
  v('strategy.avg_losing_trade', (b) => (b.s.losses ? b.s.grossLoss / b.s.losses : NA));
  v('strategy.avg_losing_trade_percent', (b) => closedPct(b, 'loss'));
  v('strategy.default_entry_qty', (b, rt) => b.defaultQty(mark(rt)));

  def('strategy.default_entry_qty', 'fill_price', (a, c) => {
    const b = c.rt.broker;
    return b ? b.defaultQty(num(a[0]) ?? mark(c.rt)) : NA;
  });
  def('strategy.convert_to_account', 'value', (a) => a[0]);
  def('strategy.convert_to_symbol', 'value', (a) => a[0]);

  // ------------------------------------------------------------------ the trades, by number: 0 is the oldest
  type Field = (t: Trade, b: Broker, open: boolean, px: number) => any;
  const money = (t: Trade, b: Broker, open: boolean, px: number) => (open ? (t.dir === 'long' ? 1 : -1) * (px - t.entryPrice) * t.qty * b.cfg.pointValue - t.entryCommission : t.profit);
  const value = (t: Trade, b: Broker) => t.entryPrice * t.qty * b.cfg.pointValue;
  const fields: Record<string, Field> = {
    commission: (t, _b, open) => (open ? t.entryCommission : t.commission),
    entry_bar_index: (t) => t.entryBar,
    entry_comment: (t) => t.entryComment,
    entry_id: (t) => t.entryId,
    entry_price: (t) => t.entryPrice,
    entry_time: (t) => t.entryTime,
    max_drawdown: (t, b) => -t.adv * t.qty * b.cfg.pointValue,
    max_drawdown_percent: (t, b) => (-t.adv * t.qty * b.cfg.pointValue / value(t, b)) * 100,
    max_runup: (t, b) => t.fav * t.qty * b.cfg.pointValue,
    max_runup_percent: (t, b) => (t.fav * t.qty * b.cfg.pointValue / value(t, b)) * 100,
    profit: money,
    profit_percent: (t, b, open, px) => (money(t, b, open, px) / value(t, b)) * 100,
    size: (t) => (t.dir === 'long' ? 1 : -1) * t.qty,
  };
  const closedOnly: Record<string, Field> = {
    exit_bar_index: (t) => t.exitBar ?? NA,
    exit_comment: (t) => t.exitComment,
    exit_id: (t) => t.exitId,
    exit_price: (t) => t.exitPrice ?? NA,
    exit_time: (t) => t.exitTime ?? NA,
  };
  for (const [which, open] of [['closedtrades', false], ['opentrades', true]] as const) {
    for (const [name, get] of Object.entries(open ? fields : { ...fields, ...closedOnly })) {
      def(`strategy.${which}.${name}`, 'trade_num', (a, c) => {
        const b = c.rt.broker;
        const n = num(a[0]);
        if (!b || n === undefined) return NA;
        const t = (open ? b.s.trades : b.s.closed)[Math.trunc(n)];
        return t ? get(t, b, open, mark(c.rt)) : NA;
      });
    }
  }
}
