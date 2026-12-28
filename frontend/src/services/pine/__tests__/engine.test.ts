import { beforeEach, describe, expect, it, vi } from 'vitest';

const { registered, templates } = vi.hoisted(() => ({ registered: [] as string[], templates: new Map<string, any>() }));
vi.mock('klinecharts', () => ({ registerIndicator: (t: { name: string }) => { registered.push(t.name); templates.set(t.name, t); } }));

import type { KLineData } from 'klinecharts';
import { sampleBars } from '../sample';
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

  it('does not run the regular expressions of a script, which nothing could interrupt', () => {
    // (a+)+$ takes time that doubles with every `a` when the text ends in something else
    const exec = vi.spyOn(RegExp.prototype, 'exec');
    try {
      expect(validatePineScript(v6('plot(str.length(str.match("aaaaaa!", "(a+)+$")))')).ok).toBe(true);
      expect(exec.mock.contexts.some((re) => (re as RegExp).source === '(a+)+$')).toBe(false);
    } finally {
      exec.mockRestore();
    }
  });

  it('still takes a pattern that is not a regular expression for no match', () => {
    expect(validatePineScript(v6('plot(str.length(str.match("abc", "(")))')).ok).toBe(true);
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

describe('scripts without a version line', () => {
  const klines: KLineData[] = sampleBars(60).map((b) => ({ timestamp: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }));
  /** the value the first plot of a copy of a saved script draws on the last bar */
  const drawn = async (name: string): Promise<number> => {
    const mounted = mountPine(name)!;
    const rows = await templates.get(mounted.name).calc(klines, { calcParams: [] });
    unmountPine(mounted.name);
    return rows.__run.plots[0].values[klines.length - 1];
  };
  /** a record as an earlier build stored it: the version is the one of the script, the code has no version line */
  const stored = (version: number | undefined, code: string) => {
    const rec = { id: 'old', name: 'PINE_OLD', version, title: 'Old', shortTitle: 'Old', isMain: false, code, inputs: [], plots: [{ title: 'p' }], hlines: [], updatedAt: 1 };
    store.set('tv_custom_pine_indicators_v1', JSON.stringify([rec]));
  };

  it('are read as version 1 in the editor, as the Pine reference does', () => {
    expect(validatePineScript('study("T")\nplot(5 / 2)').parsed).toMatchObject({ version: 1 });
  });

  it('run as the version their record says when they are put on a chart, version 6 when it says none', async () => {
    stored(6, 'indicator("T")\nplot(5 / 2)');
    expect(await drawn('PINE_OLD')).toBe(2.5);
    stored(undefined, 'indicator("T")\nplot(5 / 2)');
    expect(await drawn('PINE_OLD')).toBe(2.5);
    stored(5, 'indicator("T")\nplot(5 / 2)');
    expect(await drawn('PINE_OLD')).toBe(2);
  });

  it('keep running as version 1 when that is how they were saved', async () => {
    const saved = compileAndRegisterPineScript('study("T")\nplot(5 / 2)');
    expect(saved.version).toBe(1);
    expect(await drawn(saved.name)).toBe(2);
  });

  it('keep their version when they are edited and saved again', async () => {
    stored(6, 'indicator("T")\nplot(5 / 2)');
    expect(await drawn('PINE_OLD')).toBe(2.5);
    // the editor reads the text as the version of the script it is open on, and saving keeps that version
    const edited = 'indicator("T, edited")\nplot(5 / 2)\nplot(close)';
    expect(validatePineScript(edited, 'old').parsed).toMatchObject({ version: 6 });
    expect(compileAndRegisterPineScript(edited, 'old')).toMatchObject({ id: 'old', version: 6 });
    expect(getSavedPineIndicators()[0].version).toBe(6);
    expect(await drawn('PINE_OLD')).toBe(2.5);

    // a record that has no version at all runs as version 6, and is saved as that
    stored(undefined, 'indicator("T")\nplot(5 / 2)');
    expect(compileAndRegisterPineScript(edited, 'old').version).toBe(6);
    expect(await drawn('PINE_OLD')).toBe(2.5);

    // one saved as version 1 stays version 1
    stored(1, 'study("T")\nplot(5 / 2)');
    expect(compileAndRegisterPineScript('study("T")\nplot(5 / 2)\nplot(close)', 'old').version).toBe(1);
    expect(await drawn('PINE_OLD')).toBe(2);

    // a version line in the new text wins, and a new script is still read as version 1
    stored(6, 'indicator("T")\nplot(5 / 2)');
    expect(compileAndRegisterPineScript('//@version=5\nindicator("T")\nplot(5 / 2)', 'old').version).toBe(5);
    expect(validatePineScript('study("T")\nplot(5 / 2)').parsed).toMatchObject({ version: 1 });
    expect(validatePineScript('study("T")\nplot(5 / 2)', 'no-such-script').parsed).toMatchObject({ version: 1 });
  });

  it('are checked as version 6 when the script they replace is version 6, and need no advice', () => {
    // version 6 stops at the left side of `and`, older versions evaluate both sides
    const code = 'indicator("T")\na = array.new_float(0)\nplot(array.size(a) > 0 and array.get(a, 0) > 1 ? 1 : 0)';
    stored(6, 'indicator("T")\nplot(1)');
    expect(validatePineScript(code, 'old')).toMatchObject({ ok: true, parsed: { version: 6 } });
    expect(validatePineScript(code).ok).toBe(false);
  });

  it('are asked to say their version when they only work as version 6', () => {
    // version 6 stops at the left side of `and`, older versions evaluate both sides
    const code = 'indicator("T")\na = array.new_float(0)\nplot(array.size(a) > 0 and array.get(a, 0) > 1 ? 1 : 0)';
    const r = validatePineScript(code);
    expect(r).toMatchObject({ ok: false, phase: 'runtime' });
    expect(r.error).toMatch(/out of bounds.*no \/\/@version line.*version 1.*\/\/@version=6/s);
    expect(validatePineScript(`//@version=6\n${code}`).ok).toBe(true);
    // a script that is wrong in every version gets no such advice
    expect(validatePineScript('indicator("T")\nplot(').error).not.toMatch(/@version/);
    expect(validatePineScript('indicator("T")\na = array.new_float(0)\nplot(array.get(a, 0))').error).not.toMatch(/@version/);
    // and neither does a script that has a version line
    const v4 = validatePineScript(`//@version=4\n${code}`);
    expect(v4.ok).toBe(false);
    expect(v4.error).not.toMatch(/add \/\/@version=6/);
  });

  it('start after a byte order mark, which an editor or a download may put in front of the first line', () => {
    const code = '\uFEFF//@version=6\nindicator("T")\nplot(5 / 2)';
    expect(validatePineScript(code)).toMatchObject({ ok: true, parsed: { version: 6 } });
    expect(validatePineScript('\uFEFFstudy("T")\nplot(close)')).toMatchObject({ ok: true, parsed: { version: 1 } });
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
