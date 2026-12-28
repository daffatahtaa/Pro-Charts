import { compileScript } from '../check';
import { run, RunOptions } from '../interpreter';
import type { RunResult } from '../outputs';
import type { Bar, ExecContext } from '../values';

/** deterministic random-walk candles, one hour apart starting on a Monday */
export function makeBars(n = 300, seed = 7): Bar[] {
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const bars: Bar[] = [];
  let price = 100;
  const t0 = Date.UTC(2024, 0, 1, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = open + (rnd() - 0.5) * 2;
    const high = Math.max(open, close) + rnd() * 0.8;
    const low = Math.min(open, close) - rnd() * 0.8;
    bars.push({ time: t0 + i * 3600000, open, high, low, close, volume: 1000 + Math.floor(rnd() * 500) });
    price = close;
  }
  return bars;
}

export const CTX: ExecContext = { symbol: 'EURUSD', description: 'Euro / US Dollar', digits: 5, point: 0.00001, category: 'forex', timezone: 'UTC', timeframe: '60' };

export function runPine(src: string, bars: Bar[] = makeBars(), opts: RunOptions = {}, ctx: ExecContext = CTX): { result: RunResult; bars: Bar[] } {
  const script = compileScript(src);
  return { result: run(script, bars, ctx, opts), bars };
}

/** values of the first plot, as a plain array */
export const plotValues = (r: RunResult, i = 0): number[] => Array.from(r.plots[i].values);
