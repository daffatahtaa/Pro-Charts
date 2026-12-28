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
  /** name of the copy of a script on a chart: while only the forming bar moves, a run under the same name calculates that bar alone */
  session?: string;
}

/** time a script may run; the worker is cut off a little later in case the script never checks */
export const SCRIPT_TIME_LIMIT_MS = 5000;
const HARD_STOP_GRACE_MS = 1500;

interface Pending {
  req: RunRequest;
  resolve: (r: RunResult) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let worker: Worker | null = null;
let workerUnavailable = false;
let seq = 0;
const pending = new Map<number, Pending>();

function fail(id: number, err: Error): void {
  const p = pending.get(id);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(id);
  p.reject(err);
}

function stopWorker(reason: string): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const id of [...pending.keys()]) fail(id, new PineError(reason));
}

function startWorker(): Worker | null {
  if (worker) return worker;
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  try {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<RunReply>) => {
      const reply = ev.data;
      const p = pending.get(reply.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(reply.id);
      if (reply.ok) p.resolve(reply.result);
      else p.reject(Object.assign(new PineError(reply.message, reply.line), { message: reply.message }));
    };
    w.onerror = () => {
      // the worker could not start: run in the page from now on, starting with what is waiting
      workerUnavailable = true;
      worker?.terminate();
      worker = null;
      for (const [id, p] of [...pending]) {
        clearTimeout(p.timer);
        pending.delete(id);
        runInPage(p.req).then(p.resolve, p.reject);
      }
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

export function runScript(input: RunInput, timeoutMs = SCRIPT_TIME_LIMIT_MS): Promise<RunResult> {
  const req: RunRequest = {
    id: ++seq,
    code: input.code,
    version: input.version,
    bars: toColumns(input.bars),
    ctx: input.ctx,
    inputs: input.inputs,
    requestData: input.requestData && Object.fromEntries(Object.entries(input.requestData).map(([k, v]) => [k, toColumns(v)])),
    timeoutMs,
    session: input.session,
  };
  const w = startWorker();
  if (!w) return runInPage(req);
  return new Promise<RunResult>((resolve, reject) => {
    const timer = setTimeout(() => stopWorker(`The script did not finish within ${Math.round(timeoutMs / 1000)} seconds and was stopped`), timeoutMs + HARD_STOP_GRACE_MS);
    pending.set(req.id, { req, resolve, reject, timer });
    w.postMessage(req);
  });
}

/** a copy of a script left the chart: let go of what was kept for its forming bar */
export function dropLive(session: string): void {
  forgetSession(session);
  worker?.postMessage({ forget: session });
}
