import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BarChart3,
  Code2,
  FlaskConical,
  Layers,
  LayoutGrid,
  List,
  Maximize,
  Moon,
  Palette,
  Save,
  Search,
  Settings,
  Sun,
  ToolIcon,
  UserCheck,
  Waves,
} from './icons';
import { Dialog } from './ui/Dialog';
import { Highlight } from './ui/Highlight';
import { useListNav } from './ui/useListNav';
import { api } from '../services/api';
import { getSavedPineIndicators } from '../services/pineEngine';
import { useChartStore } from '../store/useChartStore';
import type { SymbolInfo } from '../types/chart';
import { TOOL_GROUPS } from '../utils/drawingTools';
import { INDICATOR_CATALOG, newIndicator } from '../utils/indicatorCatalog';
import { rankBy } from '../utils/matchText';
import { switchTheme } from './ThemeSwitcher';

interface Entry {
  id: string;
  section: string;
  label: string;
  hint?: string;
  /** Extra words the query can hit besides the label. */
  keywords?: string;
  icon: React.ReactNode;
  run: () => void;
}

const PER_SECTION = 6;
const state = () => useChartStore.getState();
const icon = (node: React.ReactNode) => <span className="text-soft">{node}</span>;

const ACTIONS: Entry[] = [
  { id: 'a-symbol', section: 'Actions', label: 'Search symbol', hint: 'by asset class', keywords: 'find ticker pair', icon: icon(<Search size={20} />), run: () => state().setSymbolModalOpen(true) },
  { id: 'a-indicators', section: 'Actions', label: 'Indicators', keywords: 'add study', icon: icon(<BarChart3 size={20} />), run: () => state().setIndicatorsModalOpen(true) },
  { id: 'a-pine', section: 'Actions', label: 'Pine editor', keywords: 'script code', icon: icon(<Code2 size={20} />), run: () => state().openPineEditor() },
  { id: 'a-tester', section: 'Actions', label: 'Strategy tester', keywords: 'backtest', icon: icon(<FlaskConical size={20} />), run: () => state().setBacktestModalOpen(true) },
  { id: 'a-settings', section: 'Actions', label: 'Chart settings', hint: 'colors, status line, scales', keywords: 'preferences options', icon: icon(<Settings size={20} />), run: () => state().setChartSettingsModalOpen(true) },
  { id: 'a-layouts', section: 'Actions', label: 'Save layout...', hint: 'named layouts', keywords: 'workspace layouts manage', icon: icon(<LayoutGrid size={20} />), run: () => state().setLayoutsModal('layouts') },
  { id: 'a-templates', section: 'Actions', label: 'Chart templates', hint: 'look and indicators', keywords: 'save apply appearance', icon: icon(<Save size={20} />), run: () => state().setLayoutsModal('templates') },
  { id: 'a-watchlist', section: 'Actions', label: 'Show watchlist', icon: icon(<List size={20} />), run: () => state().setRightSidebarTab('watchlist') },
  { id: 'a-alerts', section: 'Actions', label: 'Show alerts', icon: icon(<Bell size={20} />), run: () => state().setRightSidebarTab('alerts') },
  { id: 'a-objects', section: 'Actions', label: 'Show object tree', keywords: 'drawings', icon: icon(<Layers size={20} />), run: () => state().setRightSidebarTab('objects') },
  { id: 'a-fullscreen', section: 'Actions', label: 'Toggle fullscreen', hint: 'Shift+F', icon: icon(<Maximize size={20} />), run: () => state().toggleChartFullscreen() },
  { id: 'a-accounts', section: 'Actions', label: 'Accounts', keywords: 'login broker', icon: icon(<UserCheck size={20} />), run: () => state().setAccountModalOpen(true) },
  { id: 'a-dark', section: 'Actions', label: 'Dark theme', keywords: 'appearance', icon: icon(<Moon size={20} />), run: () => switchTheme('dark') },
  { id: 'a-light', section: 'Actions', label: 'Light theme', keywords: 'appearance', icon: icon(<Sun size={20} />), run: () => switchTheme('light') },
  { id: 'a-navy', section: 'Actions', label: 'Navy theme', keywords: 'appearance', icon: icon(<Waves size={20} />), run: () => switchTheme('navy') },
];

const TOOLS: Entry[] = TOOL_GROUPS.flatMap((g) =>
  g.sections.flatMap((s) =>
    s.tools.map((t) => ({
      id: `t-${t.id}`,
      section: 'Drawing tools',
      label: t.label,
      hint: t.shortcut,
      keywords: s.title.toLowerCase(),
      icon: icon(<ToolIcon id={t.id} size={22} />),
      run: () => state().setActiveTool(t.id),
    }))
  )
);

const chooseSymbol = (symbol: string, info?: Partial<SymbolInfo>) => {
  state().setSymbol(symbol, info);
  state().pushRecentSymbol(symbol);
};

/** One search box for symbols, indicators, drawing tools and the app's own actions (Ctrl/Cmd+K). */
export const QuickSearchModal: React.FC = () => {
  const open = useChartStore((s) => s.quickSearchOpen);
  const recentSymbols = useChartStore((s) => s.recentSymbols);
  const savedLayouts = useChartStore((s) => s.savedLayouts);
  const chartTemplates = useChartStore((s) => s.chartTemplates);
  const [query, setQuery] = useState('');
  const [symbols, setSymbols] = useState<SymbolInfo[]>([]);
  const q = query.trim();

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSymbols([]);
      return;
    }
    if (!q) {
      setSymbols([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .getSymbols(q.split(/\s+/)[0])
        .then((list) => !cancelled && setSymbols(list.slice(0, PER_SECTION)))
        .catch(() => {});
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, q]);

  const entries = useMemo<Entry[]>(() => {
    if (!open) return [];
    const symbolEntry = (symbol: string, info?: SymbolInfo, section = 'Symbols'): Entry => ({
      id: `s-${section}-${symbol}`,
      section,
      label: symbol,
      hint: info?.description,
      icon: icon(<Search size={20} />),
      run: () => chooseSymbol(symbol, info),
    });
    if (!q) {
      return [
        ...recentSymbols.slice(0, PER_SECTION).map((s) => symbolEntry(s, undefined, 'Recent symbols')),
        ...ACTIONS,
      ];
    }
    const scripts: Entry[] = getSavedPineIndicators().map((p) => ({
      id: `p-${p.id}`,
      section: 'Indicators',
      label: p.title,
      hint: 'My script',
      keywords: `${p.shortTitle} ${p.name}`,
      icon: icon(<Code2 size={20} />),
      run: () =>
        state().addIndicator({
          id: `${p.name}_${Date.now()}`,
          name: p.name,
          paneId: p.isMain ? 'candle_pane' : '',
          isMain: p.isMain,
          calcParams: p.inputs.map((i) => i.defaultVal),
          visible: true,
        }),
    }));
    const builtIn: Entry[] = INDICATOR_CATALOG.map((t) => ({
      id: `i-${t.name}`,
      section: 'Indicators',
      label: t.label,
      hint: t.isMain ? 'Main pane' : 'Sub-pane',
      keywords: `${t.name} ${t.description}`,
      icon: icon(<BarChart3 size={20} />),
      run: () => state().addIndicator(newIndicator(t)),
    }));
    const layouts: Entry[] = savedLayouts.map((l) => ({
      id: `l-${l.id}`,
      section: 'Layouts',
      label: l.name,
      hint: 'Load layout',
      icon: icon(<LayoutGrid size={20} />),
      run: () => state().loadLayout(l.id),
    }));
    const templates: Entry[] = chartTemplates.map((t) => ({
      id: `c-${t.id}`,
      section: 'Templates',
      label: t.name,
      hint: 'Apply template',
      icon: icon(<Palette size={20} />),
      run: () => state().applyChartTemplate(t.id),
    }));
    const find = (items: Entry[]) =>
      rankBy(items, q, (e) => `${e.label} ${e.keywords ?? ''}`, PER_SECTION);
    return [
      ...symbols.map((s) => symbolEntry(s.symbol, s)),
      ...find([...scripts, ...builtIn]),
      ...find(layouts),
      ...find(templates),
      ...find(TOOLS),
      ...find(ACTIONS),
    ];
  }, [open, q, symbols, recentSymbols, savedLayouts, chartTemplates]);

  const close = () => state().setQuickSearchOpen(false);
  const pick = (i: number) => {
    const entry = entries[i];
    if (!entry) return;
    close();
    // Let this dialog close first: closing it afterwards would pull the focus away from a dialog the action opens.
    window.setTimeout(entry.run, 0);
  };
  const nav = useListNav(entries.length, pick);

  if (!open) return null;

  let lastSection = '';
  return (
    <Dialog onClose={close} label="Quick search" className="mt-16 mb-auto">
      <div className="w-[560px] max-w-full bg-surface border border-line rounded-lg shadow-tv overflow-hidden flex flex-col max-h-[70vh]">
        <div className="px-4 py-3 border-b border-line flex items-center gap-2.5">
          <Search size={20} className="text-muted" />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              nav.setIndex(0);
            }}
            onKeyDown={nav.onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="quick-search-list"
            aria-activedescendant={entries.length ? `qs-opt-${nav.index}` : undefined}
            placeholder="Search symbols, indicators, drawing tools and actions"
            className="flex-1 bg-transparent text-fg placeholder-muted outline-none text-[14px]"
          />
          <kbd className="text-[10.5px] text-muted border border-line rounded px-1.5 py-0.5">Esc</kbd>
        </div>

        <div ref={nav.listRef} id="quick-search-list" role="listbox" className="overflow-y-auto py-1 min-h-[120px]">
          {entries.length === 0 && (
            <div className="py-10 text-center text-[12px] text-muted">
              {q ? `Nothing matches “${q}”.` : 'Type to search.'}
            </div>
          )}
          {entries.map((e, i) => {
            const heading = e.section !== lastSection;
            lastSection = e.section;
            const active = i === nav.index;
            return (
              <React.Fragment key={e.id}>
                {heading && (
                  <div className="px-4 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                    {e.section}
                  </div>
                )}
                <div
                  id={`qs-opt-${i}`}
                  role="option"
                  aria-selected={active}
                  data-active={active}
                  onMouseMove={() => !active && nav.setIndex(i)}
                  onClick={() => pick(i)}
                  className={`px-4 h-9 flex items-center gap-3 cursor-pointer ${active ? 'bg-accent/15' : ''}`}
                >
                  <span className="w-6 flex justify-center shrink-0">{e.icon}</span>
                  <span className="flex-1 min-w-0 truncate text-[13px] text-fg">
                    <Highlight text={e.label} query={q} />
                  </span>
                  {e.hint && (
                    <span className="text-[11px] text-muted shrink-0 truncate max-w-[40%]">
                      <Highlight text={e.hint} query={q} />
                    </span>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
};
