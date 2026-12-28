import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunReply, RunRequest } from '../protocol';
import { serve } from '../protocol';
import { sampleBars } from '../sample';

/** stands in for the browser's Worker: answers like the real worker, or never answers, or fails to start */
let mode: 'answer' | 'hang' | 'crash' | 'slow' = 'answer';
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((ev: { data: RunReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  /** a slow worker takes the requests one after the other, 3 seconds each, as the real one takes them in turn */
  private busy: Promise<void> = Promise.resolve();
  constructor() { FakeWorker.all.push(this); }
  postMessage(req: RunRequest) {
    if (mode === 'hang') return;
    if (mode === 'slow') {
      this.busy = this.busy.then(() => new Promise<void>((done) => setTimeout(() => { this.onmessage?.({ data: serve(req) }); done(); }, 3000)));
      return;
    }
    setTimeout(() => (mode === 'crash' ? this.onerror?.() : this.onmessage?.({ data: serve(req) })), 0);
  }
  terminate() { this.terminated = true; }
}

const bars = sampleBars(80);
const ctx = { symbol: 'T', timeframe: '15', timezone: 'UTC' };
const input = (code: string) => ({ code, bars, ctx });
const SIMPLE = '//@version=6\nindicator("t")\nplot(close)';
const ENDLESS = '//@version=6\nindicator("t")\nwhile true\n    x = 1\nplot(close)';

async function load() {
  vi.resetModules();
  return (await import('../workerClient')).runScript;
}

beforeEach(() => { mode = 'answer'; FakeWorker.all = []; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('script worker client', () => {
  it('runs the script in the worker and hands back its outputs', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    const result = await runScript(input(SIMPLE));
    expect(FakeWorker.all).toHaveLength(1);
    expect(result.plots[0].values[10]).toBe(bars[10].close);
  });

  it('turns a script error into a rejection that carries the line', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    await expect(runScript(input('//@version=6\nindicator("t")\nx = array.new_float(0)\nplot(array.get(x, 1))'))).rejects.toMatchObject({ line: 4, message: expect.stringMatching(/out of bounds/) });
  });

  it('terminates a worker that does not answer in time and starts a new one for the next script', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    mode = 'hang';
    const stuck = expect(runScript(input(SIMPLE), 50)).rejects.toThrow(/did not finish/);
    await vi.advanceTimersByTimeAsync(5000);
    await stuck;
    expect(FakeWorker.all[0].terminated).toBe(true);
    mode = 'answer';
    const next = runScript(input(SIMPLE), 50);
    await vi.advanceTimersByTimeAsync(10);
    await expect(next).resolves.toMatchObject({ n: 80 });
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('counts the time limit of a script from when it starts to run, not from when it was asked for', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    mode = 'slow';
    // three scripts of 3 seconds each with a limit of 2 (plus the grace of 1.5): the last one waits 6 seconds for its turn
    const runs = [1, 2, 3].map(() => runScript(input(SIMPLE), 2000));
    const settled = Promise.allSettled(runs);
    await vi.advanceTimersByTimeAsync(10000);
    expect((await settled).map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('lets only the script that hung fail, and runs the ones that waited behind it on a new worker', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    mode = 'hang';
    const stuck = runScript(input(SIMPLE), 50);
    const behind = runScript(input(SIMPLE), 50);
    const failure = expect(stuck).rejects.toThrow(/did not finish/);
    mode = 'answer';
    await vi.advanceTimersByTimeAsync(5000);
    await failure;
    await expect(behind).resolves.toMatchObject({ n: 80 });
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[0].terminated).toBe(true);
  });

  it('starts a new worker after one that had been working crashes, and does not give up on workers', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    await expect(runScript(input(SIMPLE))).resolves.toMatchObject({ n: 80 });
    mode = 'crash';
    await expect(runScript(input(SIMPLE))).rejects.toThrow(/stopped unexpectedly/);
    expect(FakeWorker.all[0].terminated).toBe(true);
    mode = 'answer';
    await expect(runScript(input(SIMPLE))).resolves.toMatchObject({ n: 80 });
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('runs in the page when there is no Worker, and an endless loop stops at the limit with its line', async () => {
    const runScript = await load();
    await expect(runScript(input(SIMPLE))).resolves.toMatchObject({ n: 80 });
    await expect(runScript(input(ENDLESS), 100)).rejects.toMatchObject({ line: expect.any(Number), message: expect.stringMatching(/too long/) });
  });

  it('answers from the page when the worker cannot start, and keeps doing so', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const runScript = await load();
    mode = 'crash';
    await expect(runScript(input(SIMPLE))).resolves.toMatchObject({ n: 80 });
    expect(FakeWorker.all[0].terminated).toBe(true);
    await expect(runScript(input(SIMPLE))).resolves.toMatchObject({ n: 80 });
    expect(FakeWorker.all).toHaveLength(1);
  });
});
