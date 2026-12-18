import React, { useState } from 'react';
import { Moon, Sun, Waves } from 'lucide-react';
import { useChartStore } from '../store/useChartStore';
import {
  applyTheme,
  canvasColorsOf,
  canvasPatch,
  readTheme,
  saveTheme,
  THEMES,
  type ThemeName,
} from '../services/theme';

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

export const ThemeSwitcher: React.FC = () => {
  const [theme, setTheme] = useState<ThemeName>(readTheme);
  return (
    <div role="group" aria-label="Theme" className="flex items-center rounded bg-surface p-0.5">
      {THEMES.map(({ id, label }) => {
        const Icon = ICONS[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={theme === id}
            title={`${label} theme`}
            onClick={() => {
              switchTheme(id);
              setTheme(id);
            }}
            className={`p-1 rounded cursor-pointer transition-colors ${
              theme === id ? 'bg-accent text-white' : 'text-muted hover:text-fg'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}
    </div>
  );
};
