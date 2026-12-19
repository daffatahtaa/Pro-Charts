import React, { useRef } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  /** A count or mark at the end of the tab. */
  badge?: React.ReactNode;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Accessible name of the list of tabs. */
  label: string;
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  tabClassName?: (active: boolean) => string;
}

const base = 'flex items-center gap-2 text-[12px] font-medium transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent';
const side = (active: boolean) =>
  `${base} px-3 py-2 rounded ${active ? 'bg-accent/15 text-accent' : 'text-fg hover:bg-line'}`;

/**
 * A list of tabs the keyboard can use: Up/Down (or Left/Right when horizontal), Home and End
 * select the neighbouring tab and move the focus to it.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  orientation = 'vertical',
  className = '',
  tabClassName = side,
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const vertical = orientation === 'vertical';

  const go = (i: number) => {
    const next = items[(i + items.length) % items.length];
    onChange(next.id);
    refs.current[(i + items.length) % items.length]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      aria-orientation={orientation}
      className={className}
      onKeyDown={(e) => {
        const at = items.findIndex((t) => t.id === value);
        const prev = vertical ? 'ArrowUp' : 'ArrowLeft';
        const next = vertical ? 'ArrowDown' : 'ArrowRight';
        if (e.key === next) go(at + 1);
        else if (e.key === prev) go(at - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(items.length - 1);
        else return;
        e.preventDefault();
      }}
    >
      {items.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={tabClassName(t.id === value)}
        >
          {t.icon}
          <span className="flex-1 text-left truncate">{t.label}</span>
          {t.badge}
        </button>
      ))}
    </div>
  );
}
