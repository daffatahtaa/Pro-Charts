import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { forceLinting } from '@codemirror/lint';
import { AlertCircle, AlertTriangle, CheckCircle2 } from './icons';
import { validatePineScript, type PineValidation } from '../services/pineEngine';
import { logEntries, type LogEntry } from '../services/pine/editor/lint';
import { goToLine, pineExtensions } from '../services/pine/editor/setup';

export interface PineEditorProps {
  /** the script; set it to replace the text, for example when a template is picked */
  value: string;
  onChange: (code: string) => void;
  /** Ctrl+Enter or Cmd+Enter */
  onCompile: () => void;
  /** the saved script the text will replace, if any: a text without a version line is checked as that script's version */
  scriptId?: string;
}

/**
 * The Pine source editor (CodeMirror) with the list of problems under it. Loaded on demand: see
 * pineEditor/PineEditorSlot.tsx. The behaviour lives in services/pine/editor.
 */
export const PineEditor: React.FC<PineEditorProps> = ({ value, onChange, onCompile, scriptId }) => {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const extensions = useRef<Extension[]>([]);
  const latest = useRef({ onChange, onCompile, scriptId });
  latest.current = { onChange, onCompile, scriptId }; // the editor outlives renders: it calls whatever is current
  const [checked, setChecked] = useState<PineValidation | null>(null);

  // Both effects are layout effects on purpose: they run inside the commit, before any later keystroke. A
  // passive effect could run after the user typed on, see the older `value` and roll the text back.
  useLayoutEffect(() => {
    extensions.current = pineExtensions(
      {
        onChange: (code) => latest.current.onChange(code),
        onCompile: () => latest.current.onCompile(),
        onChecked: setChecked,
        validate: (code) => validatePineScript(code, latest.current.scriptId),
      },
      document.documentElement.dataset.theme !== 'light'
    );
    const editor = new EditorView({ parent: host.current!, state: EditorState.create({ doc: value, extensions: extensions.current }) });
    view.current = editor;
    forceLinting(editor); // the first check should not wait for the idle delay
    return () => {
      editor.destroy();
      view.current = null;
    };
    // `value` is only the first text: later ones arrive through the effect below
  }, []);

  // A text set from outside (a template, another script) replaces the document and its undo history.
  // The text the editor itself reported comes back equal, so typing never moves the cursor.
  useLayoutEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.doc.toString() === value) return;
    editor.setState(EditorState.create({ doc: value, extensions: extensions.current }));
    forceLinting(editor);
  }, [value]);

  const entries = useMemo(() => (checked ? logEntries(checked) : []), [checked]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      <div
        ref={host}
        className="flex-1 min-h-[160px] overflow-hidden rounded border border-line bg-canvas font-mono-num text-[12.5px] leading-relaxed focus-within:border-accent"
      />
      <div role="region" aria-label="Problems" className="shrink-0 max-h-[88px] overflow-y-auto rounded border border-line bg-surface text-[11.5px]">
        {!checked && <div className="px-3 py-1.5 text-muted">Checking...</div>}
        {checked && entries.length === 0 && (
          <div className="px-3 py-1.5 flex items-center gap-1.5 text-muted">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-up" />
            No problems
          </div>
        )}
        {entries.map((entry, i) => (
          <Problem key={i} entry={entry} onGo={(line) => view.current && goToLine(view.current, line)} />
        ))}
      </div>
    </div>
  );
};

const Problem: React.FC<{ entry: LogEntry; onGo: (line: number) => void }> = ({ entry, onGo }) => {
  const isError = entry.kind === 'error';
  const Icon = isError ? AlertCircle : AlertTriangle;
  const body = (
    <>
      <Icon className={`w-3.5 h-3.5 shrink-0 mt-px ${isError ? 'text-down' : 'text-warn'}`} />
      {entry.line !== undefined && <span className="shrink-0 font-mono-num text-muted">Line {entry.line}</span>}
      <span className={`min-w-0 ${isError ? 'text-down' : 'text-warn'}`}>
        {entry.title ? `${entry.title}: ` : ''}
        {entry.text}
      </span>
    </>
  );
  const row = 'w-full px-3 py-1 flex items-start gap-2 text-left';
  return entry.line === undefined ? (
    <div className={row}>{body}</div>
  ) : (
    <button
      type="button"
      onClick={() => onGo(entry.line!)}
      title="Go to this line"
      className={`${row} cursor-pointer hover:bg-line/50 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent`}
    >
      {body}
    </button>
  );
};
