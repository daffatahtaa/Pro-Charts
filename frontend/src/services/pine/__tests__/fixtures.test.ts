// Runs every script in fixtures/ and fixtures/user/ (the user's own scripts, ignored by git).
//
// A fixture states what it must do in a comment on its first lines:
//   // @expect version=5 plots=2 shapes=1 inputs=3 last0=55 warning=<regex> error=<regex> empty
// Counts are the number of outputs of each kind the run produced (labels, lines, boxes, tables,
// polylines and linefills are the ones still alive at the end); `lastN` is the value of the Nth
// plot on the last bar; `trades` and `closed` are the trades of a strategy, all and closed ones. A
// fixture without `error` or `empty` must draw something. A script in fixtures/user/ only has to
// compile and run.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { run } from '../interpreter';
import { CTX, makeBars } from './helpers';

const bars = makeBars(300);

function filesIn(sub: string): Array<{ name: string; src: string }> {
  const dir = new URL(sub, import.meta.url);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.pine'))
    .sort()
    .map((name) => ({ name, src: readFileSync(new URL(name, dir), 'utf8') }));
}

function expectations(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const m = /^\/\/ @expect\s+(.*)$/m.exec(src);
  if (!m) return out;
  for (const tok of m[1].trim().split(/\s+/)) {
    const eq = tok.indexOf('=');
    if (eq < 0) out[tok] = '';
    else out[tok.slice(0, eq)] = tok.slice(eq + 1);
  }
  return out;
}

const COUNTS = ['plots', 'hlines', 'fills', 'shapes', 'bgcolors', 'barcolors', 'candles'] as const;
const DRAWN = ['labels', 'lines', 'boxes', 'tables', 'polylines', 'linefills'] as const;

describe('fixtures', () => {
  const fixtures = filesIn('./fixtures/');

  it('has at least 25 fixtures covering every version', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(25);
    const versions = new Set(fixtures.map((f) => expectations(f.src).version));
    for (const v of ['1', '2', '3', '4', '5', '6']) expect(versions.has(v)).toBe(true);
  });

  for (const { name, src } of fixtures) {
    it(name, () => {
      const exp = expectations(src);
      if (exp.error !== undefined) {
        expect(() => run(compileScript(src), bars, CTX)).toThrow(new RegExp(exp.error));
        return;
      }
      const script = compileScript(src);
      if (exp.version) expect(script.version).toBe(Number(exp.version));
      if (exp.inputs !== undefined) expect(script.inputs.length).toBe(Number(exp.inputs));
      const result = run(script, bars, CTX);
      for (const k of COUNTS) if (exp[k] !== undefined) expect(result[k].length, k).toBe(Number(exp[k]));
      for (const k of DRAWN) if (exp[k] !== undefined) expect(result.drawings[k].length, k).toBe(Number(exp[k]));
      if (exp.trades !== undefined) expect(result.strategy?.trades.length, 'trades').toBe(Number(exp.trades));
      if (exp.closed !== undefined) expect(result.strategy?.stats.all.totalClosed, 'closed trades').toBe(Number(exp.closed));
      for (const [k, v] of Object.entries(exp)) {
        const m = /^last(\d+)$/.exec(k);
        if (m) expect(result.plots[Number(m[1])].values[bars.length - 1], k).toBeCloseTo(Number(v), 6);
      }
      if (exp.warning !== undefined) expect(result.warnings.join('\n')).toMatch(new RegExp(exp.warning));
      if (exp.empty !== undefined) expect(result.explain.length, 'explains why nothing is drawn').toBeGreaterThan(0);
      else expect(result.explain, 'draws something').toEqual([]);
    });
  }
});

describe('user fixtures', () => {
  const own = filesIn('./fixtures/user/');
  if (own.length === 0) it('has no scripts of its own to run', () => expect(own).toEqual([]));
  for (const { name, src } of own) {
    it(`${name} compiles and runs`, () => {
      expect(() => run(compileScript(src), bars, CTX)).not.toThrow();
    });
  }
});
