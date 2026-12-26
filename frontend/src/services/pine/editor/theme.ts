// How the editor looks. Every colour is a theme token (the --c-* variables of index.css, which the
// Dark, Light and Navy themes define), so the editor follows the theme without being told about it.
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { tags as t } from '@lezer/highlight';

const token = (name: string) => `rgb(var(--c-${name}))`;
const alpha = (name: string, a: number) => `rgb(var(--c-${name}) / ${a})`;
/**
 * A theme colour pulled towards --c-strong, which is white on the dark themes and black on the
 * light one: the same recipe gives a light shade on a dark editor and a dark shade on a light one.
 */
const mix = (a: string, b: string, pct: number) => `color-mix(in srgb, ${a}, ${b} ${pct}%)`;
const tint = (name: string, pct: number) => mix(token(name), token('strong'), pct);
const blend = (a: string, b: string) => mix(a, b, 50);

/** the colour of each kind of token; see tokenizer.ts for the kinds */
export const SYNTAX = {
  keyword: blend(tint('accent', 35), tint('down', 35)),
  function: tint('accent', 40),
  type: tint('up', 30),
  string: blend(tint('up', 35), tint('warn', 35)),
  number: tint('warn', 35),
  builtin: tint('up', 55),
  meta: tint('accent', 25),
  comment: mix(token('muted'), token('fg'), 15), // a little stronger than muted, so it stays readable on the light theme
  operator: token('soft'),
} as const;

const highlight = HighlightStyle.define([
  { tag: t.keyword, color: SYNTAX.keyword },
  { tag: t.typeName, color: SYNTAX.type },
  { tag: t.namespace, color: SYNTAX.type },
  { tag: t.function(t.variableName), color: SYNTAX.function },
  { tag: t.standard(t.variableName), color: SYNTAX.builtin },
  { tag: [t.number, t.atom, t.color, t.constant(t.variableName)], color: SYNTAX.number },
  { tag: t.string, color: SYNTAX.string },
  { tag: t.meta, color: SYNTAX.meta, fontStyle: 'italic' },
  { tag: t.comment, color: SYNTAX.comment, fontStyle: 'italic' },
  { tag: t.operator, color: SYNTAX.operator },
]);

/** the underline of a mark: a theme-coloured wave instead of the picture the lint package ships */
const wave = { backgroundImage: 'none', textDecoration: `underline wavy ${token('down')}`, textDecorationThickness: '1px', textUnderlineOffset: '3px' };

/** `dark` picks the variant of the editor's built-in styles; the colours below do not depend on it */
export function pineTheme(dark: boolean): Extension {
  return [
    EditorView.theme(
      {
        '&': { height: '100%', color: token('fg'), backgroundColor: token('canvas') },
        '&.cm-focused': { outline: 'none' },
        '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit', overflow: 'auto' },
        '.cm-content': { caretColor: token('strong'), padding: '8px 0', fontVariantLigatures: 'none' }, // `=>` and `>=` show as typed
        '.cm-line': { padding: '0 10px 0 6px' },
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: token('strong') },
        '.cm-placeholder': { color: token('muted') },
        '.cm-gutters': { backgroundColor: 'transparent', color: token('muted'), border: 'none', borderRight: `1px solid ${token('line')}` },
        '.cm-lineNumbers .cm-gutterElement': { minWidth: '2.6em', padding: '0 8px 0 6px' },
        '.cm-activeLine': { backgroundColor: alpha('fg', 0.06) },
        '.cm-activeLineGutter': { backgroundColor: alpha('fg', 0.06), color: token('fg') },
        '.cm-selectionBackground': { backgroundColor: alpha('accent', 0.28) },
        '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: alpha('accent', 0.38) },
        '.cm-matchingBracket': { backgroundColor: alpha('accent', 0.3), outline: `1px solid ${alpha('accent', 0.6)}` },
        '.cm-nonmatchingBracket': { backgroundColor: alpha('down', 0.3) },

        // marks of the problem found in a line
        '.cm-lintRange-error': wave,
        '.cm-lintRange-warning': { ...wave, textDecoration: `underline wavy ${token('warn')}` },
        '.cm-lintPoint-error:after': { borderBottomColor: token('down') },
        '.cm-gutter-lint': { width: '1.2em' },
        '.cm-lint-marker': { content: 'normal', width: '0.65em', height: '0.65em', borderRadius: '50%', margin: '0.3em auto 0' },
        '.cm-lint-marker-error': { content: 'normal', backgroundColor: token('down') },
        '.cm-lint-marker-warning': { content: 'normal', backgroundColor: token('warn') },
        '.cm-diagnostic-error': { borderLeft: `4px solid ${token('down')}` },
        '.cm-diagnostic-warning': { borderLeft: `4px solid ${token('warn')}` },

        // popups: the completion list and the text of a mark
        '.cm-tooltip': {
          backgroundColor: token('surface'),
          color: token('fg'),
          border: `1px solid ${token('line-strong')}`,
          borderRadius: '4px',
          boxShadow: '0 8px 24px rgb(0 0 0 / var(--shadow-alpha))',
        },
        '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'inherit' },
        '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: alpha('accent', 0.3), color: token('strong') },
        '.cm-completionDetail': { color: token('muted'), fontStyle: 'normal' },
        '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '600', color: token('strong') },
      },
      { dark }
    ),
    syntaxHighlighting(highlight),
  ];
}
