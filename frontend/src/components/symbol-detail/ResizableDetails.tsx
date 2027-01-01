import React, { useRef, useState } from 'react';
import { DETAIL_DEFAULT, DETAIL_MAX, DETAIL_MIN, clampDetailHeight } from '../../utils/symbolDetail';

const HEIGHT_KEY = 'tv_symbol_detail_height';
const KEY_STEP = 24;
// Header of the panel and a few rows of the list stay in view
const LIMIT = 'calc(100% - 240px)';

/** The lower part of the watchlist panel: its height is dragged (or set with the arrow keys). */
export const ResizableDetails: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const [height, setHeight] = useState(() =>
    clampDetailHeight(Number(localStorage.getItem(HEIGHT_KEY)) || DETAIL_DEFAULT)
  );
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; height: number } | null>(null);

  const zoom = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
  // What is on screen, which can be less than what was asked in a short window
  const shown = () => (ref.current ? ref.current.getBoundingClientRect().height / zoom() : height);

  const commit = (next: number) => {
    const clamped = clampDetailHeight(next);
    setHeight(clamped);
    try {
      localStorage.setItem(HEIGHT_KEY, String(clamped));
    } catch {
      // the height still applies for this session
    }
  };

  return (
    <section
      ref={ref}
      aria-label={label}
      className="shrink-0 flex flex-col border-t border-line"
      style={{ height, maxHeight: LIMIT }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize symbol details"
        aria-valuenow={height}
        aria-valuemin={DETAIL_MIN}
        aria-valuemax={DETAIL_MAX}
        tabIndex={0}
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, height: shown() };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current) commit(drag.current.height + (drag.current.y - e.clientY) / zoom());
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') commit(shown() + KEY_STEP);
          else if (e.key === 'ArrowDown') commit(shown() - KEY_STEP);
          else return;
          e.preventDefault();
          e.stopPropagation(); // not the chart's arrow keys
        }}
        className="h-1.5 shrink-0 cursor-row-resize outline-none hover:bg-accent/40 focus-visible:bg-accent/60"
      />
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-2.5 [&>*]:shrink-0">{children}</div>
    </section>
  );
};
