import React from 'react';
import { useChartStore } from '../store/useChartStore';
import { GESTURES, PANE_SHORTCUT_LABEL, SHORTCUTS, formatCombo } from '../utils/shortcuts';
import { X } from './icons';
import { Dialog } from './ui/Dialog';

/** Every shortcut, grouped, written from the same list the handlers use. */
export const ShortcutsDialog: React.FC = () => {
  const open = useChartStore((s) => s.shortcutsOpen);
  const setOpen = useChartStore((s) => s.setShortcutsOpen);
  if (!open) return null;

  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  const mod = formatCombo({ code: 'Digit1', alt: true }).replace(/1$/, '');

  return (
    <Dialog onClose={() => setOpen(false)} label="Keyboard shortcuts">
      <div
        className="w-[620px] max-w-[calc(100vw-2rem)] max-h-[80vh] overflow-y-auto bg-surface border border-line rounded-lg shadow-tv"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-surface px-4 py-3 border-b border-line flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-fg">Keyboard shortcuts</h2>
          <button
            type="button"
            data-autofocus
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="p-1 rounded text-muted hover:text-fg hover:bg-line"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          {groups.map((g) => (
            <section key={g}>
              <h3 className="text-[10.5px] uppercase tracking-wider text-muted mb-1.5">{g}</h3>
              <ul className="flex flex-col gap-1">
                {SHORTCUTS.filter((s) => s.group === g).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="text-fg">{s.label}</span>
                    <span className="flex gap-1 shrink-0">
                      {[s, ...(s.also ?? [])].map((c, i) => (
                        <kbd
                          key={i}
                          className="px-1.5 py-0.5 rounded border border-line bg-panel font-mono-num text-[11px] text-muted whitespace-nowrap"
                        >
                          {formatCombo(c)}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
                {g === 'General' && (
                  <li className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="text-fg">{PANE_SHORTCUT_LABEL}</span>
                    <kbd className="px-1.5 py-0.5 rounded border border-line bg-panel font-mono-num text-[11px] text-muted whitespace-nowrap">
                      {mod}1…9
                    </kbd>
                  </li>
                )}
              </ul>
            </section>
          ))}
          <section>
            <h3 className="text-[10.5px] uppercase tracking-wider text-muted mb-1.5">Mouse</h3>
            <ul className="flex flex-col gap-1">
              {GESTURES.map((g) => (
                <li key={g.label} className="flex items-center justify-between gap-3 text-[12px]">
                  <span className="text-fg">{g.label}</span>
                  <span className="text-muted text-[11px] text-right">{g.keys}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </Dialog>
  );
};
