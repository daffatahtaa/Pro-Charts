import { describe, expect, it } from 'vitest';
import { SHORTCUTS, formatCombo, matchShortcut, shortcutHint } from '../shortcuts';

const press = (code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('matchShortcut', () => {
  it('finds a shortcut by the physical key, whatever character it types', () => {
    // On a Mac, Option+H types "˙" in `e.key`, but `e.code` is still KeyH
    expect(matchShortcut(press('KeyH', { altKey: true }))).toBe('tool.horizontal');
  });
  it('knows every shortcut the plan asks for', () => {
    const asked: Array<[string, ReturnType<typeof press>]> = [
      ['tool.horizontal', press('KeyH', { altKey: true })],
      ['tool.vertical', press('KeyV', { altKey: true })],
      ['tool.trendline', press('KeyT', { altKey: true })],
      ['tool.fib', press('KeyF', { altKey: true })],
      ['scale.invert', press('KeyI', { altKey: true })],
      ['scale.log', press('KeyL', { altKey: true })],
      ['scale.percent', press('KeyP', { altKey: true })],
      ['view.reset', press('KeyR', { altKey: true })],
      ['alert.cursor', press('KeyA', { altKey: true })],
      ['view.goto', press('KeyG', { altKey: true })],
      ['watchlist.add', press('KeyW', { altKey: true })],
      ['edit.undo', press('KeyZ', { ctrlKey: true })],
      ['edit.redo', press('KeyY', { ctrlKey: true })],
      ['edit.delete', press('Delete')],
      ['tool.cancel', press('Escape')],
      ['pan.left', press('ArrowLeft')],
      ['pan.right', press('ArrowRight')],
    ];
    for (const [id, e] of asked) expect(matchShortcut(e), id).toBe(id);
  });
  it('takes Cmd like Ctrl and Ctrl+Shift+Z like Ctrl+Y', () => {
    expect(matchShortcut(press('KeyZ', { metaKey: true }))).toBe('edit.undo');
    expect(matchShortcut(press('KeyZ', { ctrlKey: true, shiftKey: true }))).toBe('edit.redo');
  });
  it('needs the modifiers to match exactly', () => {
    expect(matchShortcut(press('KeyR', { altKey: true }))).toBe('view.reset');
    expect(matchShortcut(press('KeyR', { altKey: true, shiftKey: true }))).toBe('tool.rect');
    expect(matchShortcut(press('KeyH'))).toBeNull();
    expect(matchShortcut(press('KeyH', { altKey: true, ctrlKey: true }))).toBeNull();
  });
});

describe('the list', () => {
  it('gives no two shortcuts the same keys', () => {
    const seen = new Map<string, string>();
    for (const s of SHORTCUTS) {
      for (const c of [s, ...(s.also ?? [])]) {
        const key = `${c.code}|${!!c.ctrl}|${!!c.alt}|${!!c.shift}`;
        expect(seen.get(key), `${s.id} clashes with ${seen.get(key)}`).toBeUndefined();
        seen.set(key, s.id);
      }
    }
  });
  it('has a label and a group for each, and unique ids', () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
    expect(SHORTCUTS.every((s) => s.label && s.group)).toBe(true);
  });
});

describe('formatting', () => {
  it('writes the combo for Windows and Linux', () => {
    expect(formatCombo({ code: 'KeyH', alt: true }, false)).toBe('Alt+H');
    expect(formatCombo({ code: 'KeyZ', ctrl: true, shift: true }, false)).toBe('Ctrl+Shift+Z');
    expect(formatCombo({ code: 'Slash', shift: true }, false)).toBe('Shift+?');
  });
  it('writes the combo for a Mac', () => {
    expect(formatCombo({ code: 'KeyH', alt: true }, true)).toBe('⌥H');
    expect(formatCombo({ code: 'KeyK', ctrl: true }, true)).toBe('⌘K');
  });
  it('builds a tooltip hint, or nothing for an unknown id', () => {
    expect(shortcutHint('scale.log', false)).toBe(' (Alt+L)');
    expect(shortcutHint('nope', false)).toBe('');
  });
});
