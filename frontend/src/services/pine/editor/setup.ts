// The editor as a set of CodeMirror extensions, kept apart from React: key bindings, completion,
// checking while idle, language and theme. The React side only creates the view and feeds it.
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { bracketMatching, indentUnit } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { EditorState, Prec, type Extension, type StateCommand } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
  tooltips,
  type KeyBinding,
} from '@codemirror/view';
import type { PineValidation } from '../../pineEngine';
import { completePine } from './completion';
import { errorMark } from './lint';
import { pineTheme } from './theme';
import { pineLanguage } from './tokenizer';

/** the editor shows this while it is empty */
const HINT = '//@version=6\nindicator("My Indicator", overlay=true)\n...';

/** how long the editor must be idle before the script is checked */
export const CHECK_DELAY_MS = 300;

export interface PineEditorHooks {
  /** the text changed because of an edit (not because the owner set it) */
  onChange: (code: string) => void;
  /** Ctrl+Enter or Cmd+Enter */
  onCompile: () => void;
  /** the engine has looked at the script; called each time the editor was idle for a moment */
  onChecked: (result: PineValidation) => void;
  validate: (code: string) => PineValidation;
}

/** Tab: four spaces at the cursor; with a selection, the selected lines go one level deeper */
export const insertSpaces: StateCommand = ({ state, dispatch }) => {
  if (state.selection.ranges.some((range) => !range.empty)) return indentMore({ state, dispatch });
  dispatch(state.update(state.replaceSelection('    '), { scrollIntoView: true, userEvent: 'input' }));
  return true;
};

/**
 * The key bindings. Escape is left out on purpose: the completion list closes on it, and every
 * other time it belongs to the dialog around the editor, which closes.
 */
export function pineKeys(onCompile: () => void): KeyBinding[] {
  return [
    {
      key: 'Mod-Enter',
      run: () => {
        onCompile();
        return true;
      },
    },
    { key: 'Tab', run: (view) => acceptCompletion(view) || insertSpaces(view), shift: indentLess },
    ...closeBracketsKeymap,
    ...defaultKeymap.filter((binding) => binding.key !== 'Escape'),
    ...historyKeymap,
  ];
}

function completionSource(context: CompletionContext): CompletionResult | null {
  const found = completePine(context.state.doc.toString(), context.pos, context.explicit);
  return found && { ...found, validFor: /^\w*$/ };
}

/** The extensions of a Pine editor. `dark` tells the editor which of its built-in looks to start from. */
export function pineExtensions(hooks: PineEditorHooks, dark: boolean): Extension[] {
  return [
    lintGutter(),
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    bracketMatching(),
    closeBrackets(),
    autocompletion({ override: [completionSource] }),
    // Popups sit inside the editor and are placed relative to it: the interface scale (CSS zoom) moves
    // `position: fixed` popups away from the cursor. They stay within the editor's box.
    tooltips({ position: 'absolute', tooltipSpace: (view) => view.dom.getBoundingClientRect() }),
    EditorState.tabSize.of(4),
    indentUnit.of('    '),
    EditorView.lineWrapping,
    pineLanguage.extension,
    pineTheme(dark),
    placeholder(HINT),
    EditorView.contentAttributes.of({ 'aria-label': 'Pine script source', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
    linter(
      (view): Diagnostic[] => {
        const text = view.state.doc.toString();
        let result: PineValidation;
        try {
          result = hooks.validate(text);
        } catch (err) {
          result = { ok: false, phase: 'parse', error: `Could not check the script: ${(err as Error)?.message ?? err}`, warnings: [] };
        }
        hooks.onChecked(result);
        const mark = result.ok ? null : errorMark(result.error, text);
        return mark ? [{ ...mark, severity: 'error', source: result.phase === 'runtime' ? 'Runtime' : 'Syntax' }] : [];
      },
      { delay: CHECK_DELAY_MS }
    ),
    Prec.high(keymap.of(pineKeys(hooks.onCompile))),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) hooks.onChange(update.state.doc.toString());
    }),
  ];
}

/** Puts the cursor at the start of a line (from 1) and gives the editor the focus. */
export function goToLine(view: EditorView, line: number): void {
  const target = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines));
  view.dispatch({ selection: { anchor: target.from }, effects: EditorView.scrollIntoView(target.from, { y: 'center' }) });
  view.focus();
}
