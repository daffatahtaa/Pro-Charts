// Runs a script in the worker and gives back its result. A script that does not answer in time is
// stopped for good by terminating the worker, a new one starts with the next request. Where there is no
// worker (tests, very old browsers) the script runs in the page, with the same time limit checked
// between statements.

import { PineError } from './values';
import type { Bar, ExecContext } from './values';
import type { RunResult } from './outputs';
import type { PineVer } from './versions';
import { forgetSession, RunReply, RunRequest, serve, toColumns } from './protocol';

export interface RunInput {
  code: string;
  /** the version of a script that has no `//@version` line */
  version?: PineVer;
  bars: ReadonlyArray<Bar>;
  ctx: ExecContext;
  inputs?: any[];
  /** bars of other symbols and timeframes by `symbol|seconds`, for request.security */
  requestData?: Record<string, ReadonlyArray<Bar>>;
  /** the bars of other symbols still missing will not come: a failure of the script is reported, not held back to run again with them */
  giveUp?: boolean;
  /** name of the copy of a script on a chart: while only the forming bar moves, a run under the same name calculates that bar alone */
  session?: string;
}

/** time a script may run; the worker is cut off a little later in case the script never checks */
export const SCRIPT_TIME_LIMIT_MS = 5000;
const HARD_STOP_GRACE_MS = 1500;

interface Pending {
  req: RunRequest;
  timeoutMs: number;
  resolve: (r: RunResult) => void;
  reject: (e: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
}

let worker: Worker | null = null;
let workerUnavailable = false;
/** the worker has answered once: an error after that is a crash, not a worker that cannot start */
let workerWorked = false;
let seq = 0;
/** the worker takes one script at a time, so only one is sent: its time limit starts when it does and not while it waits behind another */
let running: Pending | null = null;
const waiting: Pending[] = [];

function finish(p: Pending): void {
  clearTimeout(p.timer);
  if (running === p) running = null;
}

/** the worker is dropped, and so is the script it was running; the ones waiting go to a new worker */
function stopWorker(reason: string): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  const p = running;
  if (p) {
    finish(p);
    p.reject(new PineError(reason));
  }
  pump();
}

function startWorker(): Worker | null {
  if (worker) return worker;
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  try {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<RunReply>) => {
      const reply = ev.data;
      const p = running;
      if (!p || p.req.id !== reply.id) return;
      workerWorked = true;
      finish(p);
      if (reply.ok) p.resolve(reply.result);
      else p.reject(Object.assign(new PineError(reply.message, reply.line), { message: reply.message }));
      pump();
    };
    w.onerror = () => {
      const cannotStart = !workerWorked;
      // a worker that never started means none will: run in the page from now on, starting with what is waiting
      if (cannotStart) workerUnavailable = true;
      worker?.terminate();
      worker = null;
      const p = running;
      if (p) {
        finish(p);
        if (cannotStart) runInPage(p.req).then(p.resolve, p.reject);
        else p.reject(new PineError('The script engine stopped unexpectedly; the script runs again on the next calculation'));
      }
      pump();
    };
    worker = w;
    return w;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

function runInPage(req: RunRequest): Promise<RunResult> {
  const reply = serve(req);
  if (reply.ok) return Promise.resolve(reply.result);
  return Promise.reject(Object.assign(new PineError(reply.message, reply.line), { message: reply.message }));
}

/** send the next script to the worker when it is free, or run it in the page when there is no worker */
function pump(): void {
  while (!running && waiting.length > 0) {
    const p = waiting.shift() as Pending;
    const w = startWorker();
    if (!w) {
      runInPage(p.req).then(p.resolve, p.reject);
      continue;
    }
    running = p;
    p.timer = setTimeout(() => stopWorker(`The script did not finish within ${Math.round(p.timeoutMs / 1000)} seconds and was stopped`), p.timeoutMs + HARD_STOP_GRACE_MS);
    w.postMessage(p.req);
  }
}

export function runScript(input: RunInput, timeoutMs = SCRIPT_TIME_LIMIT_MS): Promise<RunResult> {
  const req: RunRequest = {
    id: ++seq,
    code: input.code,
    version: input.version,
    bars: toColumns(input.bars),
    ctx: input.ctx,
    inputs: input.inputs,
    requestData: input.requestData && Object.fromEntries(Object.entries(input.requestData).map(([k, v]) => [k, toColumns(v)])),
    giveUp: input.giveUp,
    timeoutMs,
    session: input.session,
  };
  return new Promise<RunResult>((resolve, reject) => {
    waiting.push({ req, timeoutMs, resolve, reject });
    pump();
  });
}

/** a copy of a script left the chart: let go of what was kept for its forming bar */
export function dropLive(session: string): void {
  forgetSession(session);
  worker?.postMessage({ forget: session });
}
