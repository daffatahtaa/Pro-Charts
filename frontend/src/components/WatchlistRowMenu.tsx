import React, { useEffect, useRef } from 'react';

export interface RowMenuState {
  x: number;
  y: number;
  symbols: string[];
}

interface Props {
  menu: RowMenuState;
  sections: Array<{ entry: string; label: string }>;
  onClose: () => void;
  onAlert: (symbol: string) => void;
  onFlag: (symbols: string[]) => void;
  onMove: (symbols: string[], sectionEntry: string) => void;
  onRemove: (symbols: string[]) => void;
  /** For a symbol that is not in the list: offers to add it, in place of removing it. */
  onAdd?: (symbols: string[]) => void;
}

const ITEM = 'w-full px-3 py-1.5 text-left text-[12px] hover:bg-line focus:bg-line outline-none cursor-pointer';

/** The right-click menu of watchlist rows: for one symbol, or for every symbol selected. */
export const WatchlistRowMenu: React.FC<Props> = ({ menu, sections, onClose, onAlert, onFlag, onMove, onRemove, onAdd }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { symbols } = menu;
  const many = symbols.length > 1;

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

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={many ? `${symbols.length} symbols` : symbols[0]}
      style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 260) }}
      className="fixed z-50 w-[190px] bg-surface border border-line-strong rounded-md shadow-2xl py-1 text-fg select-none"
    >
      <div className="px-3 py-1 text-[10.5px] uppercase tracking-wider text-muted border-b border-line mb-1 truncate">
        {many ? `${symbols.length} symbols` : symbols[0]}
      </div>
      {!many && (
        <button role="menuitem" className={ITEM} onClick={run(() => onAlert(symbols[0]))}>
          Add alert on {symbols[0]}
        </button>
      )}
      <button role="menuitem" className={ITEM} onClick={run(() => onFlag(symbols))}>
        Flag
      </button>
      {sections.length > 0 && (
        <>
          <div className="px-3 pt-1.5 pb-0.5 text-[10px] uppercase tracking-wider text-muted">Move to section</div>
          {sections.map((s) => (
            <button key={s.entry} role="menuitem" className={`${ITEM} pl-5`} onClick={run(() => onMove(symbols, s.entry))}>
              {s.label}
            </button>
          ))}
        </>
      )}
      <div className="my-1 border-t border-line" />
      {onAdd ? (
        <button role="menuitem" className={ITEM} onClick={run(() => onAdd(symbols))}>
          Add to watchlist
        </button>
      ) : (
        <button role="menuitem" className={`${ITEM} text-down`} onClick={run(() => onRemove(symbols))}>
          {many ? `Remove ${symbols.length} symbols` : 'Remove from watchlist'}
        </button>
      )}
    </div>
  );
};
