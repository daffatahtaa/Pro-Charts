import React, { Suspense, lazy } from 'react';
import type { PineEditorProps } from '../PineEditor';

// CodeMirror is large and only the Pine tab needs it, so it is a chunk of its own, fetched when that tab opens.
const PineEditor = lazy(() => import('../PineEditor').then((m) => ({ default: m.PineEditor })));

/** A plain text box: shown while the editor loads, and kept if it cannot load, so a script can still be written. */
const PlainEditor: React.FC<PineEditorProps> = ({ value, onChange, onCompile }) => (
  <textarea
    value={value}
    onChange={(e) => onChange(e.target.value)}
    onKeyDown={(e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onCompile();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.currentTarget;
        const { selectionStart: start, selectionEnd: end } = el;
        onChange(`${value.slice(0, start)}    ${value.slice(end)}`);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 4;
        });
      }
    }}
    aria-label="Pine script source"
    spellCheck={false}
    placeholder={'//@version=6\nindicator("My Indicator", overlay=true)\n...'}
    className="flex-1 w-full min-h-[240px] bg-canvas border border-line rounded p-3 text-[12.5px] leading-relaxed font-mono-num text-fg outline-none focus:border-accent resize-none"
  />
);

/** a failure while loading or drawing the editor must not take the chart down with it */
class Fallback extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('The Pine editor could not be shown; a plain text box is used instead.', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export const PineEditorSlot: React.FC<PineEditorProps> = (props) => (
  <Fallback fallback={<PlainEditor {...props} />}>
    <Suspense fallback={<PlainEditor {...props} />}>
      <PineEditor {...props} />
    </Suspense>
  </Fallback>
);
