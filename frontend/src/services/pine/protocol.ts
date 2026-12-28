// What the page and the worker send each other, and the one function that serves a request. The same
// function runs inside the worker and, when no worker is available, in the page.

import { CompiledScript, compileScript } from './check';
import { deadlineIn, Live, run, runLive } from './interpreter';
import type { RunResult } from './outputs';
import type { Bar, ExecContext } from './values';
import type { PineVer } from './versions';

/** bars as one typed array per column, which is cheap to copy between threads */
export interface BarColumns {
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
}

export interface RunRequest {
  id: number;
  code: string;
  bars: BarColumns;
  ctx: ExecContext;
  /** the version of a script that has no `//@version` line */
  version?: PineVer;
  /** values of the script inputs, by position */
  inputs?: any[];
  /** bars of other symbols and timeframes by `symbol|seconds`, for request.security */
  requestData?: Record<string, BarColumns>;
  /** the bars still missing will not come: a failure of the script is reported, not held back */
  giveUp?: boolean;
  /** the script is stopped when it runs longer than this */
  timeoutMs: number;
  /**
   * Name of the copy of a script on a chart. The run of its last closed bar is kept under it, so a tick of
   * the forming bar calculates that bar alone.
   */
  session?: string;
}

/** a message that asks the worker to forget what it kept under a session name */
export interface ForgetRequest {
  forget: string;
}

export type RunReply =
  | { id: number; ok: true; result: RunResult }
  | { id: number; ok: false; message: string; line?: number };

export function toColumns(bars: ReadonlyArray<{ time: number; open: number; high: number; low: number; close: number; volume?: number }>): BarColumns {
  const n = bars.length;
  const c: BarColumns = {
    time: new Float64Array(n), open: new Float64Array(n), high: new Float64Array(n),
    low: new Float64Array(n), close: new Float64Array(n), volume: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    c.time[i] = b.time;
    c.open[i] = b.open;
    c.high[i] = b.high;
    c.low[i] = b.low;
    c.close[i] = b.close;
    c.volume[i] = b.volume ?? 0;
  }
  return c;
}

export function fromColumns(c: BarColumns): Bar[] {
  const out: Bar[] = new Array(c.time.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = { time: c.time[i], open: c.open[i], high: c.high[i], low: c.low[i], close: c.close[i], volume: c.volume[i] };
  }
  return out;
}

// ----------------------------------------------------------------- compiling

const cache = new Map<string, CompiledScript>();

/** compile a script, keeping the last few results so a recalculation does not parse again */
export function compileCached(code: string, assumed: PineVer = 1): CompiledScript {
  const key = `${assumed}\n${code}`;
  let s = cache.get(key);
  if (s) {
    cache.delete(key);
    cache.set(key, s);
    return s;
  }
  s = compileScript(code, assumed);
  cache.set(key, s);
  if (cache.size > 24) cache.delete(cache.keys().next().value as string);
  return s;
}

/** message without the "Line N: " prefix, which the interface shows separately */
export function plainMessage(message: string): string {
  return message.replace(/^Line \d+: /, '');
}

// ------------------------------------------------------------- the bar that is forming

const sessions = new Map<string, Live>();
const MAX_SESSIONS = 8;

export function forgetSession(session: string): void {
  sessions.delete(session);
}

/** compile and run one request; never throws */
export function serve(req: RunRequest): RunReply {
  try {
    const script = compileCached(req.code, req.version);
    const requestData: Record<string, Bar[]> = {};
    for (const [key, columns] of Object.entries(req.requestData ?? {})) requestData[key] = fromColumns(columns);
    const bars = fromColumns(req.bars);
    const opts = { inputs: req.inputs, requestData, giveUp: req.giveUp, deadline: deadlineIn(req.timeoutMs) };
    if (req.session === undefined) return { id: req.id, ok: true, result: run(script, bars, req.ctx, opts) };
    const { result, live } = runLive(sessions.get(req.session) ?? null, script, bars, req.ctx, opts);
    sessions.delete(req.session);
    if (live) {
      sessions.set(req.session, live);
      while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value as string);
    }
    return { id: req.id, ok: true, result };
  } catch (err) {
    const e = err as { message?: string; line?: number };
    return { id: req.id, ok: false, message: plainMessage(String(e?.message ?? err)), line: typeof e?.line === 'number' ? e.line : undefined };
  }
}
