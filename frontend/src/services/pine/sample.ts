// Generated candles for dry runs (editor check, tests of the renderer): a seeded random walk, so
// the same call always gives the same bars.

import type { Bar } from './values';

export function sampleBars(n: number, seed = 7, start = Date.UTC(2025, 0, 6), stepSec = 900): Bar[] {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bars: Bar[] = [];
  let price = 100;
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = open + (rnd() - 0.5) * 2 + Math.sin(i / 17) * 0.4;
    const high = Math.max(open, close) + rnd() * 0.8;
    const low = Math.min(open, close) - rnd() * 0.8;
    bars.push({ time: start + i * stepSec * 1000, open, high, low, close, volume: 100 + Math.floor(rnd() * 900) });
    price = close;
  }
  return bars;
}
