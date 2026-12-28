import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Sun, Waves } from './icons';
import { useChartStore } from '../store/useChartStore';
import {
  applyTheme,
  canvasColorsOf,
  canvasPatch,
  isTheme,
  readTheme,
  saveTheme,
  THEMES,
  type ThemeName,
} from '../services/theme';
import { HEADER_BUTTON, HEADER_ICON } from './ui/headerButton';

const ICONS = { dark: Moon, light: Sun, navy: Waves } as const;

/** The colours of the app change at once; chart colours the user did not pick follow. */
export function switchTheme(next: ThemeName): void {
  const current = readTheme();
  if (next === current) return;
  const { chartSettings, updateChartSettings } = useChartStore.getState();
  const patch = canvasPatch(canvasColorsOf(current), canvasColorsOf(next), chartSettings);
  saveTheme(next);
  applyTheme(next);
  updateChartSettings(patch); // even with nothing to change: the charts restyle their axes from the tokens
}

/**
 * One header button that shows the current theme and opens the list of themes. Three buttons of the
 * header's icon size no longer fit beside a four-chart layout at 1600px.
 */
export const ThemeSwitcher: React.FC = () => {
  const [theme, setTheme] = useState<ThemeName>(readTheme);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The quick search changes the theme too
  useEffect(() => {
    const root = document.documentElement;
    const watch = new MutationObserver(() => {
      const next = root.dataset.theme;
      if (isTheme(next)) setTheme(next);
    });
    watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const Current = ICONS[theme];
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-label="Theme"
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Theme: ${THEMES.find((t) => t.id === theme)?.label}`}
        onClick={() => setOpen((v) => !v)}
        className={`${HEADER_BUTTON} ${open ? 'text-accent bg-accent/15' : 'text-fg hover:bg-line hover:text-strong'}`}
      >
        <Current size={HEADER_ICON} />
      </button>
      {/* fixed, like the other menus of the header: its container clips what hangs below it */}
      {open && (
        <div
          role="menu"
          aria-label="Theme"
          className="fixed mt-1 w-[132px] bg-surface border border-line-strong rounded-md shadow-2xl py-1 z-50 text-fg select-none"
        >
          {THEMES.map(({ id, label }) => {
            const Icon = ICONS[id];
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={theme === id}
                onClick={() => {
                  switchTheme(id);
                  setTheme(id);
                  setOpen(false);
                  button.current?.focus();
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[12px] hover:bg-line focus:bg-line outline-none cursor-pointer"
              >
                <Icon size={20} />
                <span className="flex-1">{label}</span>
                {theme === id && <Check className="w-3.5 h-3.5 text-accent" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
