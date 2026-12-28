// The app keeps the defaults of a script's inputs and hands them back to the run as the values of
// the inputs (the settings dialog, a new copy on the chart, a saved script). A script must give the
// same result with its own defaults as without any: the recorded default has to be the real one.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { run } from '../interpreter';
import { CTX, makeBars, plotValues } from './helpers';

const bars = makeBars(150);

/** a run of the whole result as text, typed arrays and NaN included */
const digest = (r: unknown): string =>
  JSON.stringify(r, (_k, v) => (ArrayBuffer.isView(v) ? Array.from(v as any) : typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

function both(src: string) {
  const script = compileScript(src);
  const plain = run(script, bars, CTX);
  const again = run(script, bars, CTX, { inputs: script.inputs.map((i) => i.defaultVal) });
  return { script, plain, again };
}

describe('the defaults of the inputs', () => {
  it.each([
    ['v4 input(close)', '//@version=4\nstudy("t")\nsrc = input(close, title="Source")\nplot(sma(src, 5))', 'close'],
    ['v4 input(hl2, type=source)', '//@version=4\nstudy("t")\nsrc = input(hl2, title="Source", type=input.source)\nplot(sma(src, 5))', 'hl2'],
    ['v3 input(close, type=source)', '//@version=3\nstudy("t")\nsrc = input(close, type=source)\nplot(sma(src, 5))', 'close'],
    ['v3 input(open, title, source)', '//@version=3\nstudy("t")\nsrc = input(open, "Source", type=source)\nplot(sma(src, 5))', 'open'],
    ['v5 input(open, title)', '//@version=5\nindicator("t")\nsrc = input(open, "Source")\nplot(ta.sma(src, 5))', 'open'],
    ...['open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'].map((n) => [`v5 input.source(${n})`, `//@version=5\nindicator("t")\nsrc = input.source(${n}, "Source")\nplot(ta.sma(src, 5))`, n]),
  ])('%s is a source input that defaults to the series that was named', (_name, src, series) => {
    const { script, plain, again } = both(src as string);
    expect(script.inputs[0]).toMatchObject({ type: 'source', defaultVal: series });
    expect(plotValues(again)).toEqual(plotValues(plain));
    expect(plotValues(plain).some((v) => Number.isFinite(v) && v !== 0)).toBe(true);
  });

  it.each([
    ['a product', 'input.int(7 * 2)', 'int', 14],
    ['a constant', 'input.int(LEN)', 'int', 14],
    ['a sum of constants', 'input.int(LEN + 1)', 'int', 15],
    ['a negative number', 'input.int(-3)', 'int', -3],
    ['a division', 'input.float(1.0 / 3)', 'float', 1 / 3],
    ['a power of two', 'input.float(math.pow(2, 4))', 'float', 16],
    ['a condition', 'input.int(true ? 5 : 6)', 'int', 5],
    ['a join of strings', 'input.string("x" + "y")', 'string', 'xy'],
    ['a negation', 'input.bool(not false)', 'bool', true],
    ['a colour with transparency', 'input.color(color.new(color.red, 80))', 'color', 'rgba(242, 54, 69, 0.2)'],
    ['a colour made of channels', 'input.color(color.rgb(10, 20, 30))', 'color', 'rgba(10, 20, 30, 1)'],
  ])('%s', (_name, call, type, expected) => {
    const src = `//@version=6\nindicator("t")\nconst int LEN = 14\nx = ${call}\nplot(1)`;
    const { script } = both(src);
    expect(script.inputs[0].type).toBe(type);
    if (typeof expected === 'number') expect(script.inputs[0].defaultVal as number).toBeCloseTo(expected, 12);
    else expect(script.inputs[0].defaultVal).toBe(expected);
  });

  it('is the real value of a constant that is declared without a keyword, in every version', () => {
    const { script, plain, again } = both('//@version=5\nindicator("t")\nLEN = 14\nlen = input.int(LEN, "Length")\nplot(ta.sma(close, len))');
    expect(script.inputs[0].defaultVal).toBe(14);
    expect(plotValues(again)).toEqual(plotValues(plain));
    expect(plotValues(plain)[100]).toBeCloseTo(bars.slice(87, 101).reduce((s, b) => s + b.close, 0) / 14, 9);
  });

  it('gives no override when a default cannot be known before the script runs', () => {
    // not legal Pine (a default must be a constant), but it must not turn into a made-up value
    const { script, plain, again } = both('//@version=5\nindicator("t")\nlen = input.int(math.round(close / 10), "Length")\nplot(len)');
    expect(script.inputs).toHaveLength(1);
    expect(digest(again)).toBe(digest(plain));
  });

  it('gives the same result with the defaults as without for every script of the fixtures', () => {
    const dir = new URL('./fixtures/', import.meta.url);
    const files = [...readdirSync(dir), ...(existsSync(new URL('user/', dir)) ? readdirSync(new URL('user/', dir)).map((f) => `user/${f}`) : [])].filter((f) => f.endsWith('.pine'));
    expect(files.length).toBeGreaterThan(40);
    const different: string[] = [];
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      if (/@expect[^\n]*\berror=/.test(src) || /^\s*library\s*\(/m.test(src)) continue;
      const { plain, again } = both(src);
      if (digest(again) !== digest(plain)) different.push(f);
    }
    expect(different).toEqual([]);
  });
});
