/**
 * Colour themes. The palettes are the --c-* variables in index.css; this module picks one,
 * remembers it (`tv_theme`, saved with the rest of the UI state) and moves the chart canvas
 * colours along. It must not import the store: main.tsx runs it before the saved state is loaded.
 */
export type ThemeName = 'dark' | 'light' | 'navy';

export const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'navy', label: 'Navy' },
];
export const DEFAULT_THEME: ThemeName = 'dark';
export const THEME_KEY = 'tv_theme';
const CHART_SETTINGS_KEY = 'tv_chart_settings'; // the store's key for chartSettings

/** Chart setting -> the token whose colour it starts with. */
export const CANVAS_FOLLOWS = {
  canvasBgColor: 'panel',
  gridVertColor: 'grid',
  gridHorizColor: 'grid',
  crosshairColor: 'muted',
  highLowColor: 'muted',
} as const;

export type CanvasField = keyof typeof CANVAS_FOLLOWS;
export type CanvasColors = Record<CanvasField, string>;

export function isTheme(value: unknown): value is ThemeName {
  return THEMES.some((theme) => theme.id === value);
}

export function readTheme(): ThemeName {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return isTheme(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(theme: ThemeName): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // the theme still applies for this session
  }
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
}

/** "19 23 34" -> "#131722" */
export function tripleToHex(triple: string): string {
  const parts = triple.trim().split(/\s+/).map(Number);
  return '#' + parts.map((n) => n.toString(16).padStart(2, '0')).join('');
}

/** A token of the theme shown now as the hex colour a canvas needs. */
export function tokenHex(name: string): string {
  return tripleToHex(getComputedStyle(document.documentElement).getPropertyValue(`--c-${name}`));
}

/** The canvas colours of a theme, read from the CSS variables. */
export function canvasColorsOf(theme: ThemeName): CanvasColors {
  const root = document.documentElement;
  const shown = root.dataset.theme;
  root.dataset.theme = theme;
  const style = getComputedStyle(root);
  const colors = {} as CanvasColors;
  for (const field of Object.keys(CANVAS_FOLLOWS) as CanvasField[]) {
    colors[field] = tripleToHex(style.getPropertyValue(`--c-${CANVAS_FOLLOWS[field]}`));
  }
  if (shown) root.dataset.theme = shown;
  else delete root.dataset.theme;
  return colors;
}

/** Settings still at the old theme's colours go to the new theme's; colours the user picked stay. */
export function canvasPatch(
  from: CanvasColors,
  to: CanvasColors,
  settings: Partial<Record<CanvasField, string>>
): Partial<CanvasColors> {
  const patch: Partial<CanvasColors> = {};
  for (const field of Object.keys(CANVAS_FOLLOWS) as CanvasField[]) {
    const mine = (settings[field] ?? '').toLowerCase();
    if (mine === from[field].toLowerCase() && from[field] !== to[field]) patch[field] = to[field];
  }
  return patch;
}

/**
 * Called once the saved UI state is in localStorage. The first start with themes picks the
 * default theme and brings the chart colours saved by earlier versions (the Navy look) along.
 */
export function settleTheme(): ThemeName {
  const stored = localStorage.getItem(THEME_KEY);
  if (isTheme(stored)) {
    applyTheme(stored);
    return stored;
  }
  try {
    const raw = localStorage.getItem(CHART_SETTINGS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const patch = canvasPatch(canvasColorsOf('navy'), canvasColorsOf(DEFAULT_THEME), saved);
      if (Object.keys(patch).length > 0) {
        localStorage.setItem(CHART_SETTINGS_KEY, JSON.stringify({ ...saved, ...patch }));
      }
    }
  } catch {
    // unreadable settings are left alone
  }
  saveTheme(DEFAULT_THEME);
  applyTheme(DEFAULT_THEME);
  return DEFAULT_THEME;
}
