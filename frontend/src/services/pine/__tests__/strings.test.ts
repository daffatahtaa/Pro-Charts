import { describe, expect, it } from 'vitest';
import { formatNumber, formatTime, pineFormat, valueToString } from '../strings';
import { makeBars, runPine } from './helpers';

describe('formatNumber', () => {
  it('prints whole numbers plainly and fractions with up to ten decimals', () => {
    expect(formatNumber(5, undefined)).toBe('5');
    expect(formatNumber(1.5, undefined)).toBe('1.5');
    expect(formatNumber(1 / 3, undefined)).toBe('0.3333333333');
    expect(formatNumber(-2.25, '')).toBe('-2.25');
    expect(formatNumber(NaN, undefined)).toBe('NaN');
  });

  it('follows #, 0 and , patterns', () => {
    expect(formatNumber(1234.5678, '#.##')).toBe('1234.57');
    expect(formatNumber(1234.5678, '#.#')).toBe('1234.6');
    expect(formatNumber(1234.5678, '#')).toBe('1235');
    expect(formatNumber(1234.5678, '0.00')).toBe('1234.57');
    expect(formatNumber(2, '0.000')).toBe('2.000');
    expect(formatNumber(2, '#.##')).toBe('2');
    expect(formatNumber(2.5, '#.0#')).toBe('2.5');
    expect(formatNumber(0.5, '#.00')).toBe('0.50');
    expect(formatNumber(7, '000')).toBe('007');
    expect(formatNumber(1234567.891, '#,###.##')).toBe('1,234,567.89');
    expect(formatNumber(-0.004, '0.00')).toBe('0.00');
  });

  it('turns a % pattern and format.percent into a percentage', () => {
    expect(formatNumber(0.1234, '0.0%')).toBe('12.3%');
    expect(formatNumber(0.5, '#%')).toBe('50%');
    expect(formatNumber(0.1234, 'percent')).toBe('12.34%');
  });

  it('rounds to the tick of the symbol for format.mintick and format.price', () => {
    expect(formatNumber(1.234567, 'mintick', 0.00001)).toBe('1.23457');
    expect(formatNumber(1.2, 'price', 0.01)).toBe('1.20');
    expect(formatNumber(1234.5, 'mintick', 1)).toBe('1235');
  });

  it('shortens volumes', () => {
    expect(formatNumber(523, 'volume')).toBe('523');
    expect(formatNumber(1500, 'volume')).toBe('1.5K');
    expect(formatNumber(2_500_000, 'volume')).toBe('2.5M');
    expect(formatNumber(3_000_000_000, 'volume')).toBe('3B');
  });

  it('leaves an unknown pattern to the default', () => {
    expect(formatNumber(1.5, 'whatever')).toBe('1.5');
  });
});

describe('valueToString', () => {
  it('prints every kind of value the way Pine does', () => {
    expect(valueToString(true)).toBe('true');
    expect(valueToString(false)).toBe('false');
    expect(valueToString('text')).toBe('text');
    expect(valueToString(undefined)).toBe('NaN');
    expect(valueToString(NaN)).toBe('NaN');
    expect(valueToString([1, 2.5, 3])).toBe('[1,2.5,3]');
  });
});

describe('str.format', () => {
  it('fills placeholders and applies number patterns', () => {
    expect(pineFormat('{0} and {1}', [1, 2.5])).toBe('1 and 2.5');
    expect(pineFormat('{1}{0}{1}', ['a', 'b'])).toBe('bab');
    expect(pineFormat('{0,number,#.##}', [3.14159])).toBe('3.14');
    expect(pineFormat('{0,number,percent}', [0.5])).toBe('50%');
    expect(pineFormat('{0,number,integer}', [3.7])).toBe('4');
    expect(pineFormat('{0,number}', [2.5])).toBe('2.5');
  });

  it('keeps a placeholder with no argument and honours quoted braces', () => {
    expect(pineFormat('{3}', [1])).toBe('{3}');
    expect(pineFormat("'{0}' is {0}", [7])).toBe('{0} is 7');
    expect(pineFormat("it''s {0}", [7])).toBe("it's 7");
  });

  it('formats a time with date and time patterns', () => {
    const t = Date.UTC(2024, 0, 5, 13, 7, 9);
    expect(pineFormat('{0,date,yyyy-MM-dd}', [t])).toBe('2024-01-05');
    expect(pineFormat('{0,time,HH:mm}', [t])).toBe('13:07');
  });
});

describe('formatTime', () => {
  const t = Date.UTC(2024, 0, 5, 13, 7, 9, 45);
  it('knows the usual pattern letters', () => {
    expect(formatTime(t, 'yyyy-MM-dd HH:mm', 'UTC')).toBe('2024-01-05 13:07');
    expect(formatTime(t, 'dd.MM.yy hh:mm a', 'UTC')).toBe('05.01.24 01:07 PM');
    expect(formatTime(t, 'EEE d MMM yyyy', 'UTC')).toBe('Fri 5 Jan 2024');
    expect(formatTime(t, 'EEEE, MMMM d', 'UTC')).toBe('Friday, January 5');
    expect(formatTime(t, 'HH:mm:ss.SSS', 'UTC')).toBe('13:07:09.045');
    expect(formatTime(t, "yyyy-MM-dd'T'HH:mm:ss", 'UTC')).toBe('2024-01-05T13:07:09');
  });
  it('defaults to an ISO style stamp', () => {
    expect(formatTime(t, undefined, 'UTC')).toBe('2024-01-05T13:07:09+0000');
  });
  it('shifts by a fixed offset or an IANA zone', () => {
    expect(formatTime(t, 'HH:mm Z', 'GMT+3')).toBe('16:07 +0300');
    expect(formatTime(t, 'HH:mm', 'UTC-05:30')).toBe('07:37');
    expect(formatTime(t, 'HH:mm', 'America/New_York')).toBe('08:07');
    expect(formatTime(t, 'HH:mm', 'Not/AZone')).toBe('13:07');
  });
  it('gives an empty text for na', () => {
    expect(formatTime(NaN, 'HH:mm', 'UTC')).toBe('');
  });
});

describe('in a script', () => {
  const bars = makeBars(30);
  const text = (expr: string) => {
    const { result } = runPine(`//@version=6\nindicator("t", overlay=true)\nlabel.new(bar_index, close, ${expr})`, bars);
    return result.drawings.labels.at(-1)!.text;
  };
  it('prints with a format string and the tick of the symbol', () => {
    expect(text('str.tostring(1234.5678, "#.##")')).toBe('1234.57');
    expect(text('str.tostring(1.5, format.mintick)')).toBe('1.50000');
    expect(text('str.format("{0}: {1,number,#.#}", "x", 2.345)')).toBe('x: 2.3');
    expect(text('str.format_time(0, "yyyy-MM-dd", "UTC")')).toBe('1970-01-01');
    expect(text('str.tostring(true)')).toBe('true');
  });
  it('keeps bare tostring from v4 working', () => {
    const { result } = runPine('//@version=4\nstudy("t", overlay=true)\nlabel.new(bar_index, close, tostring(7.25, "#.0"))', bars);
    expect(result.drawings.labels.at(-1)!.text).toBe('7.3');
  });
});
