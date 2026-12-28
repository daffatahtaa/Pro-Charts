// A bar of a longer timeframe opens where the exchange opens it: a day at midnight, a week on Monday, a
// month on the 1st. timeframe.change() and time() must agree with request.security() on that.

import { describe, expect, it } from 'vitest';
import { makeBars, plotValues, runPine } from './helpers';

// hourly bars from Monday 2024-01-01 00:00 UTC
const bars = makeBars(800);
const head = '//@version=6\nindicator("t")\n';
const run = (body: string) => plotValues(runPine(head + body, bars).result);
const changes = (tf: string) => run(`plot(timeframe.change("${tf}") ? 1 : 0)`).flatMap((v, i) => (v ? [i] : []));

describe('timeframe.change()', () => {
  it('starts a new week on Monday', () => {
    expect(changes('W')).toEqual([0, 168, 336, 504, 672]);
  });

  it('starts a new day at midnight', () => {
    expect(changes('D').slice(0, 4)).toEqual([0, 24, 48, 72]);
  });

  it('starts a new month on the 1st', () => {
    expect(changes('M')).toEqual([0, 744]);
  });

  it('starts a new bar of the chart timeframe on every bar', () => {
    expect(run('plot(timeframe.change(timeframe.period) ? 1 : 0)').every((v) => v === 1)).toBe(true);
  });
});

describe('time() of a longer timeframe', () => {
  it('opens a week on Monday, also for several weeks', () => {
    for (const tf of ['W', '2W']) {
      for (const t of run(`plot(time("${tf}"))`)) {
        const d = new Date(t);
        expect([tf, d.getUTCDay(), d.getUTCHours()]).toEqual([tf, 1, 0]);
      }
    }
  });
});
