import { COLORS } from '../utils/palette';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  X,
  Database,
  Layers,
  Bell,
  List,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Trash2,
  FolderPlus,
  FolderMinus,
  Folder,
  ChevronDown,
  ChevronRight,
  Pencil,
  GripVertical,
  Copy,
  Volume2,
  VolumeX,
  RotateCcw,
  SlidersHorizontal,
  Flag as FlagIcon,
} from './icons';
import { api } from '../services/api';
import { unlockAudio } from '../services/sound';
import { useChartStore } from '../store/useChartStore';
import { AlertCondition, DrawingItem, TickSnapshot } from '../types/chart';
import { SymbolDetail } from './SymbolDetail';
import { AlertHistoryList } from './AlertHistoryList';
import { ScriptAlertForm, ScriptAlertList } from './ScriptAlerts';
import { CONDITION_LABEL } from '../utils/alerts';
import { channelAt, linePriceAt } from '../utils/lineAlerts';
import {
  FLAG_COLORS,
  Quote,
  SECTION_PREFIX,
  SortKey,
  WATCHLIST_COLUMNS,
  changeOf,
  classOfSection,
  columnsMinWidth,
  columnsTemplate,
  nextSelection,
  sortRun,
  stepSymbol,
  visibleSymbols,
} from '../utils/watchlist';
import { FlashPrice } from './FlashPrice';
import { WatchlistRowMenu, type RowMenuState } from './WatchlistRowMenu';
import { WatchlistColumnsMenu } from './WatchlistColumnsMenu';

const GRID = 'grid items-center gap-x-1 px-2';

export const RightWatchlist: React.FC = () => {
  const {
    symbol,
    symbolInfo,
    liveTick,
    watchlistVisible,
    rightSidebarTab,
    setRightSidebarTab,
    watchlistSymbols,
    collapsedSections,
    toggleSectionCollapsed,
    addWatchlistSection,
    renameWatchlistSection,
    removeWatchlistItemAt,
    reorderWatchlistItems,
    watchlistTicks,
    watchlistColumns: cols,
    setWatchlistColumns,
    setSymbol,
    setWatchlistTicks,
    openSymbolSearch,
    watchlistFlags,
    cycleWatchlistFlag,
    organizeWatchlist,
    mt5Status,
    drawingsList,
    drawingGroups,
    drawingsLocked,
    addEmptyDrawingGroup,
    renameEmptyDrawingGroup,
    removeEmptyDrawingGroup,
    selectedOverlayIds,
    setSelectedOverlayIds,
    toggleSelectedOverlayId,
    alerts,
    alertLines,
    alertHistory,
    addAlert,
    rearmAlert,
    removeAlert,
    bridge,
  } = useChartStore();

  const [alertPrice, setAlertPrice] = useState('');
  const [alertView, setAlertView] = useState<'active' | 'history'>('active');
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set());
  const [alertCond, setAlertCond] = useState<AlertCondition>('CROSSING');
  const [alertNote, setAlertNote] = useState('');
  const [alertSound, setAlertSound] = useState(true);
  const [alertRepeatLimit, setAlertRepeatLimit] = useState<number>(1);
  const [editingSecIdx, setEditingSecIdx] = useState<number | null>(null);
  const [editingSecText, setEditingSecText] = useState('');
  const [collapsedObjGroups, setCollapsedObjGroups] = useState<Record<string, boolean>>({});
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');
  const [draggingDrawingId, setDraggingDrawingId] = useState<string | null>(null);
  const [dropTargetGroupId, setDropTargetGroupId] = useState<string | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: SortKey | null; dir: 1 | -1 }>({ key: null, dir: -1 });
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const suppressClickRef = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const anchorRef = useRef<string | null>(null);
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const [columnsMenu, setColumnsMenu] = useState<{ x: number; y: number } | null>(null);
  const gridStyle = useMemo(() => ({ gridTemplateColumns: columnsTemplate(cols) }), [cols]);

  useEffect(() => {
    if (liveTick && !alertPrice) {
      setAlertPrice(liveTick.bid.toFixed(symbolInfo.digits ?? 2));
    }
  }, [liveTick, symbolInfo.digits, alertPrice]);

  useEffect(() => {
    setAlertPrice('');
  }, [symbol]);

  // Sections by asset class for a new list, and broker-named sections regrouped; once the
  // connection is known, because that is when the symbols are.
  useEffect(() => {
    void organizeWatchlist();
  }, [organizeWatchlist, mt5Status?.connected, mt5Status?.mode]);

  useEffect(() => {
    const realSymbols = watchlistSymbols.filter((s) => !s.startsWith(SECTION_PREFIX));
    if (!watchlistVisible || realSymbols.length === 0) return;

    let cancelled = false;
    const poll = () => {
      api
        .getTicks(realSymbols)
        .then((ticks) => {
          if (cancelled) return;
          setWatchlistTicks(ticks);
          // The backend leaves out symbols without data; an older quote must not stay on screen.
          const quoted = new Set(ticks.map((t) => t.symbol));
          setUnavailable(new Set(realSymbols.filter((s) => !quoted.has(s))));
        })
        .catch(() => {});
    };

    poll();
    const timer = window.setInterval(poll, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [watchlistVisible, watchlistSymbols, setWatchlistTicks]);

  const handleRowDragStart = (e: React.MouseEvent, idx: number, immediate = false) => {
    if (e.button !== 0 || sort.key) return; // a sorted view has no order to change
    // Don't start row drag when interacting with buttons or inputs inside the row
    const target = e.target as HTMLElement | null;
    if (!immediate && target?.closest('button, input')) return;

    if (immediate) {
      e.stopPropagation();
      e.preventDefault();
    }

    const startY = e.clientY;
    let moved = immediate;
    let curIdx = idx;
    if (immediate) {
      setDraggingIdx(idx);
    }

    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientY - startY) >= 5) {
        moved = true;
        setDraggingIdx(curIdx);
      }
      if (!moved) return;

      const listLen = useChartStore.getState().watchlistSymbols.length;
      for (let i = 0; i < listLen; i++) {
        if (i === curIdx) continue;
        const el = rowRefs.current[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if ((i > curIdx && ev.clientY > midY) || (i < curIdx && ev.clientY < midY)) {
          reorderWatchlistItems(curIdx, i);
          curIdx = i;
          setDraggingIdx(i);
          break;
        }
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      setDraggingIdx(null);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key !== key ? { key, dir: -1 } : s.dir < 0 ? { key, dir: 1 } : { key: null, dir: -1 }));

  // Each section's symbols in the sorted order; sections keep their place.
  const rows = useMemo(() => {
    const live: Record<string, Quote> = {};
    for (const [s, t] of Object.entries(watchlistTicks)) if (!unavailable.has(s)) live[s] = t;
    const out: { entry: string; idx: number }[] = [];
    let run: { entry: string; idx: number }[] = [];
    const flush = () => {
      out.push(...sortRun(run, live, sort.key, sort.dir));
      run = [];
    };
    watchlistSymbols.forEach((entry, idx) => {
      if (entry.startsWith(SECTION_PREFIX)) {
        flush();
        out.push({ entry, idx });
      } else {
        run.push({ entry, idx });
      }
    });
    flush();
    return out;
  }, [watchlistSymbols, watchlistTicks, unavailable, sort]);

  const visible = useMemo(() => visibleSymbols(rows, collapsedSections), [rows, collapsedSections]);

  /** One value of a row: the price, the move, the move in percent, the ask or the spread. */
  const valueCell = (key: SortKey, tick: TickSnapshot | undefined, digits: number, extra: string) => {
    const pct = tick?.change_pct ?? 0;
    const tone = pct >= 0 ? 'text-up' : 'text-down';
    const none = '—';
    switch (key) {
      case 'last':
        return (
          <FlashPrice
            key={key}
            value={tick?.bid}
            text={tick ? tick.bid.toFixed(digits) : none}
            className={`text-right font-mono-num text-[11.5px] text-fg ${extra}`}
          />
        );
      case 'chg': {
        const chg = tick ? changeOf(tick) : 0;
        return (
          <span key={key} className={`text-right font-mono-num text-[11px] ${tone} ${extra}`}>
            {tick ? `${chg >= 0 ? '+' : ''}${chg.toFixed(digits)}` : none}
          </span>
        );
      }
      case 'pct':
        return (
          <span key={key} className={`text-right font-mono-num text-[11px] ${tone} ${extra}`}>
            {tick ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` : none}
          </span>
        );
      case 'ask':
        return (
          <FlashPrice
            key={key}
            value={tick?.ask}
            text={tick ? tick.ask.toFixed(digits) : none}
            className={`text-right font-mono-num text-[11.5px] text-fg ${extra}`}
          />
        );
      case 'spread':
        return (
          <span key={key} className={`text-right font-mono-num text-[11px] text-soft ${extra}`}>
            {tick ? Number(tick.spread_points.toFixed(1)) : none}
          </span>
        );
    }
  };

  if (!watchlistVisible) return null;

  // Click selects: Ctrl or Cmd adds one, Shift takes a run, a plain click opens the symbol
  const handleRowClick = (e: React.MouseEvent, sym: string) => {
    if (suppressClickRef.current) return;
    const mode = e.ctrlKey || e.metaKey ? 'toggle' : e.shiftKey ? 'range' : 'plain';
    const anchor = anchorRef.current;
    setSelected((cur) => (mode === 'plain' ? [] : nextSelection(cur, visible, sym, anchor, mode)));
    if (mode !== 'range') anchorRef.current = sym;
    if (mode === 'plain') setSymbol(sym);
  };

  const handleRowContextMenu = (e: React.MouseEvent, sym: string) => {
    e.preventDefault();
    if (!selected.includes(sym)) setSelected([]);
    setRowMenu({ x: e.clientX, y: e.clientY, symbols: selected.includes(sym) ? selected : [sym] });
  };

  const removeSymbols = (symbols: string[]) => {
    symbols.forEach((s) => useChartStore.getState().removeWatchlistSymbol(s));
    setSelected([]);
  };

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = stepSymbol(visible, symbol, e.key === 'ArrowDown' ? 1 : -1);
      if (next) {
        setSymbol(next);
        setSelected([]);
        anchorRef.current = next;
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      // Not the chart's Delete: with the list in focus, a key here is for the list
      e.preventDefault();
      e.stopPropagation();
      removeSymbols(selected);
    } else if (e.key === 'Escape') {
      setSelected([]);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    const priceNum = parseFloat(alertPrice);
    if (Number.isNaN(priceNum) || priceNum <= 0) return;
    await addAlert({
      id: `alert_${Date.now()}`,
      symbol,
      price: priceNum,
      condition: alertCond,
      note: alertNote.trim(),
      active: true,
      triggered: false,
      sound_enabled: alertSound,
      repeat_limit: Math.max(0, Math.trunc(alertRepeatLimit)),
      trigger_count: 0,
    });
    setAlertNote('');
  };

  return (
    <aside className="w-full h-full min-w-0 min-h-0 flex flex-col bg-panel">
      {/* The rail picks the panel; this names it */}
      <div className="h-[34px] px-3 border-b border-line flex items-center text-[11px] font-semibold uppercase tracking-wide text-soft">
        {rightSidebarTab === 'watchlist' && 'Watchlist'}
        {rightSidebarTab === 'objects' && `Object tree (${drawingsList.length})`}
        {rightSidebarTab === 'alerts' && `Alerts (${alerts.filter((a) => a.active).length})`}
      </div>

      {/* TAB 1: WATCHLIST */}
      {rightSidebarTab === 'watchlist' && (
        <>
          <div className="px-3 py-1.5 border-b border-line flex items-center justify-end gap-1">
            <button
              onClick={() => {
                addWatchlistSection('NEW GROUP');
                setEditingSecIdx(0);
                setEditingSecText('NEW GROUP');
              }}
              title="Add section"
              className="p-0.5 rounded hover:bg-line text-muted hover:text-accent"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setColumnsMenu((m) => (m ? null : { x: r.right, y: r.bottom }));
              }}
              title="Choose columns"
              aria-label="Choose columns"
              aria-haspopup="menu"
              className="p-0.5 rounded hover:bg-line text-muted hover:text-fg"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openSymbolSearch()}
              title="Add symbol"
              className="p-0.5 rounded hover:bg-line text-muted hover:text-fg"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            tabIndex={0}
            role="group"
            aria-label="Watchlist symbols"
            onKeyDown={handleListKeyDown}
            className="flex-1 overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/50"
          >
            {/* Columns that do not fit make the list scroll sideways, the header stays on top */}
            <div style={{ minWidth: columnsMinWidth(cols) }}>
            <div
              style={gridStyle}
              className={`${GRID} sticky top-0 z-10 bg-panel py-1 text-[10.5px] text-muted border-b border-line`}
            >
              <span>Symbol</span>
              {WATCHLIST_COLUMNS.filter((c) => cols.includes(c.key)).map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => toggleSort(key)}
                  title={`Sort by ${label}`}
                  className={`text-right hover:text-fg ${sort.key === key ? 'text-fg' : ''}`}
                >
                  {label}
                  {sort.key === key ? (sort.dir < 0 ? ' ▼' : ' ▲') : ''}
                </button>
              ))}
            </div>
            <div className="divide-y divide-line/30">
            {(() => {
              let activeSectionKey = '';
              return rows.map(({ entry, idx }) => {
                if (entry.startsWith(SECTION_PREFIX)) {
                  activeSectionKey = entry;
                  const label = entry.slice(SECTION_PREFIX.length);
                  const isCollapsed = Boolean(collapsedSections[entry]);
                  const isEditing = editingSecIdx === idx;
                  return (
                    <div
                      key={`${entry}_${idx}`}
                      ref={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                      onMouseDown={(e) => handleRowDragStart(e, idx)}
                      className={`group bg-surface border-y border-line px-2 py-1.5 flex items-center justify-between gap-1 select-none ${
                        draggingIdx === idx
                          ? 'ring-1 ring-accent opacity-80 cursor-grabbing'
                          : 'cursor-grab'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <div
                          onMouseDown={(e) => handleRowDragStart(e, idx, true)}
                          title="Drag to reorder section"
                          className="cursor-grab text-muted hover:text-fg"
                        >
                          <GripVertical className="w-3 h-3" />
                        </div>
                        <button
                          onClick={() => toggleSectionCollapsed(entry)}
                          className="text-muted hover:text-fg"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editingSecText}
                            onChange={(e) => setEditingSecText(e.target.value)}
                            onBlur={() => {
                              renameWatchlistSection(idx, editingSecText);
                              setEditingSecIdx(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                renameWatchlistSection(idx, editingSecText);
                                setEditingSecIdx(null);
                              } else if (e.key === 'Escape') {
                                setEditingSecIdx(null);
                              }
                            }}
                            className="flex-1 min-w-0 px-1 py-0.5 rounded bg-surface border border-accent text-[10.5px] font-bold uppercase text-strong outline-none"
                          />
                        ) : (
                          <span
                            onDoubleClick={() => {
                              setEditingSecIdx(idx);
                              setEditingSecText(label);
                            }}
                            className="text-[10.5px] font-bold uppercase tracking-wider text-muted truncate cursor-pointer"
                            title="Double-click to rename section"
                          >
                            {label}
                          </span>
                        )}
                      </div>

                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => {
                            setEditingSecIdx(idx);
                            setEditingSecText(label);
                          }}
                          title="Rename section"
                          className="p-0.5 rounded text-muted hover:text-fg"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => removeWatchlistItemAt(idx)}
                          title="Remove section separator"
                          className="p-0.5 rounded text-muted hover:text-down"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openSymbolSearch(classOfSection(label), entry);
                        }}
                        title={`Add symbols to ${label}`}
                        className="p-0.5 rounded text-muted hover:bg-line hover:text-fg shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                // Hide pair if its parent section is collapsed
                if (activeSectionKey && collapsedSections[activeSectionKey]) {
                  return null;
                }

                const sym = entry;
                const tick = unavailable.has(sym) ? undefined : watchlistTicks[sym];
                const isSelected = sym === symbol;
                const digits = tick?.digits ?? 2;
                const flag = watchlistFlags[sym] as keyof typeof FLAG_COLORS | undefined;

                return (
                  <div
                    key={`${sym}_${idx}`}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                    }}
                    onMouseDown={(e) => handleRowDragStart(e, idx)}
                    onClick={(e) => handleRowClick(e, sym)}
                    onContextMenu={(e) => handleRowContextMenu(e, sym)}
                    aria-selected={selected.includes(sym)}
                    style={gridStyle}
                    className={`group ${GRID} py-2 transition-colors select-none ${
                      selected.includes(sym) ? 'bg-accent/10 ring-1 ring-inset ring-accent/60 ' : ''
                    }${
                      draggingIdx === idx
                        ? 'bg-accent/25 ring-1 ring-accent cursor-grabbing'
                        : isSelected
                        ? 'bg-accent/15 border-l-2 border-l-accent cursor-pointer'
                        : 'hover:bg-line/60 border-l-2 border-l-transparent cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <div
                        onMouseDown={(e) => handleRowDragStart(e, idx, true)}
                        title="Drag to reorder pair"
                        className="opacity-0 group-hover:opacity-100 cursor-grab text-muted hover:text-fg shrink-0"
                      >
                        <GripVertical className="w-3 h-3" />
                      </div>
                      <span className="text-[12px] font-semibold text-fg truncate">{sym}</span>
                      {flag && FLAG_COLORS[flag] && (
                        <i
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: FLAG_COLORS[flag] }}
                        />
                      )}
                    </div>
                    {cols.slice(0, -1).map((key) => valueCell(key, tick, digits, ''))}
                    <div className="flex items-center justify-end gap-1">
                      {/* The last column gives way to the row's actions while the pointer is on the row */}
                      {valueCell(cols[cols.length - 1], tick, digits, 'group-hover:hidden')}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          cycleWatchlistFlag(sym);
                        }}
                        title="Flag"
                        className="hidden group-hover:flex p-0.5 rounded text-muted hover:text-fg"
                      >
                        <FlagIcon className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeWatchlistItemAt(idx);
                        }}
                        title="Remove from watchlist"
                        className="hidden group-hover:flex p-0.5 rounded text-muted hover:text-down"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              });
            })()}
            </div>
            </div>
          </div>
          <SymbolDetail />
          {columnsMenu && (
            <WatchlistColumnsMenu
              at={columnsMenu}
              columns={cols}
              onChange={(next) => {
                setWatchlistColumns(next);
                // A column that is gone cannot stay the sort order
                setSort((s) => (s.key && !next.includes(s.key) ? { key: null, dir: -1 } : s));
              }}
              onClose={() => setColumnsMenu(null)}
            />
          )}
          {rowMenu && (
            <WatchlistRowMenu
              menu={rowMenu}
              sections={watchlistSymbols
                .filter((e) => e.startsWith(SECTION_PREFIX))
                .map((e) => ({ entry: e, label: e.slice(SECTION_PREFIX.length) }))}
              onClose={() => setRowMenu(null)}
              onAlert={(sym) => {
                setSymbol(sym);
                setRightSidebarTab('alerts');
              }}
              onFlag={(syms) => syms.forEach((s) => cycleWatchlistFlag(s))}
              onMove={(syms, section) => {
                useChartStore.getState().moveWatchlistSymbols(syms, section);
                setSelected([]);
              }}
              onRemove={removeSymbols}
            />
          )}
        </>
      )}

      {/* TAB 2: OBJECT TREE (LAYER MANAGER & DRAWING GROUPS) */}
      {rightSidebarTab === 'objects' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-3 py-1.5 border-b border-line flex items-center justify-between text-[11px] text-muted">
            <span>Drawings on {symbol}</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const defaultName = `Group ${
                    drawingGroups.filter((g) => g.symbol === symbol).length +
                    new Set(
                      drawingsList
                        .map((d) => (d.extendData as any)?.groupId)
                        .filter(Boolean)
                    ).size +
                    1
                  }`;
                  const name = window.prompt('New group folder name:', defaultName);
                  if (!name || !name.trim()) return;
                  if (selectedOverlayIds.length >= 1) {
                    bridge.groupOverlays?.(selectedOverlayIds, name.trim());
                  } else {
                    addEmptyDrawingGroup(symbol, name.trim());
                  }
                }}
                title="Create New Group Folder (from selection or empty)"
                className="flex items-center gap-0.5 text-accent hover:underline text-[10.5px] font-medium cursor-pointer"
              >
                <FolderPlus className="w-3 h-3" />
                <span>New Group</span>
              </button>
              {drawingsList.length > 0 && (
                <button
                  onClick={() => bridge.clearAllOverlays?.()}
                  className="text-down hover:underline text-[10.5px] cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>

          {/* Multi-Select Batch Action Bar */}
          {selectedOverlayIds.length > 1 && (
            <div className="px-2.5 py-1.5 border-b border-line bg-accent/10 flex items-center justify-between gap-1.5 text-[11px]">
              <span className="font-semibold text-accent">
                {selectedOverlayIds.length} selected
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => bridge.groupOverlays?.(selectedOverlayIds)}
                  className="px-2 py-0.5 rounded bg-accent hover:bg-accent-hover text-white text-[10.5px] font-medium cursor-pointer"
                >
                  + Group
                </button>
                <button
                  onClick={() => bridge.deleteMultipleOverlays?.(selectedOverlayIds)}
                  className="px-2 py-0.5 rounded bg-down/20 hover:bg-down/35 text-down text-[10.5px] font-medium cursor-pointer"
                >
                  Delete ({selectedOverlayIds.length})
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto divide-y divide-line/40">
            {drawingsList.length === 0 &&
            drawingGroups.filter((g) => g.symbol === symbol).length === 0 ? (
              <div className="p-6 text-center text-[11.5px] text-muted">
                No drawings on {symbol}. Draw lines, zones, or R:R boxes to manage them here.
              </div>
            ) : (
              (() => {
                const groupsMap = new Map<
                  string,
                  { groupId: string; groupName: string; items: DrawingItem[]; isEmptyFolder?: boolean }
                >();
                const ungrouped: DrawingItem[] = [];

                // Include persisted empty group folders for this symbol
                for (const g of drawingGroups) {
                  if (g.symbol === symbol) {
                    groupsMap.set(g.id, {
                      groupId: g.id,
                      groupName: g.name,
                      items: [],
                      isEmptyFolder: true,
                    });
                  }
                }

                for (const d of drawingsList) {
                  const gid = (d.extendData as any)?.groupId as string | undefined;
                  if (gid) {
                    const gName = String((d.extendData as any)?.groupName || 'Group');
                    const existing = groupsMap.get(gid);
                    if (existing) {
                      existing.items.push(d);
                      existing.isEmptyFolder = false;
                    } else {
                      groupsMap.set(gid, { groupId: gid, groupName: gName, items: [d] });
                    }
                  } else {
                    ungrouped.push(d);
                  }
                }

                const renderDrawingRow = (d: DrawingItem, indented = false) => {
                  const label = (d.extendData as any)?.label || d.label || '';
                  const isMultiSelected = selectedOverlayIds.includes(d.id);
                  const isRowLocked = drawingsLocked || d.locked;
                  const rowColor = (d.styles as any)?.line?.color || COLORS.accent;
                  return (
                    <div
                      key={d.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggingDrawingId(d.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', d.id);
                      }}
                      onDragEnd={() => {
                        setDraggingDrawingId(null);
                        setDropTargetGroupId(null);
                      }}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          toggleSelectedOverlayId(d.id);
                        } else {
                          bridge.selectOverlayById?.(d.id);
                        }
                      }}
                      className={`group ${
                        indented ? 'pl-6 pr-3' : 'px-3'
                      } py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        draggingDrawingId === d.id ? 'opacity-50' : ''
                      } ${
                        isMultiSelected
                          ? 'bg-accent/15 border-l-2 border-l-accent'
                          : 'hover:bg-line/60 border-l-2 border-l-transparent'
                      }`}
                      title="Click to select · Ctrl+Click multi-select · Drag to move into/out of a group"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <GripVertical className="w-3 h-3 text-muted/60 shrink-0 cursor-grab" />
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: rowColor }}
                        />
                        <div className="min-w-0 flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12px] font-medium text-fg truncate">
                              {d.name}
                            </span>
                            {label && (
                              <span className="px-1.5 py-0.5 rounded bg-warn/20 text-warn text-[10px] font-semibold truncate max-w-[90px]">
                                {label}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-muted font-mono-num">
                            {d.timeframe}
                          </span>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {indented && (
                          <button
                            onClick={() => bridge.removeOverlayFromGroup?.(d.id)}
                            title="Remove from group"
                            className="p-1 rounded text-muted hover:text-warn opacity-0 group-hover:opacity-100 cursor-pointer"
                          >
                            <FolderMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => bridge.toggleSingleOverlayLock?.(d.id)}
                          title={d.locked ? 'Unlock' : 'Lock'}
                          className={`p-1 rounded cursor-pointer ${
                            d.locked ? 'text-warn' : 'text-muted hover:text-fg'
                          }`}
                        >
                          {d.locked ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => bridge.toggleSingleOverlayVisible?.(d.id)}
                          title={d.visible ? 'Hide' : 'Show'}
                          className={`p-1 rounded cursor-pointer ${
                            !d.visible ? 'text-accent' : 'text-muted hover:text-fg'
                          }`}
                        >
                          {d.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => bridge.deleteSingleOverlay?.(d.id)}
                          disabled={isRowLocked}
                          title={isRowLocked ? 'Unlock to delete' : 'Delete'}
                          className={`p-1 rounded ${
                            isRowLocked
                              ? 'text-muted opacity-35 cursor-not-allowed'
                              : 'text-muted hover:text-down cursor-pointer'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                };

                return (
                  <>
                    {/* Collapsible Group Folders (Drop Targets) */}
                    {Array.from(groupsMap.values()).map((grp) => {
                      const isCollapsed = Boolean(collapsedObjGroups[grp.groupId]);
                      const memberIds = grp.items.map((i) => i.id);
                      const allLocked =
                        drawingsLocked ||
                        (grp.items.length > 0 && grp.items.every((i) => i.locked));
                      const allVisible = grp.items.every((i) => i.visible !== false);
                      const allSelected =
                        memberIds.length > 0 &&
                        memberIds.every((id) => selectedOverlayIds.includes(id));
                      const isDropTarget = dropTargetGroupId === grp.groupId;

                      return (
                        <div
                          key={grp.groupId}
                          onDragOver={(e) => {
                            if (!draggingDrawingId) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dropTargetGroupId !== grp.groupId) {
                              setDropTargetGroupId(grp.groupId);
                            }
                          }}
                          onDragLeave={() => {
                            if (dropTargetGroupId === grp.groupId) {
                              setDropTargetGroupId(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const draggedId =
                              draggingDrawingId || e.dataTransfer.getData('text/plain');
                            setDraggingDrawingId(null);
                            setDropTargetGroupId(null);
                            if (draggedId) {
                              bridge.addOverlaysToGroup?.([draggedId], grp.groupId, grp.groupName);
                            }
                          }}
                          className={`bg-panel/40 transition-all ${
                            isDropTarget ? 'ring-2 ring-inset ring-accent bg-accent/10' : ''
                          }`}
                        >
                          <div
                            onClick={() => {
                              if (memberIds.length > 0) setSelectedOverlayIds(memberIds);
                            }}
                            className={`group px-2 py-1.5 flex items-center justify-between gap-1 cursor-pointer ${
                              allSelected
                                ? 'bg-accent/20 border-l-2 border-l-accent'
                                : 'hover:bg-line/60 border-l-2 border-l-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-1 min-w-0 flex-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedObjGroups((prev) => ({
                                    ...prev,
                                    [grp.groupId]: !prev[grp.groupId],
                                  }));
                                }}
                                className="text-muted hover:text-fg cursor-pointer"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <Folder className="w-3.5 h-3.5 text-accent shrink-0" />
                              {editingGroupId === grp.groupId ? (
                                <input
                                  autoFocus
                                  value={editingGroupName}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => setEditingGroupName(e.target.value)}
                                  onBlur={() => {
                                    if (editingGroupName.trim()) {
                                      bridge.renameOverlayGroup?.(
                                        grp.groupId,
                                        editingGroupName.trim()
                                      );
                                      renameEmptyDrawingGroup(
                                        grp.groupId,
                                        editingGroupName.trim()
                                      );
                                    }
                                    setEditingGroupId(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      if (editingGroupName.trim()) {
                                        bridge.renameOverlayGroup?.(
                                          grp.groupId,
                                          editingGroupName.trim()
                                        );
                                        renameEmptyDrawingGroup(
                                          grp.groupId,
                                          editingGroupName.trim()
                                        );
                                      }
                                      setEditingGroupId(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingGroupId(null);
                                    }
                                  }}
                                  className="flex-1 min-w-0 px-1 py-0.5 rounded bg-surface border border-accent text-[11px] font-semibold text-strong outline-none"
                                />
                              ) : (
                                <span
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    setEditingGroupId(grp.groupId);
                                    setEditingGroupName(grp.groupName);
                                  }}
                                  title="Click to select group · Double-click to rename · Drop drawings here"
                                  className="text-[11.5px] font-semibold text-fg truncate"
                                >
                                  {grp.groupName}{' '}
                                  <span className="text-muted font-normal">
                                    ({grp.items.length})
                                  </span>
                                </span>
                              )}
                            </div>

                            <div
                              className="flex items-center gap-0.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() => {
                                  setEditingGroupId(grp.groupId);
                                  setEditingGroupName(grp.groupName);
                                }}
                                title="Rename group"
                                className="p-0.5 rounded text-muted hover:text-fg opacity-0 group-hover:opacity-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              {memberIds.length > 0 && (
                                <button
                                  onClick={() => bridge.cloneOverlayGroup?.(grp.groupId)}
                                  title="Clone group"
                                  className="p-0.5 rounded text-muted hover:text-accent opacity-0 group-hover:opacity-100 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              )}
                              {memberIds.length > 0 && (
                                <>
                                  <button
                                    onClick={() =>
                                      bridge.updateMultipleOverlaysStyle?.(memberIds, {
                                        locked: !allLocked,
                                      })
                                    }
                                    title={allLocked ? 'Unlock group' : 'Lock group'}
                                    className={`p-0.5 rounded cursor-pointer ${
                                      allLocked
                                        ? 'text-warn'
                                        : 'text-muted hover:text-fg'
                                    }`}
                                  >
                                    {allLocked ? (
                                      <Lock className="w-3 h-3" />
                                    ) : (
                                      <Unlock className="w-3 h-3" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() =>
                                      bridge.updateMultipleOverlaysStyle?.(memberIds, {
                                        visible: !allVisible,
                                      })
                                    }
                                    title={allVisible ? 'Hide group' : 'Show group'}
                                    className={`p-0.5 rounded cursor-pointer ${
                                      !allVisible
                                        ? 'text-accent'
                                        : 'text-muted hover:text-fg'
                                    }`}
                                  >
                                    {allVisible ? (
                                      <Eye className="w-3 h-3" />
                                    ) : (
                                      <EyeOff className="w-3 h-3" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => {
                                      bridge.ungroupOverlays?.(memberIds);
                                      removeEmptyDrawingGroup(grp.groupId);
                                    }}
                                    title="Ungroup folder"
                                    className="p-0.5 rounded text-muted hover:text-warn cursor-pointer"
                                  >
                                    <FolderMinus className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                              <button
                                disabled={memberIds.length > 0 && allLocked}
                                onClick={() => {
                                  if (memberIds.length > 0) {
                                    bridge.deleteMultipleOverlays?.(memberIds);
                                  }
                                  removeEmptyDrawingGroup(grp.groupId);
                                }}
                                title={
                                  memberIds.length > 0 && allLocked
                                    ? 'Unlock group to delete'
                                    : memberIds.length === 0
                                    ? 'Remove empty folder'
                                    : 'Delete entire group'
                                }
                                className={`p-0.5 rounded ${
                                  memberIds.length > 0 && allLocked
                                    ? 'text-muted opacity-35 cursor-not-allowed'
                                    : 'text-muted hover:text-down cursor-pointer'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {!isCollapsed && (
                            <div className="divide-y divide-line/30">
                              {grp.items.length === 0 ? (
                                <div className="pl-7 pr-3 py-2 text-[10.5px] italic text-muted">
                                  Drag drawings here to add to group
                                </div>
                              ) : (
                                grp.items.map((item) => renderDrawingRow(item, true))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Ungrouped Drawings + Ungroup Drop Zone */}
                    <div
                      onDragOver={(e) => {
                        if (!draggingDrawingId) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dropTargetGroupId !== '__ungrouped__') {
                          setDropTargetGroupId('__ungrouped__');
                        }
                      }}
                      onDragLeave={() => {
                        if (dropTargetGroupId === '__ungrouped__') {
                          setDropTargetGroupId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const draggedId =
                          draggingDrawingId || e.dataTransfer.getData('text/plain');
                        setDraggingDrawingId(null);
                        setDropTargetGroupId(null);
                        if (draggedId) {
                          bridge.removeOverlayFromGroup?.(draggedId);
                        }
                      }}
                      className={`divide-y divide-line/40 min-h-[32px] transition-all ${
                        dropTargetGroupId === '__ungrouped__'
                          ? 'ring-2 ring-inset ring-accent bg-accent/10'
                          : ''
                      }`}
                    >
                      {groupsMap.size > 0 && draggingDrawingId && (
                        <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-accent bg-accent/5">
                          Drop here to ungroup
                        </div>
                      )}
                      {ungrouped.map((d) => renderDrawingRow(d, false))}
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRICE ALERTS */}
      {rightSidebarTab === 'alerts' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div role="tablist" aria-label="Alert views" className="flex border-b border-line text-[11.5px]">
            {(
              [
                ['active', 'Alerts'],
                ['history', `History (${alertHistory.length})`],
              ] as const
            ).map(([view, label]) => (
              <button
                key={view}
                role="tab"
                aria-selected={alertView === view}
                onClick={() => setAlertView(view)}
                className={`flex-1 py-1.5 cursor-pointer ${
                  alertView === view ? 'text-accent border-b-2 border-accent' : 'text-muted hover:text-fg'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {alertView === 'history' ? (
            <AlertHistoryList />
          ) : (
            <>
          <form
            onSubmit={handleCreateAlert}
            className="p-3 border-b border-line space-y-2 bg-panel/40"
          >
            <div className="text-[11px] font-semibold text-fg">
              New Alert on {symbol}
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="any"
                required
                value={alertPrice}
                onChange={(e) => setAlertPrice(e.target.value)}
                placeholder="Target Price"
                className="no-spinner flex-1 px-2 py-1 rounded bg-panel border border-line font-mono-num text-[12px] text-strong outline-none focus:border-accent"
              />
              <select
                value={alertCond}
                onChange={(e) => setAlertCond(e.target.value as AlertCondition)}
                className="px-1.5 py-1 rounded bg-panel border border-line text-[11px] text-fg outline-none"
              >
                <option value="CROSSING">Crossing</option>
                <option value="CROSSING_UP">Cross Up</option>
                <option value="CROSSING_DOWN">Cross Down</option>
              </select>
            </div>
            <input
              type="text"
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              placeholder="Note (e.g. H4 OB touched)"
              className="w-full px-2 py-1 rounded bg-panel border border-line text-[11.5px] text-fg placeholder-muted outline-none focus:border-accent"
            />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label className="flex items-center gap-1.5 text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertSound}
                  onChange={(e) => setAlertSound(e.target.checked)}
                  className="accent-warn"
                />
                {alertSound ? (
                  <Volume2 className="w-3.5 h-3.5 text-warn" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-muted" />
                )}
                <span>Sound</span>
              </label>
              <div className="flex items-center gap-1">
                <span className="text-muted">Repeat:</span>
                <select
                  value={alertRepeatLimit}
                  onChange={(e) => setAlertRepeatLimit(Number(e.target.value))}
                  title="Auto-deactivate after X triggers (0 = Unlimited)"
                  className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] text-fg outline-none"
                >
                  <option value={1}>1× (Once)</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                  <option value={5}>5×</option>
                  <option value={10}>10×</option>
                  <option value={0}>∞ Unlimited</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-1.5 rounded bg-warn hover:bg-warn-hover text-panel font-semibold text-[11.5px] transition-colors"
            >
              + Create Price Alert
            </button>
          </form>
          <ScriptAlertForm />

          <div className="flex-1 overflow-y-auto divide-y divide-line/40">
            <ScriptAlertList />
            {alerts.length === 0 ? (
              <div className="p-6 text-center text-[11.5px] text-muted">
                No price alerts configured.
              </div>
            ) : (
              alerts.map((a) => {
                const limit = a.repeat_limit ?? 1;
                const count = a.trigger_count ?? 0;
                const isInactive = !a.active;
                const line = alertLines[a.id];
                const level = (line && linePriceAt(line, Date.now())) ?? a.price;
                // An alert on a channel watches the band between its two lines
                const band = line && channelAt(line, Date.now());
                return (
                  <div
                    key={a.id}
                    onClick={() => {
                      if (a.symbol !== symbol) setSymbol(a.symbol);
                    }}
                    className={`px-3 py-2 flex items-center justify-between gap-2 hover:bg-line/60 cursor-pointer ${
                      isInactive ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12px] font-semibold text-fg">
                          {a.symbol}
                        </span>
                        <span className="font-mono-num text-[11.5px] text-warn">
                          @ {band ? `${Number(band.lower.toFixed(5))} – ${Number(band.upper.toFixed(5))}` : Number(level.toFixed(5))}
                        </span>
                        <span
                          className={`px-1 py-0.5 rounded text-[9.5px] font-semibold ${
                            isInactive
                              ? 'bg-muted/20 text-muted'
                              : 'bg-up/20 text-up'
                          }`}
                        >
                          {isInactive ? 'DEACTIVATED' : 'ACTIVE'}
                        </span>
                        <span
                          className="px-1 py-0.5 rounded bg-panel border border-line font-mono-num text-[9.5px] text-soft"
                          title="Triggered count / Repeat limit"
                        >
                          {limit === 0 ? `${count}/∞` : `${count}/${limit}`}
                        </span>
                        {a.sound_enabled === false && (
                          <VolumeX className="w-3 h-3 text-muted" aria-label="Muted" />
                        )}
                      </div>
                      <div className="text-[10.5px] text-muted truncate">
                        {CONDITION_LABEL[a.condition]}
                        {line ? ` · ${line.label}` : ''}
                        {a.note && !line ? ` · ${a.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isInactive && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            unlockAudio();
                            rearmAlert(a.id);
                          }}
                          className="px-1.5 py-0.5 rounded bg-warn/20 hover:bg-warn/35 text-warn text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer"
                          title="Re-activate Alert"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reactivate</span>
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAlert(a.id);
                        }}
                        className="p-1 rounded text-muted hover:text-down"
                        title="Delete Alert"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* DuckDB Cache Footer */}
      <div className="px-3 py-2 border-t border-line bg-panel/60 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 text-muted">
          <Database className="w-3.5 h-3.5 text-accent" />
          <span>DuckDB Cache</span>
        </div>
        <span className="font-mono-num text-fg">
          {(mt5Status?.cached_candles_total ?? 0).toLocaleString()} bars
        </span>
      </div>
    </aside>
  );
};
