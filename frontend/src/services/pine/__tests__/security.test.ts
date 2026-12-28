import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { deadlineIn, run } from '../interpreter';
import { CTX, makeBars, runPine } from './helpers';

describe('no dynamic code execution', () => {
  const dir = new URL('../', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('looks at the engine files', () => {
    expect(files).toEqual(expect.arrayContaining(['lexer.ts', 'parser.ts', 'check.ts', 'interpreter.ts', 'builtins.ts']));
  });

  for (const f of files) {
    it(`${f} has no eval, Function constructor or string timers`, () => {
      const src = strip(readFileSync(new URL(f, dir), 'utf8'));
      expect(src).not.toMatch(/\beval\s*\(/);
      expect(src).not.toMatch(/\bnew\s+Function\b/);
      expect(src).not.toMatch(/(^|[^\w.])Function\s*\(/);
      expect(src).not.toMatch(/\bset(Timeout|Interval)\s*\(\s*['"`]/);
    });
  }

  it('the entry point has none either', () => {
    const src = strip(readFileSync(new URL('../../pineEngine.ts', import.meta.url), 'utf8'));
    expect(src).not.toMatch(/\beval\s*\(|\bnew\s+Function\b/);
  });
});

describe('names that are not Pine are rejected before the script runs', () => {
  const header = '//@version=6\nindicator("t")\n';
  const blocked: Array<[string, string]> = [
    ['x = globalThis.process', 'globalThis'],
    ['x = window.location', 'window'],
    ['x = document.cookie', 'document'],
    ['x = process.env', 'process'],
    ['x = require("fs")', 'require'],
    ['x = eval("1")', 'eval'],
    ['x = Function("return 1")()', 'Function'],
    ['x = constructor', 'constructor'],
    ['x = __proto__', '__proto__'],
    ['x = toString()', 'toString'],
    ['x = valueOf()', 'valueOf'],
    ['x = hasOwnProperty("a")', 'hasOwnProperty'],
    ['x = close.constructor', 'constructor'],
    ['x = array.constructor', 'constructor'],
    ['x = fetch("https://example.com")', 'fetch'],
    ['x = this', 'this'],
  ];
  for (const [line, word] of blocked) {
    it(`rejects \`${line}\` with its line number`, () => {
      expect(() => compileScript(`${header}${line}\nplot(close)`)).toThrow(new RegExp(`Line 3.*${word}`));
    });
  }

  it('also rejects them in older versions, where bare names are renamed', () => {
    expect(() => compileScript('//@version=3\nstudy("t")\nx = constructor\nplot(close)')).toThrow(/Line 3/);
    expect(() => compileScript('study("t")\nx = toString()\nplot(close)')).toThrow(/Line 2/);
  });

  it('does not let a script reach inherited members through its own objects', () => {
    const src = `${header}type P\n    float x = 1\np = P.new()\nplot(p.constructor)`;
    expect(() => runPine(src)).toThrow(/Line 6/);
    const poke = `${header}type P\n    float x = 1\np = P.new()\np.__proto__ := 5\nplot(close)`;
    expect(() => runPine(poke)).toThrow(/Line 6/);
  });
});

describe('a running script is bounded', () => {
  it('stops an endless loop with the line of the loop', () => {
    const src = '//@version=6\nindicator("t")\nwhile true\n    x = 1\nplot(close)';
    expect(() => runPine(src)).toThrow(/Line \d.*(too long|stopped)/);
  });

  it('stops a script whose every bar does one heavy thing within a bar or two of the deadline', () => {
    const script = compileScript('//@version=6\nindicator("t")\na = array.new_float(100000, 0.0)\nplot(array.size(a))');
    const started = Date.now();
    expect(() => run(script, makeBars(20000), CTX, { deadline: deadlineIn(30) })).toThrow(/took too long/);
    expect(Date.now() - started).toBeLessThan(250);
  });

  describe('a collection', () => {
    const body = (code: string) => () => runPine(`//@version=6\nindicator("t")\n${code}\nplot(close)`);

    it('can have 100000 elements and not one more, as in the reference', () => {
      expect(body('a = array.new_float(100000, 0.0)')).not.toThrow();
      expect(body('a = array.new_float(100001, 0.0)')).toThrow(/100000/);
      expect(body('a = array.new<int>(1000000)')).toThrow(/100000/);
      expect(body('a = array.new_string(5000000, "x")')).toThrow(/100000/);
    });

    it('applies the same limit to the elements of a matrix', () => {
      expect(body('m = matrix.new<float>(250, 400, 0.0)')).not.toThrow();
      expect(body('m = matrix.new<float>(250, 401, 0.0)')).toThrow(/100000/);
    });

    it('stops an array that grows past it', () => {
      expect(body('a = array.new_float(99999, 0.0)\narray.push(a, 1.0)')).not.toThrow();
      expect(body('a = array.new_float(100000, 0.0)\narray.push(a, 1.0)')).toThrow(/100000/);
      expect(body('a = array.new_float(60000, 0.0)\nb = array.copy(a)\narray.concat(a, b)')).toThrow(/100000/);
    });
  });

  describe('a string', () => {
    const length = (code: string): number => {
      const plot = runPine(`//@version=6\nindicator("t")\nplot(str.length(${code}))`).result.plots[0].values;
      return plot[plot.length - 1];
    };
    const body = (code: string) => () => runPine(`//@version=6\nindicator("t")\n${code}\nplot(close)`);

    it('is built by str.repeat up to the 40960 characters of the reference, and not past it', () => {
      expect(length('str.repeat("a", 40960)')).toBe(40960);
      expect(length('str.repeat("ab", 3, "-")')).toBe(8);
      expect(length('str.repeat("a", 0)')).toBe(0);
      expect(body('s = str.repeat("a", 40961)')).toThrow(/at most 40960 characters/);
      expect(body('s = str.repeat("abc", 5000000)')).toThrow(/at most 40960 characters/);
      expect(body('s = str.repeat("a", 3000, "xxxxxxxxxxxxxx")')).toThrow(/at most 40960 characters/);
    });

    it('is not built by a repeat that adds nothing to it, however many times it repeats', () => {
      expect(length('str.repeat("", 5000000)')).toBe(0);
    });
  });

  it('does not run a regular expression while a script is only being checked', () => {
    const src = '//@version=6\nindicator("t")\nplot(str.length(str.match("abc", "b")))';
    const lengthOf = (checking?: boolean) => {
      const values = run(compileScript(src), makeBars(5), CTX, checking ? { checking } : {}).plots[0].values;
      return values[values.length - 1];
    };
    expect(lengthOf()).toBe(1);
    expect(lengthOf(true)).toBe(0);
  });
});
