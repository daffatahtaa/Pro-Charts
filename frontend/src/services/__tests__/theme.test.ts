import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
const tailwind = readFileSync(new URL('../../../tailwind.config.js', import.meta.url), 'utf8');
import { DEFAULT_CHART_SETTINGS } from '../../types/chart';
import { CANVAS_FOLLOWS, canvasPatch, tripleToHex, THEMES, type CanvasColors } from '../theme';

type Palette = Record<string, string>;

function palette(theme: string): Palette {
  const selector = theme === 'dark' ? ":root,\\s*:root\\[data-theme='dark'\\]" : `:root\\[data-theme='${theme}'\\]`;
  const body = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/--c-([a-z-]+):\s*(\d+ \d+ \d+);/g)].map((m) => [m[1], m[2]]));
}

function luminance(triple: string): number {
  const [r, g, b] = triple.split(' ').map((n) => {
    const c = Number(n) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const tokenNames = [...(tailwind.match(/const names = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);

describe('theme tokens', () => {
  it('lists the tokens the Tailwind config exposes', () => {
    expect(tokenNames.length).toBeGreaterThan(10);
  });

  it.each(THEMES.map((t) => t.id))('%s defines every token', (theme) => {
    expect(Object.keys(palette(theme)).sort()).toEqual([...tokenNames].sort());
  });

  it.each(THEMES.map((t) => t.id))('%s keeps text readable on the panel', (theme) => {
    const p = palette(theme);
    expect(contrast(p.fg, p.panel)).toBeGreaterThanOrEqual(7);
    expect(contrast(p.soft, p.panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.muted, p.panel)).toBeGreaterThanOrEqual(4);
  });

  it('starts the chart canvas with the default theme colours', () => {
    const dark = palette('dark');
    for (const [field, token] of Object.entries(CANVAS_FOLLOWS)) {
      expect((DEFAULT_CHART_SETTINGS as unknown as Record<string, string>)[field]).toBe(tripleToHex(dark[token]));
    }
  });
});

describe('canvasPatch', () => {
  const navy: CanvasColors = { canvasBgColor: '#131722', gridVertColor: '#1f2430', gridHorizColor: '#1f2430', crosshairColor: '#787b86', highLowColor: '#787b86' };
  const light: CanvasColors = { canvasBgColor: '#ffffff', gridVertColor: '#f0f3fa', gridHorizColor: '#f0f3fa', crosshairColor: '#6a6d78', highLowColor: '#6a6d78' };

  it('moves colours that still follow the old theme', () => {
    expect(canvasPatch(navy, light, { ...navy })).toEqual(light);
  });

  it('keeps colours the user picked', () => {
    const patch = canvasPatch(navy, light, { ...navy, canvasBgColor: '#102030' });
    expect(patch.canvasBgColor).toBeUndefined();
    expect(patch.gridHorizColor).toBe('#f0f3fa');
  });

  it('turns hex to lower case before comparing', () => {
    expect(canvasPatch(navy, light, { ...navy, canvasBgColor: '#131722'.toUpperCase() }).canvasBgColor).toBe('#ffffff');
  });
});
