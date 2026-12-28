import { describe, expect, it } from 'vitest';
import { constantValue, isConstant, lookupFn, lookupVar } from '../builtins';
import { UNSUPPORTED } from '../unsupported';
import { V6_CONSTANTS, V6_FUNCTIONS, V6_VARIABLES } from '../v6Names';
import { versionRules } from '../versions';
import { plotValues, runPine } from './helpers';

// the names of the Pine v6 reference: each one is implemented here or listed in unsupported.ts with its reason
const listed = (name: string) => Object.prototype.hasOwnProperty.call(UNSUPPORTED, name);
// the reference writes the generic forms as array.new<type>, map.new<type,type>, matrix.new<type>
const callable = (name: string) => name.replace(/<.*>$/, '');
const implementedFn = (name: string) => {
  const spec = lookupFn(callable(name));
  return Boolean(spec && !spec.unsupported);
};
const implementedVar = (name: string) => {
  const spec = lookupVar(name);
  return Boolean(spec && !spec.unsupported) || isConstant(name);
};

// functions that keep a parameter list of their own, and why
const OWN_PARAMS: Record<string, string> = {
  'box.new': 'one list for the call with corners and the call with two points',
  'label.new': 'one list for the call with coordinates and the call with a point',
  'line.new': 'one list for the call with coordinates and the call with two points',
  fill: 'scripts of older versions name the first two parameters plot1 and plot2',
  input: 'the call of older versions has a type, minval, maxval and step in the positions of this list',
  'input.int': 'one list for the call with minval, maxval and step and the call with options',
  'input.float': 'one list for the call with minval, maxval and step and the call with options',
  strategy: 'the call of older versions has the same parameters in another order, and more of them',
  'strategy.cancel_all': 'scripts of older versions pass when',
  'ta.pivothigh': 'the reference lists the call without a source first; the source comes first here and the short call is read as well',
  'ta.pivotlow': 'the reference lists the call without a source first; the source comes first here and the short call is read as well',
};

describe('the names of Pine v6', () => {
  it('every function is implemented or listed as unsupported, never both', () => {
    const neither = Object.keys(V6_FUNCTIONS).filter((n) => !implementedFn(n) && !listed(n));
    const both = Object.keys(V6_FUNCTIONS).filter((n) => implementedFn(n) && listed(n));
    expect(neither).toEqual([]);
    expect(both).toEqual([]);
  });

  it('every variable is implemented or listed as unsupported, never both', () => {
    const neither = V6_VARIABLES.filter((n) => !implementedVar(n) && !listed(n));
    const both = V6_VARIABLES.filter((n) => implementedVar(n) && listed(n));
    expect(neither).toEqual([]);
    expect(both).toEqual([]);
  });

  it('every constant has a value (the reference lists color.new and three more functions among them)', () => {
    const palette = versionRules(6).palette;
    const bad = V6_CONSTANTS.filter((n) => !implementedFn(n) && (!isConstant(n) || constantValue(n, palette) === undefined));
    expect(bad).toEqual([]);
  });

  it('every implemented function takes the parameters of the reference, under the same names and in the same order', () => {
    const differ: string[] = [];
    for (const [name, sig] of Object.entries(V6_FUNCTIONS)) {
      if (name.includes('<') || Object.prototype.hasOwnProperty.call(OWN_PARAMS, name)) continue;
      const spec = lookupFn(name);
      if (!spec?.impl || spec.variadic) continue;
      const want = sig.split('|').map((p) => p.split(':')[0].replace('?', ''));
      const have = spec.params.filter((p) => !p.startsWith('__'));
      // the parameters of older versions may follow the ones of the reference
      if (want.length > have.length || want.some((p, i) => have[i] !== p)) differ.push(`${name}(${have.join(', ')}) but the reference has (${want.join(', ')})`);
    }
    expect(differ).toEqual([]);
  });

  it('keeps its own parameter list only where there is a reason', () => {
    for (const [name, reason] of Object.entries(OWN_PARAMS)) {
      expect(lookupFn(name)?.impl, name).toBeTruthy();
      expect(reason.length, name).toBeGreaterThan(20);
    }
  });

  it('lists only names of the reference, each with a reason', () => {
    const known = new Set([...Object.keys(V6_FUNCTIONS), ...V6_VARIABLES]);
    for (const [name, reason] of Object.entries(UNSUPPORTED)) {
      expect(known.has(name), `${name} is not a name of Pine v6`).toBe(true);
      expect(reason, name).toMatch(/^not available: .{20,}/);
    }
  });
});

describe('the parameters of the reference', () => {
  it('fill() takes its first two parameters as hline1 and hline2 as well', () => {
    const r = runPine('//@version=6\nindicator("t")\nh1 = hline(100)\nh2 = hline(101)\nfill(hline1 = h1, hline2 = h2, color = color.new(color.blue, 80))\nplot(close)').result;
    expect(r.fills).toHaveLength(1);
  });

  it('plotarrow() takes force_overlay', () => {
    const r = runPine('//@version=6\nindicator("t")\nplotarrow(close - open, force_overlay = true)').result;
    expect(r.shapes).toHaveLength(1);
  });

  it('math functions take the names of the reference for named arguments', () => {
    const r = runPine('//@version=6\nindicator("t")\nplot(math.sin(angle = 0) + math.toradians(degrees = 180))').result;
    expect(plotValues(r)[10]).toBeCloseTo(Math.PI, 10);
  });
});

describe('a script that uses a name that is not implemented', () => {
  const warned = (code: string) => runPine(`//@version=6\nindicator("t")\n${code}`).result;

  it('gets na from a function, and a warning that gives the reason', () => {
    const r = warned('x = request.dividends(syminfo.tickerid, dividends.gross)\nplot(na(x) ? 1 : 0)');
    expect(plotValues(r).every((v) => v === 1)).toBe(true);
    expect(r.warnings.join('\n')).toMatch(/'request\.dividends' is not available: this build has no dividend data; it returns na/);
  });

  it('gets na from a variable, and a warning that gives the reason', () => {
    const r = warned('plot(na(syminfo.sector) ? 1 : 0)');
    expect(plotValues(r).every((v) => v === 1)).toBe(true);
    expect(r.warnings.join('\n')).toMatch(/'syminfo\.sector' is not available: MetaTrader 5 symbols carry no company/);
  });

  it('can still use the other request.* functions of the same script', () => {
    const r = warned('e = request.earnings(syminfo.tickerid, earnings.actual)\ns = request.security(syminfo.tickerid, timeframe.period, close)\nplot(na(e) ? s : 0)');
    expect(plotValues(r).filter((v) => v > 0).length).toBeGreaterThan(100);
    expect(r.warnings.join('\n')).toMatch(/'request\.earnings' is not available/);
  });

  it('warns for every data source of request.* that is not there', () => {
    for (const name of ['request.splits', 'request.financial', 'request.economic', 'request.quandl', 'request.seed', 'request.currency_rate', 'request.footprint']) {
      const r = warned(`x = ${name}("a", "b")\nplot(na(x) ? 1 : 0)`);
      expect(r.warnings.join('\n'), name).toContain(`'${name}' is not available`);
    }
  });
});
