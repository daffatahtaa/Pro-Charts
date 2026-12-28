// Runtime values and shared types of the Pine interpreter.
//
// `na` is NaN for every type, so arithmetic propagates it without special cases. `isNa` also accepts
// undefined and null, which is what an unset field or a missing argument holds.

export const NA = NaN;

export function isNa(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'number' && v !== v);
}

/** error raised by the engine; `line` is the 1-based script line it belongs to */
export class PineError extends Error {
  line?: number;
  col?: number;
  constructor(message: string, line?: number, col?: number) {
    super(line ? `Line ${line}: ${message}` : message);
    this.name = 'PineError';
    this.line = line;
    this.col = col;
  }
}

export interface Bar {
  time: number; // ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ExecContext {
  symbol?: string;
  description?: string;
  /** price decimals of the symbol */
  digits?: number;
  /** smallest price step */
  point?: number;
  category?: string;
  timezone?: string;
  /** chart timeframe in Pine notation: "1", "15", "60", "D", "W", "M" */
  timeframe?: string;
  /** true when the last bar is still forming */
  live?: boolean;
}

/** value of a variable on the bar being calculated, plus its history on earlier bars */
export interface Slot {
  cur: any;
  hist: any[];
  lastBar: number;
  /** `var` / `varip`: kept between bars and committed to history on every bar */
  persistent: boolean;
  /** a `var` initialiser has run */
  inited?: boolean;
  /** `varip`: not rolled back between the ticks of the bar that is forming */
  keep?: boolean;
}

/** the part of the interpreter that built-in functions may use */
export interface Rt {
  readonly bar: number;
  /** how many times the bar that is forming has been calculated before this time; 0 on history and on its first tick */
  readonly tickNo: number;
  readonly bars: Bar[];
  readonly ctx: ExecContext;
  readonly version: number;
  readonly rules: import('./versions').VersionRules;
  /** state kept for the call site `node`, created empty on first use */
  stateOf(node: { id: number }): Record<string, any>;
  /** value of the input at callsite index `i`, or undefined when the user did not override it */
  inputOverride(i: number): any;
  warn(message: string, line?: number): void;
  readonly out: import('./outputs').Outputs;
  /** current script line, for error messages */
  line: number;
  /** the broker of a script declared with strategy(); none for an indicator, and none in a run that only collects */
  readonly broker: import('./strategyBroker').Broker | null;
  /** this run only collects the values request.* asked for, on the bars of another symbol or timeframe */
  readonly collecting: boolean;
  /** the editor is only checking the script on sample bars, on a thread nothing can stop: nothing that cannot be interrupted may run */
  readonly checking: boolean;
  collect(site: number, value: any): void;
  /** the value of request.security / request.security_lower_tf on the bar being calculated */
  request(q: RequestQuery): any;
  /**
   * Version 4 `rsi(a, b)` at the call site `node`: true when `length`, the second argument, is a series and the
   * call is a ratio, false when it is a length (a whole number that is the same on every bar)
   */
  rsiRatio(node: { id: number }, length: unknown): boolean;
}

export interface RequestQuery {
  /** call site, the same node in the run of the chart and in the runs on other bars */
  site: number;
  symbol: unknown;
  timeframe: unknown;
  /** the expression, calculated on the bars of the chart (what the call gives when nothing else is asked for) */
  value: any;
  gaps: unknown;
  lookahead: unknown;
  /** security_lower_tf: an array of the values of the shorter bars */
  lower: boolean;
}

// ---------------------------------------------------------------- calendar

const fmtCache = new Map<string, Intl.DateTimeFormat>();

export interface CalendarFields {
  year: number;
  month: number;
  dayofmonth: number;
  /** 1 = Sunday ... 7 = Saturday */
  dayofweek: number;
  hour: number;
  minute: number;
  second: number;
  weekofyear: number;
}

function isoWeek(y: number, m: number, d: number): number {
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
}

export function calendarFields(ts: number, tz = 'UTC'): CalendarFields {
  let y: number, mo: number, d: number, h: number, mi: number, s: number;
  if (tz === 'UTC' || tz === 'Etc/UTC' || tz === 'GMT') {
    const dt = new Date(ts);
    y = dt.getUTCFullYear();
    mo = dt.getUTCMonth() + 1;
    d = dt.getUTCDate();
    h = dt.getUTCHours();
    mi = dt.getUTCMinutes();
    s = dt.getUTCSeconds();
  } else {
    let f = fmtCache.get(tz);
    if (!f) {
      try {
        f = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
          hour: 'numeric', minute: 'numeric', second: 'numeric',
        });
      } catch {
        return calendarFields(ts, 'UTC');
      }
      fmtCache.set(tz, f);
    }
    const parts: Record<string, number> = {};
    for (const p of f.formatToParts(new Date(ts))) if (p.type !== 'literal') parts[p.type] = Number(p.value);
    y = parts.year;
    mo = parts.month;
    d = parts.day;
    h = parts.hour === 24 ? 0 : parts.hour;
    mi = parts.minute;
    s = parts.second;
  }
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 1;
  return { year: y, month: mo, dayofmonth: d, dayofweek: dow, hour: h, minute: mi, second: s, weekofyear: isoWeek(y, mo, d) };
}

// ---------------------------------------------------------------- timeframes

/** seconds in a timeframe written in Pine notation ("5", "60", "1D", "W", "3M", "30S") */
export function timeframeSeconds(tf: string | undefined): number {
  if (!tf) return 0;
  const m = /^(\d*)([SDWM]?)$/i.exec(String(tf).trim());
  if (!m) return NaN;
  const n = m[1] === '' ? 1 : Number(m[1]);
  switch (m[2].toUpperCase()) {
    case '': return n * 60;
    case 'S': return n;
    case 'D': return n * 86400;
    case 'W': return n * 604800;
    case 'M': return n * 2592000;
  }
  return NaN;
}

export function formatTimeframe(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  if (sec % 2592000 === 0) return `${sec / 2592000}M`;
  if (sec % 604800 === 0) return `${sec / 604800}W`;
  if (sec % 86400 === 0) return `${sec / 86400}D`;
  if (sec % 60 === 0) return String(sec / 60);
  return `${sec}S`;
}

/** map the app's timeframe names ("15m", "1h", "4h", "1d", "1w", "1M") to Pine notation */
export function appTimeframeToPine(tf: string | undefined): string {
  if (!tf) return '60';
  const m = /^(\d+)\s*(m|min|h|d|w|mo|M)?$/.exec(tf.trim());
  if (!m) return tf;
  const n = Number(m[1]);
  const u = m[2] ?? 'm';
  if (u === 'm' || u === 'min') return String(n);
  if (u === 'h') return String(n * 60);
  if (u === 'd') return n === 1 ? 'D' : `${n}D`;
  if (u === 'w') return n === 1 ? 'W' : `${n}W`;
  return n === 1 ? 'M' : `${n}M`;
}
