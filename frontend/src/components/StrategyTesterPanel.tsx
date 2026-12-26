import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BarChart3, FlaskConical, X } from './icons';
import { Tabs, type TabItem } from './ui/Tabs';
import { OverviewTab } from './strategyTester/OverviewTab';
import { SummaryTab } from './strategyTester/SummaryTab';
import { TradesTab } from './strategyTester/TradesTab';
import { useChartStore } from '../store/useChartStore';
import { getStrategyReports, subscribeStrategyReports } from '../services/pine/strategyReports';
import { clampTesterHeight, TESTER_DEFAULT, TESTER_MAX, TESTER_MIN } from '../services/strategyTesterView';

type TesterTab = 'overview' | 'summary' | 'trades';

const HEIGHT_KEY = 'tv_strategy_tester_height';
const KEY_STEP = 16;

const TAB_STYLE = (active: boolean) =>
  `flex items-center gap-1.5 px-2 py-0.5 rounded text-[11.5px] font-medium whitespace-nowrap cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent transition-colors ${
    active ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg'
  }`;

const EXAMPLE = `//@version=6
strategy("My strategy", overlay=true)
if ta.crossover(ta.sma(close, 10), ta.sma(close, 30))
    strategy.entry("Long", strategy.long)`;

function loadHeight(): number {
  let saved = TESTER_DEFAULT;
  try {
    const n = Number(localStorage.getItem(HEIGHT_KEY));
    if (n > 0) saved = n;
  } catch {
    // the default applies
  }
  return clampTesterHeight(saved, window.innerHeight);
}

/**
 * The report of the Pine strategies on the chart, in a panel above the trading dock: overview with the equity
 * curve, the performance summary, and the list of trades. Esc closes it, and the focus goes back to the rail.
 */
export const StrategyTesterPanel = React.memo(function StrategyTesterPanel() {
  const reports = useSyncExternalStore(subscribeStrategyReports, getStrategyReports);
  const timeZone = useChartStore((s) => s.timezone);
  const digits = useChartStore((s) => s.symbolInfo.digits);
  const setOpen = useChartStore((s) => s.setStrategyTesterOpen);
  const openPineEditor = useChartStore((s) => s.openPineEditor);
  const openPaperReport = useChartStore((s) => s.setBacktestModalOpen);

  const names = Object.keys(reports);
  const [picked, setPicked] = useState('');
  // a strategy that left the chart can no longer be the picked one
  const name: string | undefined = names.includes(picked) ? picked : names[0];
  const report = name === undefined ? undefined : reports[name];
  const [tab, setTab] = useState<TesterTab>('overview');

  const [height, setHeight] = useState(loadHeight);
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const commit = useCallback((next: number) => {
    const clamped = clampTesterHeight(next, window.innerHeight);
    setHeight(clamped);
    try {
      localStorage.setItem(HEIGHT_KEY, String(clamped));
    } catch {
      // the height still applies for this session
    }
  }, []);

  // opened from the rail, the focus moves in, so the keyboard can reach the panel (it comes before the rail in the page)
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], [data-autofocus]')?.focus({ preventScroll: true });
  }, []);

  const close = () => {
    const hadFocus = root.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    if (hadFocus) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-rail="tester"]')?.focus());
  };

  // the notices are listed on the overview; a count on its tab says they are there
  const notices = report?.notices.length ?? 0;
  const tabs: TabItem<TesterTab>[] = [
    {
      id: 'overview',
      label: 'Overview',
      badge:
        notices > 0 ? (
          <span title={`${notices} notice${notices === 1 ? '' : 's'}`} className="px-1 rounded bg-warn/20 text-warn text-[10px] font-mono-num">
            {notices}
          </span>
        ) : undefined,
    },
    { id: 'summary', label: 'Performance summary' },
    { id: 'trades', label: 'List of trades' },
  ];

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current || !root.current) return;
    const zoom = Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
    commit((root.current.getBoundingClientRect().bottom - e.clientY) / zoom);
  };

  return (
    <div ref={root} className="ui-scaled shrink min-h-0 rounded-md overflow-hidden" style={{ height }}>
      <section
        aria-label="Strategy tester"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
        className="relative h-full flex flex-col bg-surface border-t border-line"
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize strategy tester"
          aria-valuenow={height}
          aria-valuemin={TESTER_MIN}
          aria-valuemax={TESTER_MAX}
          tabIndex={0}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={onPointerMove}
          onPointerUp={() => (dragging.current = false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') commit(height + KEY_STEP);
            else if (e.key === 'ArrowDown') commit(height - KEY_STEP);
            else return;
            e.preventDefault();
          }}
          title="Drag up/down to resize the strategy tester"
          className="absolute left-0 top-0 z-20 h-[5px] w-full touch-none cursor-ns-resize outline-none hover:bg-accent/60 focus-visible:bg-accent/70"
        />

        <div className="h-[32px] shrink-0 px-3 flex items-center gap-2.5 border-b border-line/60 select-none">
          <FlaskConical className="w-3.5 h-3.5 text-accent shrink-0" />
          <h2 className="text-[12px] font-semibold text-fg whitespace-nowrap">Strategy Tester</h2>
          {names.length > 1 ? (
            <select
              value={name ?? ''}
              onChange={(e) => setPicked(e.target.value)}
              aria-label="Strategy"
              className="max-w-[220px] bg-panel border border-line rounded text-[11px] text-fg px-1.5 py-0.5 outline-none focus-visible:border-accent"
            >
              {names.map((n) => (
                <option key={n} value={n}>
                  {reports[n].title || n}
                </option>
              ))}
            </select>
          ) : (
            name !== undefined && <span className="max-w-[220px] truncate text-[11.5px] text-muted">{report?.title || name}</span>
          )}
          {report && (
            <>
              <div className="w-[1px] h-4 bg-line shrink-0" />
              <Tabs items={tabs} value={tab} onChange={setTab} label="Strategy report" orientation="horizontal" className="flex items-center gap-1 min-w-0" tabClassName={TAB_STYLE} />
            </>
          )}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {report && (
              <button
                type="button"
                onClick={() => openPaperReport(true)}
                title="Open the report of the paper account (Bar Replay trades)"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-accent/10 hover:bg-accent/20 text-accent text-[11px] font-medium outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                <BarChart3 className="w-3 h-3" />
                <span>Paper account report</span>
              </button>
            )}
            <button
              type="button"
              onClick={close}
              title="Close (Esc)"
              aria-label="Close strategy tester"
              className="p-1 rounded text-muted hover:bg-line hover:text-fg outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div role="tabpanel" aria-label={report ? tabs.find((t) => t.id === tab)?.label : 'Strategy tester'} className="flex-1 min-h-0 bg-panel">
          {report && name !== undefined ? (
            tab === 'overview' ? (
              <OverviewTab key={name} report={report} timeZone={timeZone} />
            ) : tab === 'summary' ? (
              <SummaryTab key={name} report={report} />
            ) : (
              <TradesTab key={name} report={report} timeZone={timeZone} digits={digits} />
            )
          ) : (
            <div className="h-full overflow-auto flex items-center justify-center p-4">
              <div className="max-w-[520px] text-center">
                <FlaskConical className="w-6 h-6 mx-auto mb-1.5 text-muted" />
                <h3 className="text-[13px] font-semibold text-fg">No strategy on the chart</h3>
                <p className="mt-1 text-[12px] text-muted">
                  A Pine script that is declared with <code className="font-mono-num text-fg">strategy(...)</code> places simulated orders on
                  the candles of the chart. Add one from the Pine editor and its report shows up here.
                </p>
                <pre className="mt-2.5 px-3 py-2 rounded bg-surface border border-line text-left text-[11px] leading-[1.45] font-mono-num text-fg overflow-x-auto">
                  {EXAMPLE}
                </pre>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    data-autofocus
                    onClick={openPineEditor}
                    className="px-3 py-1.5 rounded bg-accent hover:bg-accent-hover text-white text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-panel"
                  >
                    Open Pine editor
                  </button>
                  <button
                    type="button"
                    onClick={() => openPaperReport(true)}
                    className="px-3 py-1.5 rounded border border-line text-fg hover:bg-line/40 text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-accent"
                  >
                    Paper account report
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
});
