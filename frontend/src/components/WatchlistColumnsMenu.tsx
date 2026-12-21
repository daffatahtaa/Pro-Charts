import React, { useEffect, useRef } from 'react';
import { Check } from './icons';
import { WATCHLIST_COLUMNS, type SortKey } from '../utils/watchlist';

interface Props {
  /** Where to open, in screen pixels (the button's bottom right) */
  at: { x: number; y: number };
  columns: SortKey[];
  onChange: (columns: SortKey[]) => void;
  onClose: () => void;
}

/** Which columns the watchlist shows. One always stays, so a row keeps somewhere to show its actions. */
export const WatchlistColumnsMenu: React.FC<Props> = ({ at, columns, onChange, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);

  const toggle = (key: SortKey) => {
    const next = columns.includes(key) ? columns.filter((k) => k !== key) : [...columns, key];
    // Display order is the catalogue's, not the order they were ticked in
    if (next.length > 0) onChange(WATCHLIST_COLUMNS.map((c) => c.key).filter((k) => next.includes(k)));
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Watchlist columns"
      style={{ left: Math.max(8, Math.min(at.x - 150, window.innerWidth - 158)), top: at.y + 4 }}
      className="fixed z-50 w-[150px] bg-surface border border-line-strong rounded-md shadow-2xl py-1 text-fg select-none"
    >
      <div className="px-3 py-1 text-[10.5px] uppercase tracking-wider text-muted border-b border-line mb-1">Columns</div>
      {WATCHLIST_COLUMNS.map(({ key, label }) => {
        const on = columns.includes(key);
        const last = on && columns.length === 1;
        return (
          <button
            key={key}
            role="menuitemcheckbox"
            aria-checked={on}
            aria-disabled={last}
            title={last ? 'At least one column stays' : undefined}
            onClick={() => toggle(key)}
            className={`w-full px-3 py-1.5 flex items-center gap-2 text-left text-[12px] hover:bg-line focus:bg-line outline-none cursor-pointer ${
              last ? 'opacity-60 cursor-not-allowed' : ''
            }`}
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">{on && <Check className="w-3.5 h-3.5 text-accent" />}</span>
            {label}
          </button>
        );
      })}
    </div>
  );
};
