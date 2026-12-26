import React from 'react';
import { Bell, Code2, FlaskConical, Layers, List } from './icons';
import { useChartStore } from '../store/useChartStore';

type RailItem = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Panel shown in the right column. Items without one launch something instead. */
  panel?: 'watchlist' | 'alerts' | 'objects';
  run?: () => void;
  /** Shows the item as pressed while that bottom panel is open (run toggles it). */
  toggles?: 'tester';
};

/** The right rail. Calendar, screener and the EA manager add their entries here. */
const RAIL_ITEMS: RailItem[] = [
  { id: 'watchlist', label: 'Watchlist, details and news', icon: List, panel: 'watchlist' },
  { id: 'alerts', label: 'Alerts', icon: Bell, panel: 'alerts' },
  { id: 'objects', label: 'Object tree', icon: Layers, panel: 'objects' },
  { id: 'pine', label: 'Pine editor', icon: Code2, run: () => useChartStore.getState().openPineEditor() },
  {
    id: 'tester',
    label: 'Strategy tester',
    icon: FlaskConical,
    toggles: 'tester',
    run: () => {
      const st = useChartStore.getState();
      st.setStrategyTesterOpen(!st.strategyTesterOpen);
    },
  },
];

export const RightRail: React.FC = () => {
  const tab = useChartStore((s) => s.rightSidebarTab);
  const visible = useChartStore((s) => s.watchlistVisible);
  const setTab = useChartStore((s) => s.setRightSidebarTab);
  const toggle = useChartStore((s) => s.toggleWatchlist);
  const testerOpen = useChartStore((s) => s.strategyTesterOpen);

  return (
    <nav
      aria-label="Right panel"
      className="w-[44px] shrink-0 rounded-md bg-panel flex flex-col items-center py-1.5 gap-1"
    >
      {RAIL_ITEMS.map(({ id, label, icon: Icon, panel, run, toggles }) => {
        const active = panel ? visible && tab === panel : toggles === 'tester' && testerOpen;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            data-rail={id}
            aria-pressed={panel || toggles ? active : undefined}
            onClick={() => (panel ? (active ? toggle() : setTab(panel)) : run?.())}
            className={`p-2 rounded cursor-pointer transition-colors ${
              active ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-line hover:text-fg'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" />
          </button>
        );
      })}
    </nav>
  );
};
