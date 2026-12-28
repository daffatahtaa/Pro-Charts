import { describe, expect, it } from 'vitest';
import { tokenize, PineSyntaxError } from '../lexer';
import { parse } from '../parser';
import type * as A from '../ast';

const kinds = (src: string) => tokenize(src).map((t) => (t.type === 'op' || t.type === 'id' ? t.value : t.type));
const first = (src: string) => parse(src).body[0];
const expr = (src: string): A.Expr => {
  const s = first(`x = ${src}`) as A.VarDecl;
  return s.init;
};

describe('lexer', () => {
  it('emits block tokens for indentation', () => {
    expect(kinds('if a\n    b\nc')).toEqual(['if', 'a', 'nl', 'indent', 'b', 'nl', 'dedent', 'c', 'nl', 'eof']);
  });

  it('keeps a bracketed expression on one logical line whatever the indentation', () => {
    const k = kinds('x = f(1,\n        2,\n    3)\ny = 1');
    expect(k.filter((t) => t === 'nl')).toHaveLength(2);
    expect(k).not.toContain('indent');
  });

  it('treats a line indented by a non-multiple of four as a wrapped line', () => {
    const k = kinds('x = a +\n  b\ny = 1');
    expect(k).toEqual(['x', '=', 'a', '+', 'b', 'nl', 'y', '=', 'num', 'nl', 'eof']);
    const k2 = kinds('x = a\n  + b\ny = 1');
    expect(k2.filter((t) => t === 'nl')).toHaveLength(2);
  });

  it('continues a line that ends in an operator', () => {
    expect(kinds('x = a and\n    b').filter((t) => t === 'nl')).toHaveLength(1);
  });

  it('reads numbers, colours, strings and comments', () => {
    const t = tokenize("a = 1.5e2 + .5 // hi\nb = #FF0000AA\nc = 'it\\'s' + \"\"\"two\nlines\"\"\"");
    const nums = t.filter((x) => x.type === 'num').map((x) => x.num);
    expect(nums).toEqual([150, 0.5]);
    expect(t.find((x) => x.type === 'color')?.value).toBe('#FF0000AA');
    expect(t.filter((x) => x.type === 'str').map((x) => x.value)).toEqual(["it's", 'two\nlines']);
  });

  it('flags integer literals', () => {
    const t = tokenize('1 1.0 2e3').filter((x) => x.type === 'num');
    expect(t.map((x) => x.isInt)).toEqual([true, false, false]);
  });

  it('reports the line of a lexical error', () => {
    expect(() => tokenize('a = 1\nb = "open')).toThrow(/Line 2/);
    expect(() => tokenize('a = 1\nb = $')).toThrow(PineSyntaxError);
    expect(() => tokenize('a = f(1')).toThrow(/Unclosed/);
  });
});

describe('parser: expressions', () => {
  it('respects operator precedence', () => {
    const e = expr('1 + 2 * 3 > 4 and not a or b') as A.Binary;
    expect(e.op).toBe('or');
    const and = e.left as A.Binary;
    expect(and.op).toBe('and');
    expect((and.left as A.Binary).op).toBe('>');
    expect(and.right.type).toBe('Unary');
  });

  it('parses ternaries right to left and history on any expression', () => {
    const t = expr('a ? b : c ? d : e') as A.Ternary;
    expect(t.else.type).toBe('Ternary');
    const i = expr('ta.sma(close, 3)[1]') as A.Index;
    expect(i.object.type).toBe('Call');
  });

  it('parses member calls, named arguments and generic calls', () => {
    const c = expr('array.new<float>(5, initial_value = 1.5)') as A.Call;
    expect(c.typeArgs).toEqual(['float']);
    expect(c.args[1].name).toBe('initial_value');
    const m = expr('map.new<string, array<int>>()') as A.Call;
    expect(m.typeArgs).toEqual(['string', 'array<int>']);
  });

  it('keeps a comparison that looks like a generic', () => {
    const e = expr('a < b and c > (d)') as A.Binary;
    expect(e.op).toBe('and');
  });

  it('parses tuple literals', () => {
    expect((expr('[a, b + 1]') as A.TupleExpr).items).toHaveLength(2);
  });
});

describe('parser: statements', () => {
  it('declares variables with qualifiers and types', () => {
    const p = parse(
      'var x = 0\nvarip int n = 1\nfloat f = 2.0\nseries float s = close\nvar array<float> a = array.new<float>()\nfloat[] b = array.new_float(2)\nPoint p = Point.new(1, 2)\nmap<string, float> m = map.new<string, float>()'
    );
    const d = p.body as A.VarDecl[];
    expect(d.map((x) => x.mode)).toEqual(['var', 'varip', '', '', 'var', '', '', '']);
    expect(d.map((x) => x.typeStr)).toEqual([undefined, 'int', 'float', 'float', 'array<float>', 'float[]', 'Point', 'map<string,float>']);
    expect(d.map((x) => x.name)).toEqual(['x', 'n', 'f', 's', 'a', 'b', 'p', 'm']);
  });

  it('parses reassignment, compound assignment and field assignment', () => {
    const p = parse('x := 1\nx += 2\np.a := 3');
    expect((p.body as A.Assign[]).map((s) => s.op)).toEqual([':=', '+=', ':=']);
    expect((p.body[2] as A.Assign).target.type).toBe('Member');
  });

  it('parses tuple declarations including underscore', () => {
    const s = first('[a, _, c] = ta.macd(close, 12, 26, 9)') as A.TupleDecl;
    expect(s.type).toBe('TupleDecl');
    expect(s.names).toEqual(['a', '_', 'c']);
  });

  it('parses statements separated by commas', () => {
    const p = parse('a = 1, b = 2\nplot(a), plot(b)');
    expect(p.body).toHaveLength(4);
  });

  it('parses functions, one-line and block, with typed and default parameters', () => {
    const p = parse('f(a, b = 2) => a + b\ng(float x, array<int> y) =>\n    z = x * 2\n    z + 1\nexport h() => 1\nmethod m(Point this, n) =>\n    this.x + n');
    const [f, g, h, m] = p.body as A.FuncDef[];
    expect(f.params.map((x) => x.name)).toEqual(['a', 'b']);
    expect(f.params[1].default?.type).toBe('Num');
    expect(g.params.map((x) => x.typeStr)).toEqual(['float', 'array<int>']);
    expect(g.body).toHaveLength(2);
    expect(h.exported).toBe(true);
    expect(m.isMethod).toBe(true);
  });

  it('parses type and enum definitions', () => {
    const p = parse('type Point\n    float x\n    float y = 0.0\n    array<int> ids\nenum Mode\n    on = "On"\n    off\nexport type T\n    int a');
    const [t, e, t2] = p.body as [A.TypeDef, A.EnumDef, A.TypeDef];
    expect(t.fields.map((f) => f.name)).toEqual(['x', 'y', 'ids']);
    expect(t.fields[1].default?.type).toBe('Num');
    expect(e.members.map((m) => m.name)).toEqual(['on', 'off']);
    expect(t2.exported).toBe(true);
  });

  it('parses import', () => {
    const s = first('import user/lib/3 as mylib') as A.ImportStmt;
    expect(s.path).toBe('user/lib/3');
    expect(s.alias).toBe('mylib');
  });

  it('parses if / else if / else as statement and as expression', () => {
    const s = first('if a\n    1\nelse if b\n    2\nelse\n    3') as A.ExprStmt;
    const i = s.expr as A.IfExpr;
    expect(i.branches).toHaveLength(2);
    expect(i.else).toHaveLength(1);
    const d = first('x = if a\n    1\nelse\n    2') as A.VarDecl;
    expect(d.init.type).toBe('If');
  });

  it('parses switch with and without a subject', () => {
    const a = (first('x = switch m\n    "a" => 1\n    "b" =>\n        y = 2\n        y\n    => 0') as A.VarDecl).init as A.SwitchExpr;
    expect(a.subject?.type).toBe('Ident');
    expect(a.cases).toHaveLength(3);
    expect(a.cases[2].test).toBeUndefined();
    const b = (first('x = switch\n    a > b => 1\n    => 2') as A.VarDecl).init as A.SwitchExpr;
    expect(b.subject).toBeUndefined();
  });

  it('parses for, for..in with index, and while', () => {
    const p = parse('for i = 0 to 10 by 2\n    a += i\nfor [i, v] in arr\n    a += v\nfor v in arr\n    a += v\nwhile a < 10\n    a += 1\n    if a > 5\n        break\n    continue');
    const types = p.body.map((s) => (s as A.ExprStmt).expr.type);
    expect(types).toEqual(['For', 'ForIn', 'ForIn', 'While']);
    expect(((p.body[0] as A.ExprStmt).expr as A.ForExpr).by?.type).toBe('Num');
    expect(((p.body[1] as A.ExprStmt).expr as A.ForInExpr).indexName).toBe('i');
  });

  it('lets a statement starting with [ follow a block', () => {
    const p = parse('if a\n    b = 1\n[x, y] = f()');
    expect(p.body.map((s) => s.type)).toEqual(['ExprStmt', 'TupleDecl']);
  });

  it('parses a script with a wrapped plot call in the old v5 style', () => {
    const p = parse('plot(close,\n     title = "x",\n     color = color.red)\nplot(open)');
    expect(p.body).toHaveLength(2);
  });

  it('reports the line of syntax errors', () => {
    expect(() => parse('a = 1\nb = (2 +')).toThrow(/Line/);
    expect(() => parse('a = 1\nif\n    b')).toThrow(/Line 2/);
    expect(() => parse('a = 1 2')).toThrow(/Line 1.*Unexpected/);
    expect(() => parse('x = 1\n    y = 2')).toThrow(/Line 2.*indent/i);
  });
});
