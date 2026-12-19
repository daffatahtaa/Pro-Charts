import { describe, expect, it } from 'vitest';
import { TOOL_GROUPS } from '../../../utils/drawingTools';
import type { Spec } from '../draw';
import { GLYPHS } from '../glyphs';
import { TOOL_ICONS } from '../tools';

const all: Array<[string, Spec]> = [...Object.entries(TOOL_ICONS), ...Object.entries(GLYPHS)];

describe('icon set', () => {
  it('has a drawing for every tool of the toolbar', () => {
    const ids = TOOL_GROUPS.flatMap((g) => g.sections.flatMap((s) => s.tools.map((t) => t.id)));
    expect(ids.length).toBeGreaterThan(80);
    expect(ids.filter((id) => !(id in TOOL_ICONS))).toEqual([]);
  });

  it('writes well-formed path data', () => {
    for (const [name, spec] of all) {
      const layers = [spec.s, spec.d, spec.f, spec.k].filter(Boolean) as string[];
      expect(layers.length, name).toBeGreaterThan(0);
      for (const d of layers) {
        expect(d, name).toMatch(/^M/);
        expect(d, name).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it('does not draw two tools the same', () => {
    const seen = new Map<string, string>();
    for (const [name, spec] of Object.entries(TOOL_ICONS)) {
      const key = JSON.stringify(spec);
      expect(seen.get(key), `${name} repeats ${seen.get(key)}`).toBeUndefined();
      seen.set(key, name);
    }
  });
});
