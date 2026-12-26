import { describe, expect, it, vi } from 'vitest';
import { indentLess } from '@codemirror/commands';
import { EditorSelection, EditorState, type Transaction } from '@codemirror/state';
import { insertSpaces, pineExtensions, pineKeys } from '../setup';

const hooks = { onChange: () => undefined, onCompile: () => undefined, onChecked: () => undefined, validate: () => ({ ok: true, warnings: [] }) };

/** runs a command on a state and returns the state after it (or null when the command did not apply) */
function run(command: (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean, state: EditorState): EditorState | null {
  let next: EditorState | null = null;
  const handled = command({ state, dispatch: (tr) => (next = tr.state) });
  return handled ? next : null;
}

const stateOf = (doc: string, selection?: EditorSelection) => EditorState.create({ doc, selection, extensions: pineExtensions(hooks, true) });

describe('Tab and Shift+Tab', () => {
  it('Tab puts four spaces at the cursor', () => {
    const next = run(insertSpaces, stateOf('ab', EditorSelection.single(1)))!;
    expect(next.doc.toString()).toBe('a    b');
    expect(next.selection.main.head).toBe(5);
  });

  it('Tab puts the four spaces over a cursor at the start of an empty line', () => {
    const next = run(insertSpaces, stateOf('f(x) =>\n', EditorSelection.single(8)))!;
    expect(next.doc.toString()).toBe('f(x) =>\n    ');
  });

  it('Tab indents each selected line by four spaces', () => {
    const next = run(insertSpaces, stateOf('a\nb', EditorSelection.single(0, 3)))!;
    expect(next.doc.toString()).toBe('    a\n    b');
  });

  it('Shift+Tab takes one level of four spaces off the selected lines', () => {
    const shifted = pineKeys(() => undefined).find((b) => b.key === 'Tab')!.shift!;
    expect(shifted).toBe(indentLess);
    const next = run(shifted as never, stateOf('        a\n    b', EditorSelection.single(0, 14)))!;
    expect(next.doc.toString()).toBe('    a\nb');
  });
});

describe('key bindings', () => {
  it('Ctrl+Enter and Cmd+Enter compile', () => {
    const onCompile = vi.fn();
    const binding = pineKeys(onCompile).find((b) => b.key === 'Mod-Enter')!;
    expect(binding.run!({} as never)).toBe(true);
    expect(onCompile).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to the dialog around the editor', () => {
    expect(pineKeys(() => undefined).some((b) => b.key === 'Escape' || b.mac === 'Escape' || b.win === 'Escape')).toBe(false);
  });

  it('keeps undo and redo, the Backspace that removes a pair, and comment toggling', () => {
    const keys = pineKeys(() => undefined).map((b) => b.key);
    expect(keys).toEqual(expect.arrayContaining(['Mod-z', 'Backspace', 'Mod-/']));
  });
});

describe('the editor state', () => {
  it('uses four spaces for a level', () => {
    const state = stateOf('x');
    expect(state.tabSize).toBe(4);
  });

  it('reads // as a line comment and closes brackets and both kinds of quote', () => {
    const state = stateOf('x');
    const data = state.languageDataAt<any>('commentTokens', 0)[0];
    expect(data).toEqual({ line: '//' });
    expect(state.languageDataAt<any>('closeBrackets', 0)[0].brackets).toEqual(['(', '[', '"', "'"]);
  });
});
