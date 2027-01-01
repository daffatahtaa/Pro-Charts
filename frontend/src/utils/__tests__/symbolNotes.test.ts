import { describe, expect, it } from 'vitest';
import { NOTE_MAX, loadNote, saveNote } from '../symbolNotes';

const memory = (initial?: string) => {
  let value: string | null = initial ?? null;
  return { getItem: () => value, setItem: (_: string, v: string) => void (value = v) };
};

describe('symbol notes', () => {
  it('keeps one note per symbol and removes an emptied one', () => {
    const store = memory();
    saveNote('XAUUSD', 'watch 3600', store);
    saveNote('EURUSD', 'range', store);
    expect(loadNote('XAUUSD', store)).toBe('watch 3600');
    saveNote('XAUUSD', '   ', store);
    expect(loadNote('XAUUSD', store)).toBe('');
    expect(loadNote('EURUSD', store)).toBe('range');
  });

  it('cuts a long note and ignores a damaged store', () => {
    const store = memory('not json');
    expect(loadNote('XAUUSD', store)).toBe('');
    saveNote('XAUUSD', 'a'.repeat(NOTE_MAX + 5), store);
    expect(loadNote('XAUUSD', store)).toHaveLength(NOTE_MAX);
  });
});
