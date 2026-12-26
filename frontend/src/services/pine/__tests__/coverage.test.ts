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

  it('lists only names of the reference, each with a reason', () => {
    const known = new Set([...Object.keys(V6_FUNCTIONS), ...V6_VARIABLES]);
    for (const [name, reason] of Object.entries(UNSUPPORTED)) {
      expect(known.has(name), `${name} is not a name of Pine v6`).toBe(true);
      expect(reason, name).toMatch(/^not available: .{20,}/);
    }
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
