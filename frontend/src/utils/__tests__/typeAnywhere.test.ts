import { describe, expect, it } from 'vitest';
import { parseInterval } from '../../types/chart';
import { intervalBoxTarget, typedStart } from '../typeAnywhere';

const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

describe('typedStart', () => {
  it('opens the symbol search with a typed letter, in capitals', () => {
    expect(typedStart(key('e'))).toEqual({ kind: 'symbol', text: 'E' });
    expect(typedStart(key('U'))).toEqual({ kind: 'symbol', text: 'U' });
  });
  it('opens the interval box with a typed digit', () => {
    expect(typedStart(key('5'))).toEqual({ kind: 'interval', text: '5' });
  });
  it('leaves shortcuts, arrows and other keys alone', () => {
    expect(typedStart(key('c', { ctrlKey: true }))).toBeNull();
    expect(typedStart(key('h', { altKey: true }))).toBeNull();
    expect(typedStart(key('k', { metaKey: true }))).toBeNull();
    expect(typedStart(key('ArrowLeft'))).toBeNull();
    expect(typedStart(key('Enter'))).toBeNull();
    expect(typedStart(key(' '))).toBeNull();
  });
});

describe('the interval box', () => {
  it('keeps digits with a unit, and hands other letters to the symbol search', () => {
    for (const text of ['5', '15', '1h', '4h', '1D', '2w', '3M']) expect(intervalBoxTarget(text), text).toBe('interval');
    for (const text of ['US30', '5x', '4hh']) expect(intervalBoxTarget(text), text).toBe('symbol');
  });
  it('turns what is typed into the interval it names', () => {
    const tf = (text: string) => parseInterval(text)?.tf;
    expect(tf('5')).toBe('5m');
    expect(tf('15')).toBe('15m');
    expect(tf('1h')).toBe('1h');
    expect(tf('4h')).toBe('4h');
    expect(tf('D')).toBe('1D');
    expect(tf('W')).toBe('1W');
    expect(parseInterval('0')).toBeNull();
  });
});
