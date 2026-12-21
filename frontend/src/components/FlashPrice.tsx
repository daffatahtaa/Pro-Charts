import React, { useEffect, useRef, useState } from 'react';
import { flashDirection } from '../utils/watchlist';

/** A price that flashes green when it goes up and red when it goes down. */
export const FlashPrice: React.FC<{ value: number | undefined; text: string; className?: string }> = ({
  value,
  text,
  className = '',
}) => {
  const prev = useRef(value);
  const [dir, setDir] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const d = flashDirection(prev.current, value);
    prev.current = value;
    if (!d) return;
    setDir(d);
    const timer = window.setTimeout(() => setDir(null), 600);
    return () => window.clearTimeout(timer);
  }, [value]);

  return (
    <span
      className={`${className} rounded-sm transition-colors duration-300 ${
        dir === 'up' ? 'bg-up/30' : dir === 'down' ? 'bg-down/30' : ''
      }`}
    >
      {text}
    </span>
  );
};
