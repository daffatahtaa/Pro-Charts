import React, { useEffect, useRef, useState } from 'react';

/** The row `delta` rows after `index`, wrapping at both ends; 0 for an empty list. */
export function stepIndex(index: number, delta: number, count: number): number {
  return count <= 0 ? 0 : (((index + delta) % count) + count) % count;
}

/**
 * Keyboard navigation of a result list while the focus stays in the search box: Up/Down move the
 * active row (wrapping), PageUp/PageDown move by 8, Enter picks it. Put `listRef` on the scrolling
 * list and `data-active` on the active row; the list scrolls to keep that row in view.
 */
export function useListNav(count: number, onPick: (index: number) => void) {
  const [raw, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const index = Math.min(raw, Math.max(0, count - 1));

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, count]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (count === 0) return;
    const step = (delta: number) => {
      e.preventDefault();
      setIndex(stepIndex(index, delta, count));
    };
    if (e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowUp') step(-1);
    else if (e.key === 'PageDown') step(Math.min(8, count - 1 - index) || 1);
    else if (e.key === 'PageUp') step(-Math.min(8, index) || -1);
    else if (e.key === 'Enter') {
      e.preventDefault();
      onPick(index);
    }
  };

  return { index, setIndex, onKeyDown, listRef };
}
