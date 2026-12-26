import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { runPine } from './helpers';

// pineRuntime.ts is the old engine; it goes away with the last part of the rewrite
const OLD_ENGINE = new Set(['pineRuntime.ts']);

describe('no dynamic code execution', () => {
  const dir = new URL('../', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !OLD_ENGINE.has(f));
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
});
