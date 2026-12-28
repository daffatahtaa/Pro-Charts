// Tree-walking interpreter. The script runs once per bar, top to bottom. Every variable is a Slot:
// `cur` is its value on the bar being calculated, `hist` its values on earlier bars (what `x[n]` reads).
// A user function call site owns a child Instance, so a function keeps its own history and `var`s per
// call site, and a stateful built-in (ta.*) keeps its state keyed by the syntax node that calls it.

import * as A from './ast';
import { CallCtx, FnSpec, lookupFn, lookupVar, methodOf, seriesAt } from './builtins';
import type { CompiledScript } from './check';
import { DrawingStore } from './drawings';
import { Outputs, RunResult } from './outputs';
import { Broker } from './strategyBroker';
import { buildReport } from './strategyReport';
import { alignSeries, isTuple, lowerResult, lowerTfSeries, missing, normalizeSymbol, resampleBars } from './requests';
import { Bar, ExecContext, isNa, NA, PineError, RequestQuery, Rt, Slot, timeframeSeconds } from './values';
import type { VersionRules } from './versions';

export interface RunOptions {
  /** values of the inputs by call-site index (what the chart stores in calcParams) */
  inputs?: any[];
  /** absolute `performance.now()` time after which the run is stopped */
  deadline?: number;
  /** longest time one bar may take, as in Pine ("loop takes too long") */
  perBarMs?: number;
  /** bars of other symbols and timeframes by `symbol|seconds`, for request.security */
  requestData?: Record<string, Bar[]>;
  /** the version 4 `rsi(a, b)` calls an earlier attempt of this run found to be ratios, by where they are (set by `run` and `runLive`) */
  ratioSites?: Set<string>;
  /** the editor is checking the script on sample bars, on the page: a regular expression is read but not run, as nothing could stop it */
  checking?: boolean;
  /** the bars of other symbols or timeframes that are still missing will not come: a failure of the script is its own, not held back to run again with them */
  giveUp?: boolean;
}

/** a version 4 `rsi(a, b)` took `b` for a length and met a `b` that changes: the run starts again with that call as a ratio */
class RsiRestart extends Error {
  constructor(readonly site: string) {
    super('rsi(a, b) is a ratio');
  }
}

/** the script run over the bars of another symbol or timeframe, with what request.* calls saw there */
interface Child { sub: Runner; times: number[]; periodMs: number }

interface Instance {
  slots: Slot[];
  states: Map<string | number, Record<string, any>>;
  children: Map<string | number, Instance>;
}
const newInstance = (): Instance => ({ slots: [], states: new Map(), children: new Map() });

const NONE = 0;
const BREAK = 1;
const CONTINUE = 2;
const EMPTY: Record<string, any> = Object.freeze({}) as Record<string, any>;
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** a `RunOptions.deadline` that falls `ms` from now */
export const deadlineIn = (ms: number): number => now() + ms;

export const truthy = (v: any): boolean => (typeof v === 'number' ? v !== 0 && v === v : Boolean(v));

function toText(v: any): string {
  if (typeof v === 'string') return v;
  if (v === undefined || v === null) return 'na';
  if (typeof v === 'number') {
    if (v !== v) return 'na';
    return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(10)));
  }
  if (typeof v === 'object' && v.__enum) return v.title ?? v.name;
  return String(v);
}

class Runner implements Rt {
  bar = 0;
  tickNo = 0;
  line = 0;
  readonly version: number;
  readonly rules: VersionRules;
  out: Outputs;
  private global = newInstance();
  private cur: Instance = this.global;
  /** the keys of the user function calls that lead to `cur`: where a call site is, the same in every attempt of a run */
  private frames: Array<string | number> = [];
  private loopPath = '';
  private flow = NONE;
  private touched: Slot[] = [];
  private persist: Slot[] = [];
  private ops = 0;
  private barStart = 0;
  private depth = 0;
  private enumValues = new Map<string, any>();
  private warnedAt = new Set<string>();

  broker: Broker | null;
  /** `varip` values to put back when `bar` is done: the bar that was forming when the last run ended */
  handover: { bar: number; values: Map<string, any> } | null = null;
  private collected = new Map<number, any[]>();
  private children = new Map<string, Child | null>();
  private aligned = new Map<string, any[]>();
  private chartTimes: number[] | null = null;

  constructor(
    private readonly script: CompiledScript,
    public bars: Bar[],
    public ctx: ExecContext,
    private opts: RunOptions,
    readonly collecting = false,
  ) {
    this.broker = script.kind === 'strategy' && !collecting ? new Broker() : null;
    this.version = script.version;
    this.rules = script.rules;
    this.out = new Outputs(bars.length, script.meta.drawingLimits);
    this.out.alerts.anyCall = script.meta.callsAlert;
  }

  // ------------------------------------------------------------------ Rt

  stateOf(node: { id: number }): Record<string, any> {
    const key = this.loopPath ? `${node.id}|${this.loopPath}` : node.id;
    let st = this.cur.states.get(key);
    if (!st) {
      st = {};
      this.cur.states.set(key, st);
    }
    return st;
  }
  get checking(): boolean {
    return this.opts.checking === true;
  }
  inputOverride(i: number): any {
    const v = this.opts.inputs?.[i];
    return v === null || v === undefined || (typeof v === 'number' && v !== v) ? undefined : v;
  }
  warn(message: string, line?: number): void {
    this.out.warn(line ? `Line ${line}: ${message}` : message);
  }

  /**
   * Version 4 `rsi(a, b)` is the usual rsi when `b` is a length and a ratio of two series when it is not, and
   * nothing in the script says which. The first bar decides: a whole number from 1 up is a length, and if `b` then
   * changes it was a series, so the run starts again with the call known as a ratio. `rsiLen` is 0 for a ratio.
   */
  rsiRatio(node: { id: number }, length: unknown): boolean {
    const st = this.stateOf(node);
    if (st.rsiLen === undefined) {
      const known = this.opts.ratioSites?.has(this.siteKey(node));
      st.rsiLen = !known && Number.isInteger(length) && (length as number) >= 1 ? length : 0;
    }
    if (st.rsiLen === 0) return true;
    if (length === st.rsiLen) return false;
    throw new RsiRestart(this.siteKey(node));
  }
  private siteKey(node: { id: number }): string {
    return `${this.frames.join('/')}#${node.id}|${this.loopPath}`;
  }

  // ------------------------------------------------------------- request.*

  collect(site: number, value: any): void {
    let values = this.collected.get(site);
    if (!values) this.collected.set(site, (values = []));
    values[this.bar] = value;
  }

  request(q: RequestQuery): any {
    const chartSymbol = normalizeSymbol(this.ctx.symbol || 'CHART'); // the name syminfo.tickerid gives when the chart has none
    const symbol = normalizeSymbol(q.symbol) || chartSymbol;
    const chartSec = timeframeSeconds(this.ctx.timeframe);
    const tf = typeof q.timeframe === 'string' && q.timeframe !== '' ? q.timeframe : this.ctx.timeframe ?? '';
    const sec = timeframeSeconds(tf);
    if (!(sec > 0)) throw new PineError(`"${String(q.timeframe)}" is not a timeframe`, this.line);
    // an expression that is a tuple, [a, b, c], is answered with a tuple
    const arity = isTuple(q.value) ? q.value.length : 0;
    if (symbol === chartSymbol && sec === chartSec) return q.lower ? lowerResult([q.value], arity) : q.value;
    const key = `${symbol}|${sec}`;
    const child = this.childFor(key, symbol, chartSymbol, tf, sec, chartSec);
    if (!child) return q.lower ? lowerResult([], arity) : missing(arity);
    const lookahead = typeof q.lookahead === 'boolean' ? q.lookahead : this.rules.lookaheadDefault;
    const gaps = q.gaps === true;
    const id = `${key}|${q.site}|${q.lower}|${lookahead}|${gaps}`;
    let series = this.aligned.get(id);
    if (!series) {
      const values = child.sub.collected.get(q.site) ?? [];
      const spacing = this.bars.length > 1 ? this.bars[this.bars.length - 1].time - this.bars[this.bars.length - 2].time : 60000;
      const chartPeriodMs = chartSec > 0 ? chartSec * 1000 : spacing;
      const chartTimes = (this.chartTimes ??= this.bars.map((b) => b.time));
      series = q.lower
        ? lowerTfSeries({ childTimes: child.times, values, chartTimes, chartPeriodMs })
        : alignSeries({ childTimes: child.times, childPeriodMs: child.periodMs, values, chartTimes, chartPeriodMs, gaps, lookahead, live: this.ctx.live === true });
      this.aligned.set(id, series);
    }
    const v = series[this.bar];
    if (q.lower) return lowerResult(v ?? [], arity);
    return isNa(v) ? missing(arity) : v;
  }

  private childFor(key: string, symbol: string, chartSymbol: string, tf: string, sec: number, chartSec: number): Child | null {
    const known = this.children.get(key);
    if (known !== undefined) return known;
    let data = this.opts.requestData?.[key];
    // a longer bar of the chart's own symbol is built from the bars at hand; anything else has to come from outside
    if (!data && symbol === chartSymbol && chartSec > 0 && sec > chartSec && sec < 86400 && sec % chartSec === 0) data = resampleBars(this.bars, sec);
    if (!data || data.length === 0) {
      if (!this.out.requests.some((r) => r.key === key)) this.out.requests.push({ symbol, timeframe: tf, key });
      this.warn(`No ${symbol} bars on timeframe ${tf} were available to this run, so request.security() gives na.`, this.line);
      this.children.set(key, null);
      return null;
    }
    const ctx: ExecContext = { ...this.ctx, symbol: symbol === chartSymbol ? this.ctx.symbol : symbol, timeframe: tf, live: false };
    const sub = new Runner(this.script, data, ctx, { ...this.opts, requestData: undefined }, true);
    sub.execute();
    const child: Child = { sub, times: data.map((b) => b.time), periodMs: sec * 1000 };
    this.children.set(key, child);
    return child;
  }

  // ----------------------------------------------------------------- run

  /** calculate bars `from` to `to - 1`; false when the run stopped for want of the bars of another symbol or timeframe */
  advance(from: number, to: number): boolean {
    const budget = this.opts.perBarMs ?? 500;
    try {
      for (let b = from; b < to; b++) {
        this.bar = b;
        this.barStart = now();
        // one statement can take long (a big array, a long string), so the clock is also read between bars
        if (this.opts.deadline !== undefined && this.barStart > this.opts.deadline) throw new PineError('The script took too long to calculate and was stopped');
        this.cur = this.global;
        this.loopPath = '';
        this.flow = NONE;
        this.budget = budget;
        this.broker?.beginBar(b, this.bars[b]);
        for (const s of this.script.program.body) this.exec(s);
        this.broker?.endBar(b, this.bars[b]);
        if (this.handover?.bar === b) this.carryIn(this.handover.values);
        this.commit();
      }
    } catch (err) {
      if (err instanceof RsiRestart) throw err;
      // a run that lacks the bars of another symbol or timeframe may fail only for want of them: hand back what
      // it has, with the list of what to fetch, and let the caller run it again
      if (this.out.requests.length > 0 && !this.collecting && !this.opts.giveUp) return false;
      if (err instanceof PineError) throw err;
      const msg = err instanceof RangeError ? 'Call stack too deep' : err instanceof Error ? err.message : String(err);
      throw new PineError(msg, this.line || undefined);
    }
    return true;
  }

  execute(): RunResult {
    return this.result(this.advance(0, this.bars.length));
  }

  /** what the run has drawn so far; `whole` is false for a run that stopped early */
  result(whole = true): RunResult {
    const r = this.out.finish(this.script.warnings, (i) => this.bars[i]?.time ?? NaN, whole ? this.strategyResult() : null);
    if (!whole) r.partial = true;
    return r;
  }

  // ----------------------------------------------------------- realtime

  /** the run has asked for, or been given, the bars of another symbol or timeframe */
  usesRequests(): boolean {
    return this.children.size > 0 || this.out.requests.length > 0;
  }

  /**
   * A copy of this run as it stands, with state of its own, that goes on with `bars`, `ctx` and `opts`: the
   * same bars up to the last one, which may have moved. This run is left as it was.
   */
  fork(bars: Bar[], ctx: ExecContext, opts: RunOptions): Runner {
    const f = Object.assign(Object.create(Runner.prototype), this) as Runner;
    // one clone call, so slots, collections and drawings that point at one another still do
    const w = structuredClone({
      global: this.global, enumValues: this.enumValues, warnedAt: this.warnedAt,
      touched: this.touched, persist: this.persist, out: this.out,
    });
    // a clone keeps the data of a class instance, not its methods
    Object.setPrototypeOf(w.out, Outputs.prototype);
    Object.setPrototypeOf(w.out.drawings, DrawingStore.prototype);
    f.global = f.cur = w.global;
    f.enumValues = w.enumValues;
    f.warnedAt = w.warnedAt;
    f.touched = w.touched;
    f.persist = w.persist;
    f.out = w.out;
    f.broker = this.broker?.fork() ?? null;
    f.collected = new Map();
    f.children = new Map();
    f.aligned = new Map();
    f.chartTimes = null;
    f.bars = bars;
    f.ctx = ctx;
    f.opts = opts;
    f.loopPath = '';
    f.frames = [];
    f.flow = NONE;
    f.depth = 0;
    f.ops = 0;
    return f;
  }

  /** the values of the `varip` variables, by where they are, to carry into the next tick */
  varips(): Map<string, any> {
    const m = new Map<string, any>();
    const walk = (inst: Instance, path: string): void => {
      inst.slots.forEach((s, i) => { if (s?.keep) m.set(`${path}#${i}`, s.cur); });
      for (const [k, c] of inst.children) walk(c, `${path}/${k}`);
    };
    walk(this.global, '');
    return m;
  }

  /** put the `varip` values of the last tick back: Pine rolls everything else back before a tick, not these */
  carryIn(m: Map<string, any>): void {
    const walk = (inst: Instance, path: string): void => {
      inst.slots.forEach((s, i) => {
        const key = `${path}#${i}`;
        if (s?.keep && m.has(key)) s.cur = m.get(key);
      });
      for (const [k, c] of inst.children) walk(c, `${path}/${k}`);
    };
    walk(this.global, '');
  }

  private strategyResult(): { report: ReturnType<typeof buildReport>; orders: Broker['s']['markers'] } | null {
    const b = this.broker;
    if (!b || this.bars.length === 0) return null;
    return { report: buildReport(b, this.bars[0].open, this.bars[this.bars.length - 1].close), orders: b.s.markers };
  }
  private budget = 500;

  private commit(): void {
    const t = this.touched;
    for (let i = 0; i < t.length; i++) t[i].hist.push(t[i].cur);
    t.length = 0;
    const p = this.persist;
    for (let i = 0; i < p.length; i++) p[i].hist.push(p[i].cur);
  }

  private tick(): void {
    if ((++this.ops & 1023) !== 0) return;
    const t = now();
    if (t - this.barStart > this.budget) throw new PineError('The script takes too long on one bar (loop limit of 500 ms)', this.line);
    if (this.opts.deadline !== undefined && t > this.opts.deadline) throw new PineError('The script took too long to calculate and was stopped', this.line);
  }

  private slotOf(g: boolean, idx: number): Slot {
    const arr = g ? this.global.slots : this.cur.slots;
    let s = arr[idx];
    if (!s) s = arr[idx] = { cur: NA, hist: [], lastBar: -1, persistent: false };
    return s;
  }
  private touch(s: Slot): void {
    if (s.persistent || s.lastBar === this.bar) return;
    s.lastBar = this.bar;
    this.touched.push(s);
  }
  private persistent(s: Slot): void {
    s.persistent = true;
    this.persist.push(s);
  }

  // ----------------------------------------------------------- statements

  private exec(s: A.Stmt): any {
    this.tick();
    this.line = s.line;
    switch (s.type) {
      case 'VarDecl': {
        const slot = this.slotOf(s.res.g, s.res.slot);
        if (s.mode !== '') {
          if (!slot.inited) {
            slot.inited = true;
            if (s.mode === 'varip') slot.keep = true;
            this.persistent(slot);
            slot.cur = this.ev(s.init);
          }
          return slot.cur;
        }
        let v = this.ev(s.init);
        // from v6 on a bool is never na
        if (!this.rules.boolNa && s.typeStr === 'bool' && isNa(v)) v = false;
        slot.cur = v;
        this.touch(slot);
        return v;
      }
      case 'TupleDecl': {
        const v = this.ev(s.init);
        if (!Array.isArray(v) || (v as any).__isPineArray) throw new PineError('A tuple declaration needs a function or expression that returns a tuple', s.line);
        const slots: number[] = s.res.slots;
        for (let i = 0; i < slots.length; i++) {
          if (slots[i] < 0) continue;
          const slot = this.slotOf(s.res.g, slots[i]);
          slot.cur = v[i] === undefined ? NA : v[i];
          this.touch(slot);
        }
        return v;
      }
      case 'Assign': return this.assign(s);
      case 'ExprStmt': return this.ev(s.expr);
      case 'Break': this.flow = BREAK; return undefined;
      case 'Continue': this.flow = CONTINUE; return undefined;
      default: return undefined; // function, type, enum and import definitions are resolved by the checker
    }
  }

  private assign(s: A.Assign): any {
    const r = s.res;
    let v = this.ev(s.value);
    if (r.field) {
      const t = s.target as A.Member;
      const obj = this.ev(t.object);
      if (!obj || typeof obj !== 'object') throw new PineError(`Cannot assign the field '${t.prop}' of an na object`, s.line);
      if (!Object.prototype.hasOwnProperty.call(obj, t.prop) || t.prop === '__type') throw new PineError(`The type ${obj.__type ?? 'of this value'} has no field '${t.prop}'`, s.line);
      if (s.op !== ':=' && s.op !== '=') v = this.arith(s.op[0], obj[t.prop], v, s);
      obj[t.prop] = v;
      return v;
    }
    const slot = this.slotOf(r.g, r.slot);
    if (s.op !== ':=' && s.op !== '=') v = this.arith(s.op[0], slot.cur, v, s);
    slot.cur = v;
    this.touch(slot);
    return v;
  }

  private execBlock(body: A.Stmt[]): any {
    let last: any;
    for (let i = 0; i < body.length; i++) {
      last = this.exec(body[i]);
      if (this.flow !== NONE) return last;
    }
    return last;
  }

  // ---------------------------------------------------------- expressions

  private ev(e: A.Expr): any {
    switch (e.type) {
      case 'Num': return e.value;
      case 'Str': return e.value;
      case 'Bool': return e.value;
      case 'Color': return e.value;
      case 'Ident': return this.ident(e);
      case 'Unary': {
        const a = this.ev(e.arg);
        if (e.op === 'not') return !truthy(a);
        if (typeof a === 'string') return NA;
        return e.op === '-' ? -Number(a) : Number(a);
      }
      case 'Binary': return this.binary(e);
      case 'Ternary': return truthy(this.ev(e.cond)) ? this.ev(e.then) : this.ev(e.else);
      case 'Tuple': return e.items.map((i) => this.ev(i));
      case 'Index': return this.index(e);
      case 'Member': return this.member(e);
      case 'Call': return this.call(e);
      case 'If': {
        for (const br of e.branches) if (truthy(this.ev(br.cond))) return this.execBlock(br.body);
        return e.else ? this.execBlock(e.else) : NA;
      }
      case 'Switch': return this.switchExpr(e);
      case 'For': return this.forExpr(e);
      case 'ForIn': return this.forIn(e);
      case 'While': return this.whileExpr(e);
    }
  }

  private ident(e: A.Ident): any {
    const r = e.res;
    switch (r.k) {
      case 'var': return this.slotOf(r.g, r.slot).cur;
      case 'const': return r.value;
      case 'bvar': return this.bvar(e, r);
    }
    throw new PineError(`'${e.name}' cannot be used as a value`, e.line);
  }

  private bvar(e: A.Ident | A.Member, r: any): any {
    if (r.series) return seriesAt(this, r.name, this.bar);
    const spec = r.spec ?? (r.spec = lookupVar(r.name));
    if (!spec || !spec.get) return NA;
    return spec.get(this, spec.stateful ? this.stateOf(e) : EMPTY);
  }

  private member(e: A.Member): any {
    const r = e.res;
    switch (r.k) {
      case 'bvar': return this.bvar(e, r);
      case 'const': return r.value;
      case 'enumval': return this.enumValue(r.enumName, r.member);
    }
    const o = this.ev(e.object);
    if (o && typeof o === 'object') {
      if (Object.prototype.hasOwnProperty.call(o, e.prop)) return o[e.prop];
      if (o.__type) throw new PineError(`The type ${o.__type} has no field '${e.prop}'`, e.line);
    }
    throw new PineError(`Cannot read the field '${e.prop}' of ${isNa(o) ? 'an na object' : 'this value'}`, e.line);
  }

  private enumValue(enumName: string, member: string): any {
    const key = `${enumName}.${member}`;
    let v = this.enumValues.get(key);
    if (!v) {
      const def = this.script.enums.get(enumName)!;
      const m = def.members.find((x) => x.name === member)!;
      const title = m.title && m.title.type === 'Str' ? m.title.value : undefined;
      v = { __enum: enumName, name: member, title: title ?? member };
      this.enumValues.set(key, v);
    }
    return v;
  }

  private index(e: A.Index): any {
    const r = e.res;
    const nv = this.ev(e.index);
    const n = typeof nv === 'number' ? Math.trunc(nv) : Number(nv);
    if (r.mode === 'series') {
      if (!(n >= 0)) return NA;
      return seriesAt(this, r.name, this.bar - n);
    }
    if (r.mode === 'hidden') {
      const v = this.ev(e.object);
      const s = this.slotOf(r.g, r.slot);
      s.cur = v;
      this.touch(s);
      return this.history(s, n, v);
    }
    const s = this.slotOf(r.g, r.slot);
    return this.history(s, n, s.cur);
  }
  private history(s: Slot, n: number, cur: any): any {
    if (n === 0) return cur;
    if (!(n > 0)) return NA;
    const i = s.hist.length - n;
    return i >= 0 ? s.hist[i] : NA;
  }

  // ----------------------------------------------------------- operators

  private binary(e: A.Binary): any {
    const op = e.op;
    if (op === 'and' || op === 'or') {
      const l = truthy(this.ev(e.left));
      if (this.rules.shortCircuit) {
        if (op === 'and') return l ? truthy(this.ev(e.right)) : false;
        return l ? true : truthy(this.ev(e.right));
      }
      const r = truthy(this.ev(e.right));
      return op === 'and' ? l && r : l || r;
    }
    const a = this.ev(e.left);
    const b = this.ev(e.right);
    return this.arith(op, a, b, e);
  }

  private arith(op: string, a: any, b: any, at: { line: number; res?: any }): any {
    switch (op) {
      case '+':
        if (typeof a === 'string' || typeof b === 'string') return toText(a) + toText(b);
        return Number(a) + Number(b);
      case '-': return Number(a) - Number(b);
      case '*': return Number(a) * Number(b);
      case '/': {
        const d = Number(b);
        if (d === 0) return NA;
        const q = Number(a) / d;
        return at.res?.trunc ? Math.trunc(q) : q;
      }
      case '%': {
        const x = Number(a);
        const d = Number(b);
        if (d === 0) return NA;
        return this.rules.modFloor ? x - d * Math.floor(x / d) : x % d;
      }
      case '==': return this.equal(a, b);
      case '!=': return !this.equal(a, b);
      case '<': return this.compare(a, b) < 0;
      case '>': return this.compare(a, b) > 0;
      case '<=': { const c = this.compare(a, b); return c <= 0; }
      case '>=': { const c = this.compare(a, b); return c >= 0; }
    }
    throw new PineError(`Unknown operator '${op}'`, at.line);
  }

  private equal(a: any, b: any): boolean {
    if (typeof a === 'boolean' && typeof b === 'number') return Number(a) === b;
    if (typeof b === 'boolean' && typeof a === 'number') return Number(b) === a;
    return a === b;
  }
  /** negative, zero or positive; NaN when either side is na, which makes every ordering test false */
  private compare(a: any, b: any): number {
    if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
    const x = Number(a);
    const y = Number(b);
    if (x !== x || y !== y) return NaN;
    return x - y;
  }

  // -------------------------------------------------------------- control

  private switchExpr(e: A.SwitchExpr): any {
    const subject = e.subject ? this.ev(e.subject) : undefined;
    for (const c of e.cases) {
      if (!c.test) return this.execBlock(c.body);
      const t = this.ev(c.test);
      if (e.subject ? this.equal(subject, t) : truthy(t)) return this.execBlock(c.body);
    }
    return NA;
  }

  private enterIteration(i: number): string {
    const saved = this.loopPath;
    this.loopPath = saved ? `${saved}/${i}` : String(i);
    return saved;
  }

  private forExpr(e: A.ForExpr): any {
    const from = Number(this.ev(e.from));
    let to = Number(this.ev(e.to));
    const by = e.by ? Number(this.ev(e.by)) : from <= to ? 1 : -1;
    if (!(by !== 0) || from !== from || to !== to) return NA;
    const slot = this.slotOf(e.res.g, e.res.slot);
    let last: any = NA;
    let iter = 0;
    for (let i = from; by > 0 ? i <= to : i >= to; i += by, iter++) {
      this.tick();
      slot.cur = i;
      this.touch(slot);
      const saved = this.enterIteration(iter);
      last = this.execBlock(e.body);
      this.loopPath = saved;
      if (this.flow === BREAK) { this.flow = NONE; break; }
      if (this.flow === CONTINUE) this.flow = NONE;
      if (!this.rules.forBoundOnce) to = Number(this.ev(e.to));
    }
    return last;
  }

  private forIn(e: A.ForInExpr): any {
    const arr = this.ev(e.iter);
    if (!Array.isArray(arr)) return NA;
    const vslot = this.slotOf(e.res.g, e.res.slot);
    const islot = e.res.indexSlot !== undefined ? this.slotOf(e.res.g, e.res.indexSlot) : undefined;
    let last: any = NA;
    for (let i = 0; i < arr.length; i++) {
      this.tick();
      vslot.cur = arr[i];
      this.touch(vslot);
      if (islot) { islot.cur = i; this.touch(islot); }
      const saved = this.enterIteration(i);
      last = this.execBlock(e.body);
      this.loopPath = saved;
      if (this.flow === BREAK) { this.flow = NONE; break; }
      if (this.flow === CONTINUE) this.flow = NONE;
    }
    return last;
  }

  private whileExpr(e: A.WhileExpr): any {
    let last: any = NA;
    for (let iter = 0; truthy(this.ev(e.cond)); iter++) {
      this.tick();
      const saved = this.enterIteration(iter);
      last = this.execBlock(e.body);
      this.loopPath = saved;
      if (this.flow === BREAK) { this.flow = NONE; break; }
      if (this.flow === CONTINUE) this.flow = NONE;
    }
    return last;
  }

  // ---------------------------------------------------------------- calls

  private call(e: A.Call): any {
    this.tick();
    this.line = e.line;
    const r = e.res;
    switch (r.k) {
      case 'builtin': return this.callBuiltin(e, r);
      case 'user': return this.callUser(e, r.def, this.bindArgs(e, r.map, r.def.params.length));
      case 'typenew': return this.typeNew(e, r);
      case 'method': return this.callMethod(e, r);
    }
    throw new PineError('This expression cannot be called', e.line);
  }

  private bindArgs(e: A.Call, map: number[], n: number): any[] {
    const args = new Array(n).fill(undefined);
    for (let i = 0; i < e.args.length; i++) args[map[i]] = this.ev(e.args[i].value);
    return args;
  }

  private callBuiltin(e: A.Call, r: { spec: FnSpec; map: number[]; nparams: number }): any {
    const spec = r.spec;
    const args = this.bindArgs(e, r.map, spec.variadic ? e.args.length : r.nparams);
    this.line = e.line;
    if (!spec.impl) return NA;
    return spec.impl(args, { rt: this, node: e, spec } as CallCtx);
  }

  /** run a user-defined function or method with already evaluated arguments */
  private callUser(e: A.Call, def: A.FuncDef, argv: any[]): any {
    if (this.depth > 64) throw new PineError('Function calls are nested too deeply', e.line);
    const key = this.loopPath ? `${e.id}|${this.loopPath}` : e.id;
    let inst = this.cur.children.get(key);
    if (!inst) {
      inst = newInstance();
      this.cur.children.set(key, inst);
    }
    const saveInst = this.cur;
    const saveLoop = this.loopPath;
    this.cur = inst;
    this.loopPath = '';
    this.frames.push(key);
    this.depth++;
    try {
      const pslots: number[] = def.res.paramSlots;
      for (let i = 0; i < def.params.length; i++) {
        let v = argv[i];
        if (v === undefined) v = def.params[i].default ? this.ev(def.params[i].default!) : NA;
        const s = this.slotOf(false, pslots[i]);
        s.cur = v;
        this.touch(s);
      }
      const saveFlow = this.flow;
      const out = this.execBlock(def.body);
      this.flow = saveFlow;
      return out;
    } finally {
      this.cur = saveInst;
      this.loopPath = saveLoop;
      this.frames.pop();
      this.depth--;
    }
  }

  private typeNew(e: A.Call, r: { def: A.TypeDef; map: number[] }): any {
    const def = r.def;
    const given = this.bindArgs(e, r.map, def.fields.length);
    const obj: Record<string, any> = Object.create(null);
    obj.__type = def.name;
    def.fields.forEach((f, i) => {
      let v = given[i];
      if (v === undefined) v = f.default ? this.ev(f.default) : /^bool/.test(f.typeStr) ? false : NA;
      obj[f.name] = v;
    });
    return obj;
  }

  private typeMatches(typeStr: string | undefined, recv: any): boolean {
    if (!typeStr) return true;
    if (recv && typeof recv === 'object' && recv.__type) return recv.__type === typeStr;
    if (typeStr.startsWith('array')) return Array.isArray(recv);
    if (typeStr.startsWith('map')) return Boolean(recv?.__isPineMap);
    if (typeStr.startsWith('matrix')) return Boolean(recv?.__isPineMatrix);
    if (typeStr === 'string') return typeof recv === 'string';
    if (typeStr === 'bool') return typeof recv === 'boolean';
    if (typeStr === 'int' || typeStr === 'float') return typeof recv === 'number';
    if (typeStr === 'color') return typeof recv === 'string';
    return false;
  }

  private callMethod(e: A.Call, r: { name: string }): any {
    const callee = e.callee as A.Member;
    const recv = this.ev(callee.object);
    const name = r.name;

    const overloads = this.script.methods.get(name);
    if (overloads) {
      const def = overloads.find((d) => this.typeMatches(d.params[0]?.typeStr, recv)) ?? (overloads.length === 1 ? overloads[0] : undefined);
      if (def) {
        const argv = new Array(def.params.length).fill(undefined);
        argv[0] = recv;
        let pos = 1;
        for (const a of e.args) {
          let idx = pos;
          if (a.name) {
            idx = def.params.findIndex((p) => p.name === a.name);
            if (idx < 0) throw new PineError(`Unknown argument '${a.name}' in the call to ${name}()`, e.line);
          } else pos++;
          argv[idx] = this.ev(a.value);
        }
        return this.callUser(e, def, argv);
      }
    }

    const argv = e.args.map((a) => this.ev(a.value));
    if (recv && typeof recv === 'object' && recv.__type) {
      if (name === 'copy') return Object.assign(Object.create(null), recv);
      throw new PineError(`The type ${recv.__type} has no method '${name}'`, e.line);
    }
    const kind = methodOf(recv);
    const prefixes = kind ? [kind.ns] : ['label', 'line', 'box', 'table', 'linefill', 'polyline', 'chart.point', 'array', 'map', 'matrix', 'str'];
    for (const ns of prefixes) {
      const spec = lookupFn(`${ns}.${name}`);
      if (!spec) continue;
      if (spec.unsupported) {
        this.warn(`'${ns}.${name}' is ${spec.unsupported}; it returns na`, e.line);
        return NA;
      }
      if (spec.impl) return spec.impl([recv, ...argv], { rt: this, node: e, spec } as CallCtx);
    }
    throw new PineError(`Cannot call the method '${name}' on this value`, e.line);
  }
}

/**
 * Make an attempt at a run; when a version 4 `rsi(a, b)` turns out to be a ratio, make it again with that call
 * known as one (`again` is true then). Every attempt learns one more call, so it ends.
 */
function untilRsiSettled<T>(opts: RunOptions, attempt: (opts: RunOptions, again: boolean) => T): T {
  const ratioSites = new Set<string>(opts.ratioSites);
  for (let again = false; ; again = true) {
    try {
      return attempt({ ...opts, ratioSites }, again);
    } catch (err) {
      if (!(err instanceof RsiRestart) || ratioSites.has(err.site)) throw err;
      ratioSites.add(err.site);
    }
  }
}

/** run a compiled script over the bars and return what it draws */
export function run(script: CompiledScript, bars: Bar[], ctx: ExecContext, opts: RunOptions = {}): RunResult {
  return untilRsiSettled(opts, (o) => new Runner(script, bars, ctx, o).execute());
}

// -------------------------------------------------------------------- the bar that is forming

/** what identifies the closed bars a `Live` was made from, and the inputs it was made with */
const liveKey = (bars: Bar[], inputs?: any[]): string => {
  const n = bars.length;
  const z = bars[n - 2];
  const m = bars[n >> 1];
  return `${n}|${bars[0].time}|${m.time}|${m.close}|${z.time}|${z.open}|${z.high}|${z.low}|${z.close}|${z.volume}|${bars[n - 1].time}|${JSON.stringify(inputs ?? [])}`;
};

/**
 * What a script keeps between the ticks of the bar that is forming: the run as it stood after the last closed
 * bar. A tick forks that run, so the forming bar starts from the state of the last closed bar, as Pine rolls
 * back before every tick, and only that bar is calculated. `varip` variables are the exception: they go on from
 * the previous tick.
 */
export class Live {
  private ticks = 0;
  private carry: Map<string, any> | null = null;
  private dead = false;
  private readonly n: number;
  private readonly firstTime: number;
  private readonly formingTime: number;
  private readonly inputs: string;

  constructor(private readonly script: CompiledScript, private readonly base: Runner, private readonly key: string, bars: Bar[], inputs?: any[]) {
    this.n = bars.length;
    this.firstTime = bars[0].time;
    this.formingTime = bars[bars.length - 1].time;
    this.inputs = JSON.stringify(inputs ?? []);
  }

  /**
   * True when `bars` are what this had plus one new bar, so the bar that was forming is closed now and the new
   * one is forming. The `varip` values of its last tick are what Pine carries across.
   */
  follows(script: CompiledScript, bars: Bar[], opts: RunOptions): Map<string, any> | null {
    const n = bars.length;
    const same = !this.dead && script === this.script && n === this.n + 1 && bars[0].time === this.firstTime && bars[n - 2].time === this.formingTime;
    return same && JSON.stringify(opts.inputs ?? []) === this.inputs ? this.carry : null;
  }

  get alive(): boolean {
    return !this.dead;
  }

  /** true when `bars` are the closed bars this was made from followed by the forming bar, with the same inputs */
  fits(script: CompiledScript, bars: Bar[], opts: RunOptions): boolean {
    return !this.dead && script === this.script && bars.length >= 3 && liveKey(bars, opts.inputs) === this.key;
  }

  tick(bars: Bar[], ctx: ExecContext, opts: RunOptions): RunResult {
    const f = this.base.fork(bars, ctx, opts);
    f.tickNo = this.ticks++;
    if (this.carry) f.carryIn(this.carry);
    const whole = f.advance(bars.length - 1, bars.length);
    this.carry = f.varips();
    // a script that asks for other bars is calculated whole from now on
    if (f.usesRequests()) this.dead = true;
    return f.result(whole);
  }
}

/**
 * Calculate `bars`, the last of which may still be forming. Hand back `live` with the next call for the same
 * script and chart: while only the forming bar moves, that call calculates one bar instead of all of them.
 */
export function runLive(prev: Live | null, script: CompiledScript, bars: Bar[], ctx: ExecContext, opts: RunOptions = {}): { result: RunResult; live: Live | null } {
  return untilRsiSettled(opts, (o, again) => runLiveOnce(again ? null : prev, script, bars, ctx, o));
}

function runLiveOnce(prev: Live | null, script: CompiledScript, bars: Bar[], ctx: ExecContext, opts: RunOptions): { result: RunResult; live: Live | null } {
  const n = bars.length;
  const asked = opts.requestData !== undefined && Object.keys(opts.requestData).length > 0;
  if (!ctx.live || n < 3 || asked) return { result: run(script, bars, ctx, opts), live: null };
  if (prev?.fits(script, bars, opts)) {
    try {
      const result = prev.tick(bars, ctx, opts);
      return { result, live: prev.alive ? prev : null };
    } catch (err) {
      // a fork that cannot be made (a value that cannot be copied) is no reason to fail: calculate it whole
      if (err instanceof PineError || !(err instanceof Error) || err.name !== 'DataCloneError') throw err;
    }
  }
  const base = new Runner(script, bars, ctx, opts);
  const carry = prev?.follows(script, bars, opts);
  if (carry) base.handover = { bar: n - 2, values: carry };
  const closed = base.advance(0, n - 1);
  if (!closed) return { result: base.result(false), live: null };
  if (base.usesRequests()) return { result: base.result(base.advance(n - 1, n)), live: null };
  base.handover = null;
  const live = new Live(script, base, liveKey(bars, opts.inputs), bars, opts.inputs);
  try {
    const result = live.tick(bars, ctx, opts);
    return { result, live: live.alive ? live : null };
  } catch (err) {
    if (err instanceof PineError || !(err instanceof Error) || err.name !== 'DataCloneError') throw err;
    return { result: run(script, bars, ctx, opts), live: null };
  }
}
