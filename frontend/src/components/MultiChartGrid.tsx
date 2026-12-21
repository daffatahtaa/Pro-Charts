import React, { useEffect, useState } from 'react';
import { marketWs } from '../services/ws';
import { PaneContext } from '../store/paneScope';
import { useChartStore } from '../store/useChartStore';
import { layoutSpec, paneIdsFor } from '../utils/layouts';
import { ChartContainer } from './ChartContainer';

/** The charts of the layout: one ChartContainer per pane, each reading its own symbol and interval. */
export const MultiChartGrid: React.FC = () => {
  const layoutMode = useChartStore((s) => s.layoutMode);
  const activePaneId = useChartStore((s) => s.activePaneId);
  const setActivePaneId = useChartStore((s) => s.setActivePaneId);
  const secondaryPanes = useChartStore((s) => s.secondaryPanes);
  const [maximized, setMaximized] = useState<string | null>(null);

  const ids = paneIdsFor(layoutMode);
  const { cols, rows } = layoutSpec(layoutMode);
  const multi = ids.length > 1;

  // The main chart streams on the socket itself; every other visible pane needs a stream of its own
  useEffect(() => {
    const streams = paneIdsFor(layoutMode)
      .slice(1)
      .map((pid) => ({
        symbol: secondaryPanes[pid]?.symbol || 'EURUSD',
        tf: secondaryPanes[pid]?.timeframe || '1h',
      }));
    marketWs.setExtraSubscriptions(streams);
    return () => marketWs.setExtraSubscriptions([]);
  }, [layoutMode, secondaryPanes]);

  // A maximized pane that the new layout does not have is no longer maximized
  useEffect(() => {
    setMaximized((m) => (m && paneIdsFor(layoutMode).includes(m as never) ? m : null));
  }, [layoutMode]);

  const shown = maximized ?? null;
  const gridCols = shown ? 1 : cols;
  const gridRows = shown ? 1 : rows;

  return (
    <div
      className="flex-1 grid min-w-0 min-h-0 overflow-hidden bg-line gap-[1px]"
      style={{
        gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${gridRows}, minmax(0, 1fr))`,
      }}
    >
      {ids.map((pid, i) => {
        const active = multi && activePaneId === pid;
        return (
          <div
            key={pid}
            data-pane={pid}
            onMouseDownCapture={() => setActivePaneId(pid)}
            className={`relative flex min-w-0 min-h-0 overflow-hidden ${
              shown && shown !== pid ? 'hidden' : ''
            } ${active ? 'ring-2 ring-inset ring-accent z-[2]' : ''}`}
          >
            {active && (
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-accent z-30 pointer-events-none" />
            )}
            {multi && (
              <div
                onDoubleClick={() => setMaximized((m) => (m === pid ? null : pid))}
                title={`Pane ${i + 1} (Alt+${i + 1}). Double-click to ${shown === pid ? 'restore' : 'enlarge'}`}
                className={`absolute top-1.5 right-14 z-20 px-1.5 py-0.5 rounded border text-[10.5px] font-semibold font-mono-num select-none cursor-pointer pointer-events-auto ${
                  active
                    ? 'bg-accent border-accent text-white'
                    : 'bg-surface/90 border-line text-muted hover:text-fg'
                }`}
              >
                {i + 1}
              </div>
            )}
            <PaneContext.Provider value={pid}>
              <ChartContainer paneId={pid} />
            </PaneContext.Provider>
          </div>
        );
      })}
    </div>
  );
};
