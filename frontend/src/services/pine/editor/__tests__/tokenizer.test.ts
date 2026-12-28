import { describe, expect, it } from 'vitest';
import { tokenizeLine } from '../tokenizer';

/** "text:kind" of every token that has a colour; plain names, commas and brackets are left out */
const coloured = (line: string) => tokenizeLine(line).filter(([, kind]) => kind).map(([text, kind]) => `${text}:${kind}`);

describe('Pine tokenizer', () => {
  it('reads the version annotation and comments', () => {
    expect(tokenizeLine('//@version=6')).toEqual([['//@version=6', 'meta']]);
    expect(tokenizeLine('// ta.sma("x") #fff')).toEqual([['// ta.sma("x") #fff', 'comment']]);
    expect(coloured('x = 1 // trailing')).toEqual(['=:operator', '1:number', '// trailing:comment']);
  });

  it('knows keywords, type words and the literals', () => {
    expect(coloured('if close > open')).toEqual(['if:keyword', 'close:variableName.standard', '>:operator', 'open:variableName.standard']);
    expect(coloured('var float x = 0')).toEqual(['var:keyword', 'float:typeName', '=:operator', '0:number']);
    expect(coloured('for i = 0 to 9 by 1')).toEqual(['for:keyword', '=:operator', '0:number', 'to:keyword', '9:number', 'by:keyword', '1:number']);
    expect(coloured('a and not b or true')).toEqual(['and:keyword', 'not:keyword', 'or:keyword', 'true:atom']);
    expect(coloured('x = na')).toEqual(['=:operator', 'na:atom']);
    expect(coloured('series int n')).toEqual(['series:typeName', 'int:typeName']);
    expect(coloured('method m(array<int> a) =>')).toEqual(['method:keyword', 'm:variableName.function', 'array:typeName', '<:operator', 'int:typeName', '>:operator', '=>:operator']);
  });

  it('reads strings with either quote and escapes', () => {
    expect(tokenizeLine(`"a // b" + 'it\\'s'`)).toEqual([['"a // b"', 'string'], ['+', 'operator'], [`'it\\'s'`, 'string']]);
    expect(tokenizeLine('title = "open')).toEqual([['title', null], ['=', 'operator'], ['"open', 'string']]);
  });

  it('reads numbers: 1e5, .5, 1.5e-3, and not the digits of a name', () => {
    expect(coloured('1e5 .5 1.5e-3 14 2.')).toEqual(['1e5:number', '.5:number', '1.5e-3:number', '14:number', '2.:number']);
    expect(tokenizeLine('x1')).toEqual([['x1', null]]);
    expect(coloured('close[1]')).toEqual(['close:variableName.standard', '1:number']);
  });

  it('reads hex colours of six or eight digits', () => {
    expect(coloured('color = #2962ff')).toEqual(['color:typeName', '=:operator', '#2962ff:color']);
    expect(coloured('#2962ff80')).toEqual(['#2962ff80:color']);
    expect(tokenizeLine('#fff')).toEqual([['#', null], ['fff', null]]); // three digits is no colour in Pine
    expect(tokenizeLine('#2962ffz')).toEqual([['#', null], ['2962', 'number'], ['ffz', null]]); // a colour ends at a non-digit
  });

  it('reads the operators, two characters first', () => {
    expect(coloured('x := 1')).toEqual([':=:operator', '1:number']);
    expect(coloured('f(x) => x * 2')).toEqual(['f:variableName.function', '=>:operator', '*:operator', '2:number']);
    expect(coloured('a == b != c <= d >= e')).toEqual(['==:operator', '!=:operator', '<=:operator', '>=:operator']);
    expect(coloured('x += 1')).toEqual(['+=:operator', '1:number']);
    expect(coloured('c ? 1 : 2')).toEqual(['?:operator', '1:number', '::operator', '2:number']);
  });

  it('colours namespaces and what follows the dot', () => {
    expect(coloured('ta.sma(close, 14)')).toEqual(['ta:namespace', 'sma:variableName.function', 'close:variableName.standard', '14:number']);
    expect(coloured('math.abs(x)')).toEqual(['math:namespace', 'abs:variableName.function']);
    expect(coloured('color.red')).toEqual(['color:namespace', 'red:variableName.constant']);
    expect(coloured('input.int(14, "Length")')).toEqual(['input:namespace', 'int:variableName.function', '14:number', '"Length":string']);
    expect(coloured('syminfo.tickerid')).toEqual(['syminfo:namespace', 'tickerid:variableName.standard']);
    expect(coloured('strategy.closedtrades.profit(0)')).toEqual(['strategy:namespace', 'closedtrades:namespace', 'profit:variableName.function', '0:number']);
    expect(coloured('plot(close, style = plot.style_line)')).toEqual([
      'plot:variableName.function', 'close:variableName.standard', '=:operator', 'plot:namespace', 'style_line:variableName.constant',
    ]);
  });

  it('reads a generic call such as array.new<float>(5) as a call', () => {
    expect(coloured('a = array.new<float>(5)')).toEqual([
      '=:operator', 'array:namespace', 'new:variableName.function', '<:operator', 'float:typeName', '>:operator', '5:number',
    ]);
  });

  it('gives a keyword written after a dot the colour of a member, not of a keyword', () => {
    expect(coloured('strategy.long')).toEqual(['strategy:namespace', 'long:variableName.constant']);
    expect(coloured('pos.type')).toEqual(['type:propertyName']); // a field of the script's own object
    expect(coloured('arr.push(1)')).toEqual(['push:variableName.function', '1:number']);
  });

  it('colours calls of the script\'s own functions and leaves its variables plain', () => {
    expect(coloured('donchian(len) => math.avg(len, 2)')).toEqual([
      'donchian:variableName.function', '=>:operator', 'math:namespace', 'avg:variableName.function', '2:number',
    ]);
    expect(tokenizeLine('myValue')).toEqual([['myValue', null]]);
    expect(coloured('na(x)')).toEqual(['na:variableName.function']);
  });

  it('does not let a namespace leak into the next token', () => {
    expect(coloured('ta. + close')).toEqual(['ta:namespace', '+:operator', 'close:variableName.standard']);
  });

  it('always advances, whatever the input', () => {
    expect(() => tokenizeLine('@ $ ` \\ ~ ^ & | { } ; ! "' + "'" + '#')).not.toThrow();
  });
});
