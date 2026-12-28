import { beforeEach, describe, expect, it, vi } from 'vitest';

const { registered } = vi.hoisted(() => ({ registered: [] as string[] }));
vi.mock('klinecharts', () => ({ registerIndicator: (t: { name: string }) => registered.push(t.name) }));

import {
  compileAndRegisterPineScript, deleteSavedPineIndicator, getSavedPineIndicators, hasPineForceOverlay, mountPine,
  PINE_STARTER_TEMPLATES, unmountPine, validatePineScript,
} from '../../pineEngine';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const v6 = (body: string, overlay = false) => `//@version=6\nindicator("Mine", shorttitle="M", overlay=${overlay})\n${body}`;

beforeEach(() => { store.clear(); registered.length = 0; });

describe('checking a script in the editor', () => {
  it('describes a good script the way the indicator dialog reads it', () => {
    const r = validatePineScript(v6('len = input.int(14, "Length")\nplot(ta.sma(close, len), "SMA")\nhline(50)\nplotshape(close > open)\nbgcolor(na)', true));
    expect(r.ok).toBe(true);
    expect(r.parsed).toMatchObject({ version: 6, title: 'Mine', shortTitle: 'M', isMain: true });
    expect(r.parsed!.inputs).toMatchObject([{ title: 'Length', type: 'int', defaultVal: 14 }]);
    expect(r.parsed!.plots).toEqual([{ title: 'SMA' }]);
    expect([r.parsed!.hlines, r.parsed!.shapes, r.parsed!.fills, r.parsed!.plotCandles].map((a) => a.length)).toEqual([1, 1, 0, 0]);
  });

  it('accepts a script that draws nothing and says so', () => {
    const r = validatePineScript(v6('x = close * 2'));
    expect(r.ok).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/draws nothing/);
  });

  it('reports a syntax error as a parse error with its line', () => {
    const r = validatePineScript(v6('x = (close +\nplot(x'));
    expect(r).toMatchObject({ ok: false, phase: 'parse' });
    expect(r.error).toMatch(/^Line \d+:/);
  });

  it('rejects a name that is not Pine', () => {
    const r = validatePineScript(v6('x = globalThis.process\nplot(close)'));
    expect(r).toMatchObject({ ok: false, phase: 'parse' });
    expect(r.error).toMatch(/^Line 3:/);
  });

  it('refuses a library, which cannot be drawn', () => {
    const r = validatePineScript('//@version=6\nlibrary("lib")\nexport f(x) => x');
    expect(r).toMatchObject({ ok: false, phase: 'parse' });
  });

  it('catches an error that only shows when the script runs', () => {
    const r = validatePineScript(v6('x = array.new_float(0)\nplot(array.get(x, 3))'));
    expect(r).toMatchObject({ ok: false, phase: 'runtime' });
    expect(r.error).toMatch(/^Line 4:.*out of bounds/);
  });

  it('does not call a slow script broken', () => {
    expect(validatePineScript(v6('s = 0.0\nfor i = 0 to 200000\n    s += math.sqrt(i)\nplot(s)')).ok).toBe(true);
  });

  it('compiles every starter template', () => {
    for (const t of PINE_STARTER_TEMPLATES) expect(validatePineScript(t.code), t.label).toMatchObject({ ok: true });
  });
});

describe('saved scripts', () => {
  it('saves, updates and deletes by id', () => {
    const first = compileAndRegisterPineScript(v6('plot(close)'));
    expect(first.name).toMatch(/^PINE_/);
    expect(getSavedPineIndicators()).toHaveLength(1);
    const again = compileAndRegisterPineScript(v6('plot(open)\nplot(close)'), first.id);
    expect(again).toMatchObject({ id: first.id, name: first.name });
    expect(getSavedPineIndicators()).toHaveLength(1);
    expect(getSavedPineIndicators()[0].plots).toHaveLength(2);
    deleteSavedPineIndicator(first.id);
    expect(getSavedPineIndicators()).toEqual([]);
  });

  it('refuses to save a script that does not compile and says why', () => {
    expect(() => compileAndRegisterPineScript(v6('plot('))).toThrow(/Line \d+/);
    expect(getSavedPineIndicators()).toEqual([]);
  });
});

describe('putting a script on a chart', () => {
  it('knows which scripts need a part on the main chart', () => {
    const own = compileAndRegisterPineScript(v6('plot(close)'));
    const forced = compileAndRegisterPineScript(v6('plot(close, force_overlay=true)'));
    const colored = compileAndRegisterPineScript(v6('barcolor(close > open ? color.green : na)\nplot(close)'));
    const overlay = compileAndRegisterPineScript(v6('plot(close, force_overlay=true)', true));
    expect([own, forced, colored, overlay].map((s) => hasPineForceOverlay(s.name))).toEqual([false, true, true, false]);
    expect(hasPineForceOverlay('RSI')).toBe(false);
  });

  it('registers a name of its own for every copy, and a second one for the main-chart part', () => {
    const forced = compileAndRegisterPineScript(v6('plot(close, force_overlay=true)\nplot(low)'));
    const a = mountPine(forced.name)!;
    const b = mountPine(forced.name)!;
    expect(a.name).not.toBe(b.name);
    expect(a.mainName).toBeDefined();
    expect(registered).toEqual(expect.arrayContaining([a.name, a.mainName, b.name, b.mainName]));
    unmountPine(a.name);
    unmountPine(b.name);
  });

  it('leaves built-in indicators alone', () => {
    expect(mountPine('RSI')).toBeNull();
    expect(registered).toEqual([]);
  });
});
