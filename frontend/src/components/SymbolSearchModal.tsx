import { Dialog } from './ui/Dialog';
import { Highlight } from './ui/Highlight';
import { Tabs } from './ui/Tabs';
import { useListNav } from './ui/useListNav';
import React, { useEffect, useRef, useState } from 'react';
import { Search, X, Plus, Check, Database, Clock } from './icons';
import { api } from '../services/api';
import { useChartStore } from '../store/useChartStore';
import { parseInterval, SymbolInfo } from '../types/chart';

// The tabs until the broker's own classes are known (or when they cannot be read).
const FALLBACK_CLASSES = [
  'Forex', 'Metals', 'Oil & Gas', 'Commodities', 'Indices', 'Stocks', 'ETFs', 'Futures', 'Crypto', 'Other',
];
const PAGE_SIZE = 200; // the server's default page

export const SymbolSearchModal: React.FC = () => {
  const {
    symbolModalOpen,
    setSymbolModalOpen,
    symbolSearchInitialQuery,
    symbolSearchInitialCategory,
    clearSymbolSearchInitialQuery,
    setSymbol,
    setTimeframe,
    watchlistSymbols,
    addWatchlistSymbol,
    recentSymbols,
    pushRecentSymbol,
    compareTarget,
    addCompareSymbol,
  } = useChartStore();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [classes, setClasses] = useState<string[]>([]);
  const [symbols, setSymbols] = useState<SymbolInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Combo Syntax: "XAUUSD 45m" or "EURUSD 2h"
  const parts = search.trim().split(/\s+/);
  const symbolQuery = parts[0] || '';
  const comboInterval = parts.length >= 2 ? parseInterval(parts[1]) : null;

  const commitSelection = (s: Partial<SymbolInfo> & { symbol: string }) => {
    if (compareTarget) {
      addCompareSymbol(compareTarget, s.symbol);
      setSymbolModalOpen(false);
      return;
    }
    setSymbol(s.symbol, s);
    pushRecentSymbol(s.symbol);
    if (comboInterval) {
      setTimeframe(comboInterval.tf);
    }
    setSymbolModalOpen(false);
  };
  const nav = useListNav(symbols.length, (i) => symbols[i] && commitSelection(symbols[i]));
  const { setIndex } = nav;

  // Sync initial query when opened via global type-to-search (A-Z)
  useEffect(() => {
    if (symbolModalOpen) {
      setCategory(symbolSearchInitialCategory || 'All');
      if (symbolSearchInitialQuery) {
        setSearch(symbolSearchInitialQuery);
      }
      window.setTimeout(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 10);
    } else {
      setSearch('');
      setIndex(0);
      clearSymbolSearchInitialQuery();
    }
  }, [symbolModalOpen, symbolSearchInitialQuery, symbolSearchInitialCategory, clearSymbolSearchInitialQuery, setIndex]);

  // One tab per asset class the broker offers
  useEffect(() => {
    if (!symbolModalOpen) return;
    let cancelled = false;
    api
      .getSymbolClasses()
      .then((list) => !cancelled && setClasses(list.map((c) => c.name)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbolModalOpen]);

  useEffect(() => {
    if (!symbolModalOpen) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .getSymbols(symbolQuery, category)
        .then((list) => {
          if (!cancelled) {
            setSymbols(list);
            setHasMore(list.length === PAGE_SIZE);
            setIndex(0);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [symbolModalOpen, symbolQuery, category, setIndex]);

  const loadMore = () => {
    api
      .getSymbols(symbolQuery, category, symbols.length)
      .then((next) => {
        setSymbols((prev) => [...prev, ...next]);
        setHasMore(next.length === PAGE_SIZE);
      })
      .catch(() => {});
  };

  if (!symbolModalOpen) return null;

  const tabs = ['All', ...(classes.length > 0 ? classes : FALLBACK_CLASSES)];
  if (!tabs.includes(category)) tabs.push(category); // a class asked for by a watchlist section stays visible

  return (
    <Dialog onClose={() => setSymbolModalOpen(false)} label="Symbol search" className="mt-16 mb-auto">
      <div
        className="w-[640px] max-w-[calc(100vw-2rem)] bg-surface border border-line rounded-lg shadow-tv overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-fg">
              {compareTarget ? 'Compare symbol' : 'Symbol Search (MT5)'}
            </h2>
            {comboInterval && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-accent/20 text-accent text-[11px] font-semibold">
                <Clock className="w-3 h-3" />+ Switch to {comboInterval.tf}
              </span>
            )}
          </div>
          <button
            onClick={() => setSymbolModalOpen(false)}
            aria-label="Close"
            className="p-1 rounded text-muted hover:bg-line hover:text-fg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-4 py-2.5 border-b border-line flex items-center gap-2 bg-panel/60">
          <Search className="w-4 h-4 text-muted" />
          <input
            ref={inputRef}
            data-autofocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setSymbolModalOpen(false);
              } else {
                nav.onKeyDown(e);
              }
            }}
            placeholder="Search symbol or combo (e.g. XAUUSD, EURUSD 45m, GBPUSD 2h)..."
            className="flex-1 bg-transparent text-fg placeholder-muted outline-none text-[13px]"
          />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Clear" className="text-muted hover:text-fg">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Asset class tabs: All, then one per class the broker offers */}
        <Tabs
          label="Asset class"
          orientation="horizontal"
          value={category}
          onChange={setCategory}
          items={tabs.map((name) => ({ id: name, label: name }))}
          className="px-4 py-2 border-b border-line flex items-center gap-1.5 overflow-x-auto"
          tabClassName={(active) =>
            `px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors shrink-0 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent ${
              active ? 'bg-accent text-white' : 'bg-panel text-muted hover:text-fg hover:bg-line'
            }`
          }
        />

        {/* Recently chosen symbols */}
        {!symbolQuery && category === 'All' && recentSymbols.length > 0 && (
          <div className="px-4 py-2 border-b border-line flex items-center gap-1.5 flex-wrap">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted mr-1">Recent</span>
            {recentSymbols.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => commitSelection({ symbol: name })}
                className="px-2 py-0.5 rounded bg-panel text-[11.5px] font-medium text-fg hover:bg-line"
              >
                {name}
              </button>
            ))}
          </div>
        )}

        {/* Results List */}
        <div ref={nav.listRef} className="flex-1 overflow-y-auto divide-y divide-line/40 min-h-[280px]">
          {loading ? (
            <div className="py-12 text-center text-muted text-[12px]">
              Loading MT5 symbols...
            </div>
          ) : symbols.length === 0 ? (
            <div className="py-12 text-center text-muted text-[12px]">
              No matching symbols found.
            </div>
          ) : (
            symbols.map((s, idx) => {
              const inWatchlist = watchlistSymbols.includes(s.symbol);
              const isHighlighted = idx === nav.index;
              return (
                <div
                  key={s.symbol}
                  data-active={isHighlighted}
                  onMouseMove={() => !isHighlighted && nav.setIndex(idx)}
                  onClick={() => commitSelection(s)}
                  className={`px-4 py-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                    isHighlighted ? 'bg-accent/15' : 'hover:bg-line/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-semibold text-[13px] text-fg w-28 shrink-0">
                      <Highlight text={s.symbol} query={symbolQuery} />
                    </span>
                    <span className="text-[12px] text-muted truncate">
                      <Highlight text={s.description} query={symbolQuery} />
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(s.cached_bars ?? 0) > 0 && (
                      <span
                        title="Cached in DuckDB"
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-up/15 text-up text-[10px] font-mono-num"
                      >
                        <Database className="w-2.5 h-2.5" />
                        {s.cached_bars?.toLocaleString()}
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-panel text-muted text-[10px]">
                      {s.category}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        addWatchlistSymbol(s.symbol);
                      }}
                      title={inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                      className={`p-1 rounded transition-colors ${
                        inWatchlist
                          ? 'text-up'
                          : 'text-muted hover:bg-line hover:text-fg'
                      }`}
                    >
                      {inWatchlist ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {!loading && hasMore && (
            <button
              type="button"
              onClick={loadMore}
              className="w-full py-2 text-[12px] font-medium text-accent hover:bg-line/60"
            >
              Load more
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
};
