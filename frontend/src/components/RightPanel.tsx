import React, { useCallback, useRef, useState } from 'react';
import { useChartStore } from '../store/useChartStore';
import { clampPanelWidth, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN } from '../utils/panelWidth';
import { RightRail } from './RightRail';
import { RightWatchlist } from './RightWatchlist';

const WIDTH_KEY = 'tv_right_panel_width';
const KEY_STEP = 16;

function loadWidth(): number {
  const saved = Number(localStorage.getItem(WIDTH_KEY));
  return clampPanelWidth(saved > 0 ? saved : PANEL_DEFAULT, window.innerWidth);
}

/** Right column: the panel picked on the rail (resizable with the mouse or the arrow keys) and the rail. */
export const RightPanel: React.FC = () => {
  const visible = useChartStore((s) => s.watchlistVisible);
  const [width, setWidth] = useState(loadWidth);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const commit = useCallback((next: number) => {
    const clamped = clampPanelWidth(next, window.innerWidth);
    setWidth(clamped);
    try {
      localStorage.setItem(WIDTH_KEY, String(clamped));
    } catch {
      // the width still applies for this session
    }
    window.dispatchEvent(new Event('resize')); // charts follow
  }, []);

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current || !panelRef.current) return;
    const zoom = Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
    commit((panelRef.current.getBoundingClientRect().right - e.clientX) / zoom);
  };

  return (
    <div className="flex gap-1 h-full">
      {visible && (
        <div ref={panelRef} className="relative shrink-0 flex rounded-md bg-panel overflow-hidden" style={{ width }}>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize right panel"
            aria-valuenow={width}
            aria-valuemin={PANEL_MIN}
            aria-valuemax={PANEL_MAX}
            tabIndex={0}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={onPointerMove}
            onPointerUp={() => (dragging.current = false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') commit(width + KEY_STEP);
              else if (e.key === 'ArrowRight') commit(width - KEY_STEP);
              else return;
              e.preventDefault();
            }}
            className="absolute left-0 top-0 z-10 h-full w-1.5 cursor-col-resize outline-none hover:bg-accent/40 focus-visible:bg-accent/60"
          />
          <RightWatchlist />
        </div>
      )}
      <RightRail />
    </div>
  );
};
