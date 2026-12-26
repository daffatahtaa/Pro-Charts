import { describe, expect, it } from 'vitest';
import { completePine, declaredNames } from '../completion';
import { membersOf, nameInfo, signature } from '../names';

/** completions at the end of `text` (where the cursor stands) */
const at = (text: string, explicit = false) => completePine(text, text.length, explicit);
const labels = (text: string, explicit = false) => at(text, explicit)?.options.map((o) => o.label) ?? null;

describe('completion after a namespace', () => {
  it('offers the members of ta. with their parameters', () => {
    const found = at('x = ta.')!;
    expect(found.from).toBe(7); // right after the dot
    const sma = found.options.find((o) => o.label === 'sma');
    expect(sma).toMatchObject({ type: 'function', detail: '(source, length)' });
    expect(found.options.map((o) => o.label)).toEqual(expect.arrayContaining(['ema', 'rsi', 'crossover', 'macd']));
  });

  it('starts at the typed part of the member, so the editor can filter by it', () => {
    const found = at('x = ta.sm')!;
    expect(found.from).toBe(7);
    expect(found.options.some((o) => o.label === 'sma')).toBe(true);
  });

  it('offers only what is directly below the namespace', () => {
    const all = labels('x = math.')!;
    expect(all).toEqual(expect.arrayContaining(['abs', 'max', 'pi']));
    expect(all.every((label) => !label.includes('.'))).toBe(true);
    expect(all).not.toContain('sma');
  });

  it('tells constants, variables and functions apart', () => {
    const red = at('color.')!.options.find((o) => o.label === 'red');
    expect(red).toMatchObject({ type: 'constant' });
    expect(red?.detail).toBeUndefined();
    expect(at('barstate.')!.options.find((o) => o.label === 'isfirst')).toMatchObject({ type: 'constant' });
    expect(at('syminfo.')!.options.find((o) => o.label === 'tickerid')).toMatchObject({ type: 'variable' });
  });

  it('goes down more than one level', () => {
    expect(at('chart.')!.options.find((o) => o.label === 'point')).toMatchObject({ type: 'namespace' });
    expect(labels('chart.point.')).toEqual(expect.arrayContaining(['new', 'from_index']));
    expect(at('strategy.')!.options.find((o) => o.label === 'closedtrades')).toBeDefined(); // a value and a namespace at once
    expect(labels('strategy.closedtrades.')).toEqual(expect.arrayContaining(['profit', 'entry_price']));
    expect(labels('array.')).toEqual(expect.arrayContaining(['new', 'new_float', 'push', 'get'])); // array.new<type> is written array.new
  });

  it('offers nothing after a dot that does not follow a built-in namespace', () => {
    expect(at('myObj.')).toBeNull();
    expect(at('foo().ba')).toBeNull();
    expect(at('arr[0].x')).toBeNull();
    expect(at('1.')).toBeNull();
  });
});

describe('completion of a name', () => {
  it('offers built-in names, keywords and types, from the start of the word', () => {
    const found = at('  pl')!;
    expect(found.from).toBe(2);
    const byLabel = new Map(found.options.map((o) => [o.label, o]));
    expect(byLabel.get('plot')).toMatchObject({ type: 'function' });
    expect(byLabel.get('plot')!.detail).toMatch(/^\(series, title,/);
    expect(byLabel.get('ta')).toMatchObject({ type: 'namespace' });
    expect(byLabel.get('close')).toMatchObject({ type: 'variable' });
    expect(byLabel.get('if')).toMatchObject({ type: 'keyword' });
    expect(byLabel.get('true')).toMatchObject({ type: 'keyword' });
    expect(byLabel.get('float')).toMatchObject({ type: 'type' });
  });

  it('shows a name once, however many tables list it', () => {
    const all = labels('x = ', true)!;
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((l) => l === 'color')).toHaveLength(1);
    expect(all.filter((l) => l === 'na')).toHaveLength(1);
  });

  it('waits for a word unless asked (Ctrl+Space)', () => {
    expect(at('x = ')).toBeNull();
    expect(at('')).toBeNull();
    expect(labels('x = ', true)!.length).toBeGreaterThan(100);
    expect(completePine('', 0, true)).not.toBeNull();
  });

  it('works on the line of the cursor, in the middle of a text', () => {
    const text = 'a = 1\nplo\nb = 2';
    const pos = text.indexOf('plo') + 3;
    const found = completePine(text, pos)!;
    expect(found.from).toBe(pos - 3);
    expect(found.options.some((o) => o.label === 'plot')).toBe(true);
  });
});

describe('completion where none is wanted', () => {
  it('does not complete inside a string', () => {
    expect(at('title = "ta.')).toBeNull();
    expect(at('title = "my ind')).toBeNull();
    expect(at("x = 'cl")).toBeNull();
    expect(at('x = "a\\"b cl')).toBeNull(); // an escaped quote does not end the string
  });

  it('completes again after the string is closed', () => {
    expect(labels('x = "a" + cl')).toContain('close');
  });

  it('does not complete inside a comment', () => {
    expect(at('// ta.')).toBeNull();
    expect(at('x = 1 // fas')).toBeNull();
    expect(at('//@version=6')).toBeNull();
  });

  it('a string that is open on the line above does not matter: Pine strings stay on a line', () => {
    expect(labels('x = "abc\npl')).toContain('plot');
  });

  it('does not complete inside a number or a colour', () => {
    expect(at('x = 1e')).toBeNull();
    expect(at('x = 12')).toBeNull();
    expect(at('c = #ff')).toBeNull();
    expect(at('c = #2962ff')).toBeNull();
  });
});

describe('names the script declares', () => {
  const script = [
    '//@version=6',
    'indicator("x")',
    'len = input.int(14)',
    'var float acc = 0.0',
    'varip int hits = 0',
    'array<float> bag = array.new<float>()',
    '[macd, signal, hist] = ta.macd(close, 12, 26, 9)',
    'donchian(int n, src = close) =>',
    '    hi = ta.highest(src, n)',
    '    hi',
    'for i = 0 to 10',
    '    acc += i',
    'for [idx, val] in bag',
    '    na',
    'type Point',
    '    float px',
    'import user/lib/1 as helper',
    'plot(close,',
    '     title = "x")',
    'if len == 3',
    '    len := 5',
    'x = y == 2 ? 1 : 0',
  ].join('\n');

  const byName = new Map(declaredNames(script).map((d) => [d.name, d]));

  it('finds variables, with or without type and qualifier', () => {
    for (const name of ['len', 'acc', 'hits', 'bag', 'hi', 'x']) expect(byName.get(name)).toMatchObject({ kind: 'variable' });
  });

  it('finds the parts of a tuple, loop counters and library aliases', () => {
    for (const name of ['macd', 'signal', 'hist', 'i', 'idx', 'val', 'helper']) expect(byName.get(name)).toMatchObject({ kind: 'variable' });
  });

  it('finds functions with their parameters, and the parameters', () => {
    expect(byName.get('donchian')).toMatchObject({ kind: 'function', params: ['n', 'src'] });
    expect(byName.get('n')).toMatchObject({ kind: 'variable' });
    expect(byName.get('src')).toMatchObject({ kind: 'variable' });
  });

  it('finds types', () => {
    expect(byName.get('Point')).toMatchObject({ kind: 'type' });
  });

  it('does not take calls, arguments, comparisons and keywords for declarations', () => {
    for (const name of ['indicator', 'plot', 'title', 'y', 'if', 'for', 'var', 'float', 'na']) expect(byName.has(name)).toBe(false);
  });

  it('is offered while typing, ahead of the built-in names', () => {
    const found = at(`${script}\nlen`, false)!;
    expect(found.options.find((o) => o.label === 'len')).toBeUndefined(); // the word being typed is not offered for itself
    const more = at(`${script}\nacc`)!;
    expect(more.options.find((o) => o.label === 'donchian')).toMatchObject({ type: 'function', detail: '(n, src)', boost: 1 });
    expect(at(`${script}\nd`)!.options.find((o) => o.label === 'donchian')).toMatchObject({ type: 'function', detail: '(n, src)', boost: 1 });
    expect(at(`${script}\nh`)!.options.find((o) => o.label === 'hits')).toMatchObject({ type: 'variable', boost: 1 });
  });

  it('is not offered after a dot', () => {
    expect(labels(`len = 1\nta.`)).not.toContain('len');
  });
});

describe('the tables behind it', () => {
  it('writes a generic function without its type argument', () => {
    expect(nameInfo('array.new')).toMatchObject({ kind: 'function' });
    expect(nameInfo('array.new<type>')).toBeUndefined();
  });

  it('cuts a long parameter list', () => {
    expect(signature(['a', 'b'])).toBe('(a, b)');
    expect(signature([])).toBe('()');
    expect(signature(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('(a, b, c, d, e, ...)');
    expect(membersOf('ta').find((m) => m.label === 'sma')?.params).toEqual(['source', 'length']);
  });
});
