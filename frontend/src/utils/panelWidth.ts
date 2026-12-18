export const PANEL_MIN = 240;
export const PANEL_MAX = 560;
export const PANEL_DEFAULT = 302;

/** Width of the right panel, kept between the limits and below half of a narrow window. */
export function clampPanelWidth(width: number, viewport: number): number {
  if (!Number.isFinite(width)) return PANEL_DEFAULT;
  const max = Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.floor(viewport / 2)));
  return Math.round(Math.min(max, Math.max(PANEL_MIN, width)));
}
