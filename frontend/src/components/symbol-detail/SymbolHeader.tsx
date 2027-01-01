import React, { useCallback, useState } from 'react';
import { useChartStore } from '../../store/useChartStore';
import { loadNote } from '../../utils/symbolNotes';
import { MoreHorizontal, Pencil } from '../icons';
import { WatchlistRowMenu, type RowMenuState } from '../WatchlistRowMenu';
import { SymbolBadge } from './SymbolBadge';
import { SymbolNote } from './SymbolNote';

const BUTTON = 'p-1 rounded text-muted hover:text-fg hover:bg-line cursor-pointer';
const CHIP = 'rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium';
const FEEDS = { mt5: 'MT5', sim: 'Simulated', offline: 'Offline' } as const;

interface Props {
  symbol: string;
  description: string;
  category: string;
  market: { isOpen: boolean; label: string };
}

/** Who the symbol is: badge, names, its note and actions, where the data is from and the session. */
export const SymbolHeader: React.FC<Props> = ({ symbol, description, category, market }) => {
  const mode = useChartStore((s) => s.mt5Status?.mode);
  const listed = useChartStore((s) => s.watchlistSymbols.includes(symbol));
  const [noteOpen, setNoteOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<RowMenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const showNote = noteOpen === symbol;
  const hasNote = loadNote(symbol) !== '';

  return (
    <>
      <div className="flex items-center gap-2.5">
        <SymbolBadge symbol={symbol} category={category} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-strong leading-tight truncate">{symbol}</div>
          <div className="text-[11.5px] text-soft truncate" title={description}>
            {description && description !== symbol ? description : category}
          </div>
        </div>
        <button
          type="button"
          aria-label="Note"
          title="Note"
          aria-pressed={showNote}
          onClick={() => setNoteOpen(showNote ? null : symbol)}
          className={`${BUTTON} ${hasNote ? 'text-accent' : ''}`}
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label={`${symbol} actions`}
          title="More"
          aria-haspopup="menu"
          onClick={(e) => {
            const at = e.currentTarget.getBoundingClientRect();
            setMenu({ x: at.left, y: at.bottom, symbols: [symbol] });
          }}
          className={BUTTON}
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        {mode && <span className={`${CHIP} text-soft`}>{FEEDS[mode]}</span>}
        <span className={`${CHIP} flex items-center gap-1.5 ${market.isOpen ? 'text-up' : 'text-muted'}`}>
          <i className={`w-1.5 h-1.5 rounded-full ${market.isOpen ? 'bg-up' : 'bg-muted'}`} />
          {`Market ${market.label.toLowerCase()}`}
        </span>
      </div>

      {showNote && <SymbolNote key={symbol} symbol={symbol} />}

      {menu && menu.symbols[0] === symbol && (
        <WatchlistRowMenu
          menu={menu}
          sections={[]}
          onClose={closeMenu}
          onMove={() => {}}
          onAlert={() => useChartStore.getState().setRightSidebarTab('alerts')}
          onFlag={(syms) => syms.forEach((s) => useChartStore.getState().cycleWatchlistFlag(s))}
          onRemove={(syms) => syms.forEach((s) => useChartStore.getState().removeWatchlistSymbol(s))}
          onAdd={listed ? undefined : (syms) => syms.forEach((s) => useChartStore.getState().addWatchlistSymbol(s))}
        />
      )}
    </>
  );
};
