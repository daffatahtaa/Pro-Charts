// Alerts that scripts raise: alertcondition() declares a condition the user can pick in the alert panel, and
// alert() fires from the code itself. A run reports the declared conditions and the events of its last two
// bars; the registry below holds the latest report of every script on the chart, and `dueEvents` says which
// of those events an alert the user created is waiting for.

import { formatNumber, formatTime } from './strings';

export type AlertFreq = 'bar' | 'close' | 'all';

export interface AlertDecl { title: string; message: string }

export interface AlertEventOut {
  /** title of the alertcondition, or '*' for alert() */
  title: string;
  message: string;
  /** bar index and open time of the bar the event belongs to */
  bar: number;
  time: number;
  /** close of that bar, the price shown in the history */
  price: number;
  freq: AlertFreq;
}

export interface AlertsOut {
  conditions: AlertDecl[];
  events: AlertEventOut[];
  /** the script calls alert() somewhere */
  anyCall: boolean;
}

export const emptyAlerts = (): AlertsOut => ({ conditions: [], events: [], anyCall: false });

/** the title an alert() event carries */
export const ANY_CALL = '*';

/** alert.freq_all, alert.freq_once_per_bar and alert.freq_once_per_bar_close arrive by name */
export function freqOf(v: unknown): AlertFreq {
  const name = typeof v === 'string' ? v.replace(/^freq_/, '') : '';
  return name === 'once_per_bar_close' ? 'close' : name === 'all' ? 'all' : 'bar';
}

// ------------------------------------------------------------------ message placeholders

export interface PlaceholderFacts {
  open: number; high: number; low: number; close: number; volume: number; time: number;
  ticker: string; exchange: string; interval: string; timezone: string;
  /** value of a plot on the bar, by title or by position: {{plot("RSI")}}, {{plot_0}} */
  plot(key: string): number;
  now: number;
  mintick: number;
}

/** {{close}}, {{ticker}}, {{plot("name")}} and the other placeholders a message can hold */
export function fillPlaceholders(message: string, f: PlaceholderFacts): string {
  if (!message.includes('{{')) return message;
  const num = (v: number) => (Number.isFinite(v) ? formatNumber(v, undefined, f.mintick) : 'NaN');
  return message.replace(/\{\{\s*([^}]*?)\s*\}\}/g, (whole, raw: string) => {
    const plot = /^plot\(\s*"((?:[^"\\]|\\.)*)"\s*\)$/.exec(raw);
    if (plot) return num(f.plot(plot[1]));
    const slot = /^plot_(\d+)$/.exec(raw);
    if (slot) return num(f.plot(`plot_${slot[1]}`));
    switch (raw) {
      case 'open': return num(f.open);
      case 'high': return num(f.high);
      case 'low': return num(f.low);
      case 'close': return num(f.close);
      case 'volume': return num(f.volume);
      case 'time': return formatTime(f.time, "yyyy-MM-dd'T'HH:mm:ss'Z'", 'UTC');
      case 'timenow': return formatTime(f.now, "yyyy-MM-dd'T'HH:mm:ss'Z'", 'UTC');
      case 'ticker': return f.ticker;
      case 'exchange': return f.exchange;
      case 'interval': return f.interval;
      default: return whole;
    }
  });
}

// ------------------------------------------------------------------ which events an alert is waiting for

export interface WaitingAlert {
  /** alertcondition title, or ANY_CALL */
  condition: string;
  /** 'bar': once per bar, as soon as it is true; 'close': once the bar has closed */
  mode: Exclude<AlertFreq, 'all'>;
  /** open time of the newest bar already dealt with */
  lastBarTime: number;
}

/**
 * The events of one script this alert fires on now, oldest first, one per bar. An event is due when it is
 * newer than what the alert already dealt with, recent enough to be live (not something left over from before
 * the page opened), and, for a once-per-close alert or an alert() asking for it, its bar has closed.
 */
export function dueEvents(events: AlertEventOut[], alert: WaitingAlert, periodMs: number, now: number): AlertEventOut[] {
  const seen = new Set<number>();
  return events
    .filter((e) => e.title === alert.condition)
    .filter((e) => e.time > alert.lastBarTime)
    .filter((e) => now - e.time <= 3 * periodMs + 60000)
    .filter((e) => (e.freq === 'close' || (alert.mode === 'close' && e.title !== ANY_CALL) ? now >= e.time + periodMs : true))
    .sort((a, b) => a.time - b.time)
    .filter((e) => {
      // every call of an alert() that asks for all of them counts; the others fire once per bar
      if (e.freq === 'all') return true;
      if (seen.has(e.time)) return false;
      seen.add(e.time);
      return true;
    });
}

// ------------------------------------------------------------------ the latest report of each script

export interface ScriptAlertSource {
  /** saved script name, the key of the script on the chart */
  script: string;
  title: string;
  symbol: string;
  alerts: AlertsOut;
  /** distance between the last bars, in ms */
  periodMs: number;
  /** open time of the last bar */
  lastBarTime: number;
}

const sources = new Map<string, ScriptAlertSource>();
const listeners = new Set<() => void>();
let snapshot: ScriptAlertSource[] = [];

function publish(): void {
  snapshot = [...sources.values()];
  for (const l of listeners) l();
}

/** a script reported its alerts; `null` takes the script off the list */
export function setScriptAlertSource(script: string, source: ScriptAlertSource | null): void {
  if (!source) {
    if (sources.delete(script)) publish();
    return;
  }
  const before = sources.get(script);
  sources.set(script, source);
  // a report that says the same as the last one does not wake the listeners
  if (before && JSON.stringify(before) === JSON.stringify(source)) return;
  publish();
}

/** a stable list: it changes only when a script reports something new */
export const getScriptAlertSources = (): ScriptAlertSource[] => snapshot;

export function subscribeScriptAlertSources(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
