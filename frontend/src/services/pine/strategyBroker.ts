// Broker emulator behind strategy.*: it keeps the orders a strategy places, fills them against the candles and
// keeps the trades, the position and the account. It knows nothing about scripts, so it can be tested on plain
// bars; strategy.ts connects it to the script and strategyReport.ts turns what it kept into a report.
//
// How a bar is treated. Orders the script places while it runs on bar N are sent when the bar closes and are
// filled during bar N+1: market orders at its open, limit and stop orders when its price path reaches them
// (a level that is already passed at the open is filled at the open). A candle has no inner ticks, so the path
// is assumed to go open - high - low - close when the high is the nearer of the two extremes to the open and
// open - low - high - close otherwise; every fill is placed on that path, in order, and the orders still open
// are looked at again after each one (an entry that fills in the middle of the bar can be stopped out on the
// same bar). With process_orders_on_close the market orders are filled at the close of the bar that placed them.

import type { Bar } from './values';
import type { PineVer } from './versions';

export type Dir = 'long' | 'short';
export type QtyType = 'fixed' | 'cash' | 'percent_of_equity';
export type CommissionType = 'percent' | 'cash_per_order' | 'cash_per_contract';
export type OcaType = 'none' | 'cancel' | 'reduce';

export interface BrokerConfig {
  title: string;
  currency: string;
  initialCapital: number;
  /** most entries open in one direction; 0 and 1 both allow one */
  pyramiding: number;
  qtyType: QtyType;
  qtyValue: number;
  commissionType: CommissionType;
  commissionValue: number;
  /** ticks added against the trader on market and stop fills */
  slippage: number;
  /** price of one tick */
  mintick: number;
  /** money per price unit per contract */
  pointValue: number;
  processOnClose: boolean;
  /** percent per year, for the Sharpe and Sortino ratios */
  riskFreeRate: number;
  /** which open trades a close order takes first: the oldest of the position, or the ones of the entry it names */
  closeRule: 'FIFO' | 'ANY';
  /** version 6: an exit with a price and a distance in ticks for the same level uses the one the price reaches first */
  nearestExitLevel: boolean;
  /** percent of the price of a position that has to be held in funds, for long and for short; 0 asks for nothing */
  marginLong: number;
  marginShort: number;
}

/** what strategy() uses for what the script does not set; the reference changed these between versions */
export const defaultConfig = (version: PineVer = 5): BrokerConfig => ({
  title: '',
  currency: 'USD',
  initialCapital: version === 4 || version === 6 ? 100_000 : 1_000_000,
  pyramiding: 0,
  qtyType: version >= 6 ? 'percent_of_equity' : 'fixed',
  qtyValue: version >= 6 ? 100 : 1,
  commissionType: 'percent',
  commissionValue: 0,
  slippage: 0,
  mintick: 0.0001,
  pointValue: 1,
  processOnClose: false,
  riskFreeRate: 2,
  closeRule: 'FIFO',
  nearestExitLevel: version >= 6,
  marginLong: version >= 6 ? 100 : 0,
  marginShort: version >= 6 ? 100 : 0,
});

export interface Trade {
  /** order of opening; trades are closed oldest first */
  seq: number;
  dir: Dir;
  entryId: string;
  entryBar: number;
  /** ms */
  entryTime: number;
  entryPrice: number;
  entryComment: string;
  qty: number;
  /** commission paid when it opened (what is left of it after a partial exit) */
  entryCommission: number;
  /** best and worst price excursion against the entry price, per unit, both >= 0 */
  fav: number;
  adv: number;
  exitId: string;
  exitBar: number | null;
  exitTime: number | null;
  exitPrice: number | null;
  exitComment: string;
  /** both sides, once closed */
  commission: number;
  /** realised, after commission; closed trades only */
  profit: number;
  /** where on the price path of the current bar it was opened, and how far its excursions are followed */
  from: number;
  u: number;
}

interface Order {
  seq: number;
  kind: 'entry' | 'order' | 'close' | 'close_all';
  id: string;
  /** entry and order: 1 buys, -1 sells */
  side: 1 | -1;
  qty?: number;
  qtyPct?: number;
  limit?: number;
  stop?: number;
  /** a stop-limit order whose stop has been reached waits for its limit */
  stopHit: boolean;
  comment: string;
  alertMessage: string;
  oca: string;
  ocaType: OcaType;
  immediately: boolean;
}

export interface ExitSpec {
  qty?: number;
  qtyPct?: number;
  limit?: number;
  stop?: number;
  /** ticks from the entry price */
  profit?: number;
  loss?: number;
  trailPrice?: number;
  trailPoints?: number;
  trailOffset?: number;
  comment?: string;
  commentProfit?: string;
  commentLoss?: string;
  commentTrailing?: string;
}

interface ExitOrder extends ExitSpec {
  seq: number;
  id: string;
  from: string;
  /** trades (by seq) this order has already closed, and where each trailing stop stands */
  fired: number[];
  trail: Record<number, { on: boolean; ref: number }>;
}

export interface Marker {
  bar: number;
  time: number;
  price: number;
  kind: 'entry' | 'exit';
  dir: Dir;
  id: string;
  qty: number;
}

export interface CurvePoint { time: number; equity: number }

export interface BrokerState {
  seq: number;
  bar: number;
  time: number;
  close: number;
  trades: Trade[];
  closed: Trade[];
  orders: Order[];
  exits: ExitOrder[];
  closedProfit: number;
  grossProfit: number;
  /** magnitudes */
  grossLoss: number;
  wins: number;
  losses: number;
  even: number;
  curve: CurvePoint[];
  peak: number;
  trough: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  maxRunup: number;
  maxRunupPct: number;
  maxLong: number;
  maxShort: number;
  maxAll: number;
  markers: Marker[];
  rejected: Record<string, number>;
  notices: string[];
  allowEntry: 'all' | Dir;
  maxPosition: number;
}

type Path = [number, number, number, number];

const EPS = 1e-9;
const bySeq = (a: { seq: number }, b: { seq: number }) => a.seq - b.seq;
const isMarket = (o: Order) => (o.kind === 'entry' || o.kind === 'order') ? o.limit === undefined && o.stop === undefined : true;
const sign = (d: Dir) => (d === 'long' ? 1 : -1);

/** the prices of a bar in the order they are assumed to happen: open, first extreme, second extreme, close */
export function pathOf(bar: Bar): Path {
  return bar.high - bar.open <= bar.open - bar.low
    ? [bar.open, bar.high, bar.low, bar.close]
    : [bar.open, bar.low, bar.high, bar.close];
}

/** the price at position `u` of the path, 0 being the open and 3 the close */
export function priceAt(path: Path, u: number): number {
  const k = Math.min(2, Math.max(0, Math.floor(u + EPS)));
  const t = Math.min(1, Math.max(0, u - k));
  return path[k] + (path[k + 1] - path[k]) * t;
}

/** the first position at or after `from` where the path is at `level`, or null */
export function touch(path: Path, level: number, from: number): number | null {
  for (let k = Math.max(0, Math.floor(from + EPS)); k < 3; k++) {
    const a = path[k];
    const b = path[k + 1];
    const t0 = Math.max(0, from - k);
    if (level < Math.min(a, b) - EPS || level > Math.max(a, b) + EPS) continue;
    const t = b === a ? t0 : (level - a) / (b - a);
    if (t < t0 - EPS) continue;
    return k + Math.max(t, t0);
  }
  return null;
}

/** a buy (side 1) that is a limit order is filled once the price is at or below its level; a sell at or above */
const marketable = (side: number, level: number, p: number) => (side > 0 ? p <= level + EPS : p >= level - EPS);
/** a buy stop is reached once the price is at or above its level; a sell stop at or below */
const reached = (side: number, level: number, p: number) => (side > 0 ? p >= level - EPS : p <= level + EPS);

interface Ev { u: number; pri: number; seq: number; run: () => void }

interface TrailScan { hit: { u: number; price: number } | null; on: boolean; ref: number }

/**
 * Follow a trailing stop over the path from `start`. Prices are taken in the direction of the trade (a short is
 * mirrored), so the stop always sits `offset` under the best price reached since the trail was switched on, which
 * happens when the price reaches `activation`.
 */
function trailScan(path: Path, start: number, sgn: number, activation: number, offset: number, on0: boolean, ref0: number): TrailScan {
  let on = on0;
  let ref = ref0;
  const v = (p: number) => sgn * p;
  const A = v(activation);
  for (let k = Math.floor(start + EPS); k < 3; k++) {
    const a = v(path[k]);
    const b = v(path[k + 1]);
    let t0 = Math.max(0, start - k);
    let from = a + (b - a) * t0;
    if (!on) {
      if (from >= A - EPS) { on = true; ref = from; }
      else if (b >= A - EPS) { on = true; ref = A; from = A; t0 = (A - a) / (b - a); }
    }
    if (!on) continue;
    if (b >= from) { ref = Math.max(ref, b); continue; }
    const level = ref - offset;
    if (from <= level + EPS) return { hit: { u: k + t0, price: sgn * from }, on, ref };
    if (b <= level + EPS) {
      const t = t0 + ((from - level) / (from - b)) * (1 - t0);
      return { hit: { u: k + t, price: sgn * level }, on, ref };
    }
  }
  return { hit: null, on, ref };
}

export class Broker {
  cfg: BrokerConfig;
  s: BrokerState;

  constructor(cfg: BrokerConfig = defaultConfig()) {
    this.cfg = cfg;
    this.s = this.freshState();
  }

  private freshState(): BrokerState {
    return {
      seq: 0, bar: -1, time: NaN, close: NaN,
      trades: [], closed: [], orders: [], exits: [],
      closedProfit: 0, grossProfit: 0, grossLoss: 0, wins: 0, losses: 0, even: 0,
      curve: [], peak: this.cfg.initialCapital, trough: this.cfg.initialCapital,
      maxDrawdown: 0, maxDrawdownPct: 0, maxRunup: 0, maxRunupPct: 0,
      maxLong: 0, maxShort: 0, maxAll: 0,
      markers: [], rejected: {}, notices: [],
      allowEntry: 'all', maxPosition: Infinity,
    };
  }

  /** a copy of everything the broker has kept, to go back to later (the realtime recalculation does) */
  save(): BrokerState {
    return structuredClone(this.s);
  }

  load(state: BrokerState): void {
    this.s = structuredClone(state);
  }

  /** a broker that goes on from here without changing this one */
  fork(): Broker {
    const b = new Broker(this.cfg);
    b.s = structuredClone(this.s);
    return b;
  }

  configure(cfg: Partial<BrokerConfig>): void {
    this.cfg = { ...this.cfg, ...cfg };
    if (this.s.curve.length === 0) {
      this.s.peak = this.cfg.initialCapital;
      this.s.trough = this.cfg.initialCapital;
    }
  }

  notice(message: string): void {
    if (!this.s.notices.includes(message) && this.s.notices.length < 20) this.s.notices.push(message);
  }

  private reject(reason: string): void {
    this.s.rejected[reason] = (this.s.rejected[reason] ?? 0) + 1;
  }

  // ------------------------------------------------------------------ what the script can ask

  get positionSize(): number {
    let n = 0;
    for (const t of this.s.trades) n += sign(t.dir) * t.qty;
    return n;
  }

  get positionAvgPrice(): number {
    let q = 0;
    let v = 0;
    for (const t of this.s.trades) { q += t.qty; v += t.qty * t.entryPrice; }
    return q > 0 ? v / q : NaN;
  }

  get positionEntryName(): string {
    return this.s.trades[0]?.entryId ?? '';
  }

  /** profit of the open trades if they were closed at `price` (default: the last close), commission paid so far included */
  openProfit(price: number = this.s.close): number {
    let p = 0;
    for (const t of this.s.trades) p += this.tradeProfit(t, price);
    return Number.isFinite(p) ? p : 0;
  }

  private tradeProfit(t: Trade, price: number): number {
    return sign(t.dir) * (price - t.entryPrice) * t.qty * this.cfg.pointValue - t.entryCommission;
  }

  equity(price: number = this.s.close): number {
    return this.cfg.initialCapital + this.s.closedProfit + this.openProfit(price);
  }

  /** quantity of an order that does not give one, at `price` */
  defaultQty(price: number): number {
    const { qtyType, qtyValue, pointValue } = this.cfg;
    const unit = price * pointValue;
    let q = qtyValue;
    if (qtyType === 'cash') q = unit > 0 ? qtyValue / unit : 0;
    else if (qtyType === 'percent_of_equity') q = unit > 0 ? (this.equity(price) * qtyValue) / 100 / unit : 0;
    return Math.floor(q * 1e6) / 1e6;
  }

  private commission(qty: number, price: number): number {
    const { commissionType: type, commissionValue: v, pointValue } = this.cfg;
    if (!(v > 0)) return 0;
    if (type === 'percent') return (qty * price * pointValue * v) / 100;
    if (type === 'cash_per_contract') return qty * v;
    return v;
  }

  private against(side: number, price: number): number {
    return price + side * this.cfg.slippage * this.cfg.mintick;
  }

  // ------------------------------------------------------------------ placing orders (script side)

  private place(o: Omit<Order, 'seq' | 'stopHit'>): void {
    const s = this.s;
    s.orders = s.orders.filter((x) => !(x.id === o.id && x.kind === o.kind));
    s.orders.push({ ...o, seq: ++s.seq, stopHit: false });
  }

  entry(id: string, side: 1 | -1, a: { qty?: number; limit?: number; stop?: number; comment?: string; alertMessage?: string; oca?: string; ocaType?: OcaType } = {}): void {
    this.place({ kind: 'entry', id, side, qty: a.qty, limit: a.limit, stop: a.stop, comment: a.comment ?? '', alertMessage: a.alertMessage ?? '', oca: a.oca ?? '', ocaType: a.ocaType ?? 'none', immediately: false });
  }

  order(id: string, side: 1 | -1, a: { qty?: number; limit?: number; stop?: number; comment?: string; alertMessage?: string; oca?: string; ocaType?: OcaType } = {}): void {
    this.place({ kind: 'order', id, side, qty: a.qty, limit: a.limit, stop: a.stop, comment: a.comment ?? '', alertMessage: a.alertMessage ?? '', oca: a.oca ?? '', ocaType: a.ocaType ?? 'none', immediately: false });
  }

  close(id: string, a: { qty?: number; qtyPct?: number; comment?: string; alertMessage?: string; immediately?: boolean } = {}): void {
    this.place({ kind: 'close', id, side: 1, qty: a.qty, qtyPct: a.qtyPct, comment: a.comment ?? '', alertMessage: a.alertMessage ?? '', oca: '', ocaType: 'none', immediately: a.immediately === true });
  }

  closeAll(a: { comment?: string; alertMessage?: string; immediately?: boolean } = {}): void {
    this.place({ kind: 'close_all', id: '', side: 1, comment: a.comment ?? '', alertMessage: a.alertMessage ?? '', oca: '', ocaType: 'none', immediately: a.immediately === true });
  }

  exit(id: string, from: string, spec: ExitSpec): void {
    const s = this.s;
    const old = s.exits.find((x) => x.id === id && x.from === from);
    s.exits = s.exits.filter((x) => x !== old);
    s.exits.push({ ...spec, seq: ++s.seq, id, from, fired: old?.fired ?? [], trail: old?.trail ?? {} });
  }

  cancel(id: string): void {
    this.s.orders = this.s.orders.filter((o) => o.id !== id);
    this.s.exits = this.s.exits.filter((x) => x.id !== id);
  }

  cancelAll(): void {
    this.s.orders = [];
    this.s.exits = [];
  }

  allowEntryIn(dir: 'all' | Dir): void {
    this.s.allowEntry = dir;
  }

  limitPosition(contracts: number): void {
    this.s.maxPosition = contracts;
  }

  // ------------------------------------------------------------------ the clock

  /** a new bar starts: fill what the previous bars left waiting, against this bar's price path */
  beginBar(i: number, bar: Bar): void {
    const s = this.s;
    s.bar = i;
    s.time = bar.time;
    for (const t of s.trades) { t.from = 0; t.u = 0; }
    this.dropStaleExits();
    const path = pathOf(bar);
    for (const o of [...s.orders].sort(bySeq)) {
      if (isMarket(o) && s.orders.includes(o)) this.fillOrder(o, i, bar, path, 0, bar.open, false);
    }
    this.settle(i, bar, path);
  }

  /** the bar is over and the script has run on it: orders that do not wait for the next bar, then the account is marked to the close */
  endBar(i: number, bar: Bar): void {
    const s = this.s;
    const path = pathOf(bar);
    for (const o of [...s.orders].sort(bySeq)) {
      if (isMarket(o) && (this.cfg.processOnClose || o.immediately) && s.orders.includes(o)) this.fillOrder(o, i, bar, path, 3, bar.close, false);
    }
    s.close = bar.close;
    const equity = this.equity(bar.close);
    s.curve.push({ time: bar.time, equity });
    if (equity > s.peak) s.peak = equity;
    if (equity < s.trough) s.trough = equity;
    s.maxDrawdown = Math.max(s.maxDrawdown, s.peak - equity);
    if (s.peak > 0) s.maxDrawdownPct = Math.max(s.maxDrawdownPct, ((s.peak - equity) / s.peak) * 100);
    s.maxRunup = Math.max(s.maxRunup, equity - s.trough);
    if (s.trough > 0) s.maxRunupPct = Math.max(s.maxRunupPct, ((equity - s.trough) / s.trough) * 100);
  }

  private dropStaleExits(): void {
    const s = this.s;
    s.exits = s.exits.filter((x) => {
      const match = (id: string) => x.from === '' || x.from === id;
      return s.trades.some((t) => match(t.entryId) && !x.fired.includes(t.seq))
        || s.orders.some((o) => (o.kind === 'entry' || o.kind === 'order') && match(o.id));
    });
  }

  // ------------------------------------------------------------------ filling inside a bar

  /** fill everything the price path of this bar reaches, in the order it reaches it */
  private settle(i: number, bar: Bar, path: Path): void {
    let u = 0;
    for (let guard = 0; guard < 500; guard++) {
      const ev = this.nextEvent(bar, path, u, i);
      if (!ev) break;
      u = Math.max(u, ev.u);
      ev.run();
    }
    this.commitTrails(path);
    this.advance(path, 3);
  }

  private nextEvent(bar: Bar, path: Path, from: number, i: number): Ev | null {
    const evs: Ev[] = [];
    const p = priceAt(path, from);
    for (const o of this.s.orders) this.orderEvents(o, path, from, p, i, bar, evs);
    for (const x of this.s.exits) this.exitEvents(x, path, from, p, i, bar, evs);
    let best: Ev | null = null;
    for (const e of evs) {
      if (e.u < from - EPS) continue;
      if (!best || e.u < best.u - EPS || (Math.abs(e.u - best.u) <= EPS && (e.pri < best.pri || (e.pri === best.pri && e.seq < best.seq)))) best = e;
    }
    return best;
  }

  private orderEvents(o: Order, path: Path, from: number, p: number, i: number, bar: Bar, out: Ev[]): void {
    if (isMarket(o)) return;
    const side = o.side;
    const fill = (u: number, price: number, slip: boolean): Ev => ({
      u, pri: 1, seq: o.seq,
      run: () => this.fillOrder(o, i, bar, path, u, slip ? this.against(side, price) : price, true),
    });
    const stageTwo = o.limit !== undefined && (o.stop === undefined || o.stopHit);
    if (stageTwo) {
      const L = o.limit as number;
      if (marketable(side, L, p)) { out.push(fill(from, p, false)); return; }
      const u = touch(path, L, from);
      if (u !== null) out.push(fill(u, L, false));
      return;
    }
    const S = o.stop as number;
    const flip = (u: number): Ev => ({ u, pri: 1, seq: o.seq, run: () => { o.stopHit = true; } });
    const trig = (u: number, price: number): Ev => (o.limit !== undefined ? flip(u) : fill(u, price, true));
    if (reached(side, S, p)) { out.push(trig(from, p)); return; }
    const u = touch(path, S, from);
    if (u !== null) out.push(trig(u, S));
  }

  private matches(x: ExitOrder, t: Trade): boolean {
    return (x.from === '' || x.from === t.entryId) && !x.fired.includes(t.seq);
  }

  private exitEvents(x: ExitOrder, path: Path, from: number, p: number, i: number, bar: Bar, out: Ev[]): void {
    const tick = this.cfg.mintick;
    for (const t of this.s.trades) {
      if (!this.matches(x, t)) continue;
      const sgn = sign(t.dir);
      const side = -sgn; // the order that closes it
      const limit = this.level(x.limit, x.profit !== undefined ? t.entryPrice + sgn * x.profit * tick : undefined, sgn > 0 ? Math.min : Math.max);
      const stop = this.level(x.stop, x.loss !== undefined ? t.entryPrice - sgn * x.loss * tick : undefined, sgn > 0 ? Math.max : Math.min);
      const exitWith = (u: number, price: number, slip: boolean, comment: string): void => {
        out.push({
          u, pri: slip ? 0 : 1, seq: x.seq,
          run: () => this.fillExit(x, t, i, bar, path, u, slip ? this.against(side, price) : price, comment),
        });
      };
      if (limit !== undefined) {
        const comment = x.commentProfit || x.comment || '';
        if (marketable(side, limit, p)) exitWith(from, p, false, comment);
        else {
          const u = touch(path, limit, from);
          if (u !== null) exitWith(u, limit, false, comment);
        }
      }
      if (stop !== undefined) {
        const comment = x.commentLoss || x.comment || '';
        if (reached(side, stop, p)) exitWith(from, p, true, comment);
        else {
          const u = touch(path, stop, from);
          if (u !== null) exitWith(u, stop, true, comment);
        }
      }
      const trail = this.trailOf(x, t);
      if (trail) {
        const st = x.trail[t.seq] ?? { on: false, ref: -Infinity };
        const r = trailScan(path, t.from, sgn, trail.activation, trail.offset, st.on, st.ref);
        if (r.hit && r.hit.u >= from - EPS) exitWith(r.hit.u, r.hit.price, true, x.commentTrailing || x.comment || '');
      }
    }
  }

  /**
   * The level of an exit that gives it as a price and as a distance from the entry: the price, or in version 6
   * the one that is reached first (`nearer` picks it).
   */
  private level(price: number | undefined, fromEntry: number | undefined, nearer: (a: number, b: number) => number): number | undefined {
    if (price === undefined || fromEntry === undefined) return price ?? fromEntry;
    return this.cfg.nearestExitLevel ? nearer(price, fromEntry) : price;
  }

  private trailOf(x: ExitOrder, t: Trade): { activation: number; offset: number } | null {
    if (x.trailOffset === undefined) return null;
    const sgn = sign(t.dir);
    const activation = this.level(x.trailPrice, x.trailPoints !== undefined ? t.entryPrice + sgn * x.trailPoints * this.cfg.mintick : undefined, sgn > 0 ? Math.min : Math.max);
    if (activation === undefined) return null;
    return { activation, offset: x.trailOffset * this.cfg.mintick };
  }

  /** the bar is done: where each trailing stop stands going into the next one */
  private commitTrails(path: Path): void {
    for (const x of this.s.exits) {
      for (const t of this.s.trades) {
        if (!this.matches(x, t)) continue;
        const trail = this.trailOf(x, t);
        if (!trail) continue;
        const st = x.trail[t.seq] ?? { on: false, ref: -Infinity };
        const r = trailScan(path, t.from, sign(t.dir), trail.activation, trail.offset, st.on, st.ref);
        x.trail[t.seq] = { on: r.on, ref: r.ref };
      }
    }
  }

  /** follow the excursions of the open trades along the path up to position `to` */
  private advance(path: Path, to: number): void {
    for (const t of this.s.trades) {
      if (to <= t.u + EPS) continue;
      let lo = priceAt(path, t.u);
      let hi = lo;
      for (let k = Math.floor(t.u + EPS) + 1; k < to - EPS; k++) { lo = Math.min(lo, path[k]); hi = Math.max(hi, path[k]); }
      const end = priceAt(path, to);
      lo = Math.min(lo, end);
      hi = Math.max(hi, end);
      const long = t.dir === 'long';
      t.fav = Math.max(t.fav, long ? hi - t.entryPrice : t.entryPrice - lo);
      t.adv = Math.max(t.adv, long ? t.entryPrice - lo : hi - t.entryPrice);
      t.u = to;
    }
  }

  // ------------------------------------------------------------------ fills

  private fillExit(x: ExitOrder, t: Trade, i: number, bar: Bar, path: Path, u: number, price: number, comment: string): void {
    this.advance(path, u);
    x.fired.push(t.seq);
    let qty = t.qty;
    if (x.qty !== undefined) qty = Math.min(qty, x.qty);
    else if (x.qtyPct !== undefined) qty = (t.qty * Math.min(100, Math.max(0, x.qtyPct))) / 100;
    if (!(qty > 0)) return;
    if (x.from !== '' && this.cfg.closeRule === 'FIFO' && this.s.trades.some((o) => o.seq < t.seq && o.entryId !== t.entryId)) {
      // ponytail: an exit order is kept on the trade it names; the reference closes the oldest trades first, so this differs when entries are stacked
      this.notice(`An exit order closed the trade of entry "${t.entryId}" while an older trade of another entry was open. With close_entries_rule = "FIFO" the Pine reference closes the oldest trades first; this tester closes the trade the exit names.`);
    }
    this.closeTrade(t, qty, price, x.id, comment, i, bar.time);
  }

  /** `price` already holds the slippage when `slipped`, as the price of a stop fill does; a market fill gets it here, leg by leg */
  private fillOrder(o: Order, i: number, bar: Bar, path: Path, u: number, base: number, slipped: boolean): void {
    const s = this.s;
    const at = (side: number) => (slipped ? base : this.against(side, base));
    s.orders = s.orders.filter((x) => x !== o);
    this.advance(path, u);
    if (o.kind === 'close' || o.kind === 'close_all') {
      const targets = s.trades.filter((t) => o.kind === 'close_all' || t.entryId === o.id);
      if (targets.length === 0) return;
      const total = targets.reduce((n, t) => n + t.qty, 0);
      let left = Math.min(total, o.qty !== undefined ? o.qty : o.qtyPct !== undefined ? (total * o.qtyPct) / 100 : total);
      const label = o.kind === 'close' ? `Close entry(s) order ${o.id}` : 'Close position order';
      // the size comes from the entry the order names; the trades it takes it from are the oldest ones unless the rule is ANY
      const queue = o.kind === 'close' && this.cfg.closeRule === 'FIFO' ? s.trades.slice() : targets;
      for (const t of queue) {
        if (!(left > 0)) break;
        const q = Math.min(t.qty, left);
        left -= q;
        this.closeTrade(t, q, at(-sign(t.dir)), label, o.comment, i, bar.time);
      }
      return;
    }
    const dir: Dir = o.side > 0 ? 'long' : 'short';
    if (s.allowEntry !== 'all' && s.allowEntry !== dir) { this.reject(`${o.id}: entries are not allowed in that direction`); return; }
    const price = at(o.side);
    const qty = o.qty !== undefined ? o.qty : this.defaultQty(price);
    if (!(qty > 0)) { this.reject(`${o.id}: the quantity is zero`); return; }
    const opposite = s.trades.filter((t) => t.dir !== dir);
    const oppositeQty = opposite.reduce((n, t) => n + t.qty, 0);
    const funds = this.equity(price); // what the size of the entry was worked out from, before anything closes
    if (o.kind === 'entry') {
      const same = s.trades.filter((t) => t.dir === dir).length;
      if (oppositeQty === 0 && same >= Math.max(1, this.cfg.pyramiding)) { this.reject(`pyramiding:${Math.max(1, this.cfg.pyramiding)}`); return; }
      for (const t of opposite) this.closeTrade(t, t.qty, price, o.id, o.comment, i, bar.time);
      this.checkFunds(dir, qty, price, funds);
      this.openTrade(dir, o.id, qty, price, o.comment, i, bar.time, u);
    } else {
      let toClose = Math.min(qty, oppositeQty);
      for (const t of opposite) {
        if (!(toClose > 0)) break;
        const q = Math.min(t.qty, toClose);
        toClose -= q;
        this.closeTrade(t, q, price, o.id, o.comment, i, bar.time);
      }
      const rest = qty - Math.min(qty, oppositeQty);
      if (rest > EPS) {
        this.checkFunds(dir, rest, price, funds);
        this.openTrade(dir, o.id, rest, price, o.comment, i, bar.time, u);
      }
    }
    this.afterFill(o, qty);
  }

  /**
   * Where a margin is asked for, the reference opens no entry that needs more funds than the strategy has: the
   * position, with this entry, may not be worth more than the funds at that margin. This opens it and says so.
   */
  private checkFunds(dir: Dir, qty: number, price: number, funds: number): void {
    const margin = dir === 'long' ? this.cfg.marginLong : this.cfg.marginShort;
    if (!(margin > 0)) return;
    const held = this.s.trades.reduce((n, t) => (t.dir === dir ? n + t.qty : n), 0);
    if ((held + qty) * price * this.cfg.pointValue * (margin / 100) > funds * (1 + 1e-6)) {
      this.notice(`An entry took the position beyond the funds of the strategy at a margin of ${margin}%. The reference does not open such an entry, so its trades and results can differ from these.`);
    }
  }

  /** orders in the same one-cancels-other group as a filled order are cancelled, or cut by what filled */
  private afterFill(filled: Order, qty: number): void {
    if (!filled.oca || filled.ocaType === 'none') return;
    const s = this.s;
    s.orders = s.orders.filter((o) => {
      if (o.oca !== filled.oca) return true;
      if (filled.ocaType === 'cancel') return false;
      if (o.qty === undefined) return false;
      o.qty -= qty;
      return o.qty > EPS;
    });
  }

  private openTrade(dir: Dir, id: string, qty: number, price: number, comment: string, i: number, time: number, u: number): void {
    const s = this.s;
    let q = qty;
    const sameQty = s.trades.filter((t) => t.dir === dir).reduce((n, t) => n + t.qty, 0);
    if (sameQty + q > s.maxPosition) q = s.maxPosition - sameQty;
    if (!(q > EPS)) { this.reject('the position size limit'); return; }
    s.trades.push({
      seq: ++s.seq, dir, entryId: id, entryBar: i, entryTime: time, entryPrice: price, entryComment: comment,
      qty: q, entryCommission: this.commission(q, price), fav: 0, adv: 0,
      exitId: '', exitBar: null, exitTime: null, exitPrice: null, exitComment: '', commission: 0, profit: 0,
      from: u, u,
    });
    s.markers.push({ bar: i, time, price, kind: 'entry', dir, id, qty: q });
    this.trackSize();
  }

  /** close `qty` of an open trade at `price`; what is left of it stays open */
  private closeTrade(t: Trade, qty: number, price: number, exitId: string, comment: string, i: number, time: number): void {
    const s = this.s;
    const q = Math.min(qty, t.qty);
    if (!(q > 0)) return;
    const share = q / t.qty;
    const entryShare = t.entryCommission * share;
    const exitCommission = this.commission(q, price);
    const gross = sign(t.dir) * (price - t.entryPrice) * q * this.cfg.pointValue;
    const profit = gross - entryShare - exitCommission;
    const rec: Trade = {
      ...t, qty: q, entryCommission: entryShare,
      exitId, exitBar: i, exitTime: time, exitPrice: price, exitComment: comment,
      commission: entryShare + exitCommission, profit,
    };
    s.closed.push(rec);
    s.markers.push({ bar: i, time, price, kind: 'exit', dir: t.dir, id: exitId, qty: q });
    s.closedProfit += profit;
    if (profit > 0) { s.grossProfit += profit; s.wins++; }
    else if (profit < 0) { s.grossLoss -= profit; s.losses++; }
    else s.even++;
    if (q >= t.qty - EPS) s.trades = s.trades.filter((x) => x !== t);
    else { t.qty -= q; t.entryCommission -= entryShare; }
    this.trackSize();
  }

  private trackSize(): void {
    let long = 0;
    let short = 0;
    for (const t of this.s.trades) { if (t.dir === 'long') long += t.qty; else short += t.qty; }
    const s = this.s;
    s.maxLong = Math.max(s.maxLong, long);
    s.maxShort = Math.max(s.maxShort, short);
    s.maxAll = Math.max(s.maxAll, Math.abs(long - short));
  }
}
