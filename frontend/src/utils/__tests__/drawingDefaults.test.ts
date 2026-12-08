import { beforeEach, describe, expect, it } from 'vitest';

import {
  buildSavedToolDefault,
  getToolDefaultConfig,
  persistLastUsedToolConfig,
  resetToolDefaultConfig,
  saveToolDefaultConfig,
} from '../drawingDefaults';

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
});

(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? (mem.get(k) as string) : null),
  setItem: (k: string, v: string) => {
    mem.set(k, v);
  },
  removeItem: (k: string) => {
    mem.delete(k);
  },
};

describe('drawingDefaults', () => {
  it('round-trips saved config', () => {
    saveToolDefaultConfig('segment', { line: { color: '#ff0000', size: 2 } }, { opacity: 0.5 });
    const got = getToolDefaultConfig('segment');
    expect(got?.styles?.line?.color).toBe('#ff0000');
    expect(got?.styles?.line?.size).toBe(2);
    expect(got?.extendData?.opacity).toBe(0.5);
  });

  it('strips instance-only extendData keys', () => {
    saveToolDefaultConfig(
      'rectBox',
      undefined,
      { groupId: 'g1', groupName: 'G', customTitle: 'x', label: 'L', opacity: 1 }
    );
    expect(getToolDefaultConfig('rectBox')?.extendData).toEqual({ opacity: 1 });
  });

  it('reset removes saved default', () => {
    saveToolDefaultConfig('rayLine', { line: { color: '#00ff00' } }, undefined);
    resetToolDefaultConfig('rayLine');
    expect(getToolDefaultConfig('rayLine')).toBeNull();
  });

  it('buildSavedToolDefault applies saved styles, skips iconStamp', () => {
    saveToolDefaultConfig('segment', { line: { color: '#123456' } }, { opacity: 0.4 });
    expect(buildSavedToolDefault('segment')).toEqual({
      styles: { line: { color: '#123456' } },
      extendData: { opacity: 0.4 },
    });
    expect(buildSavedToolDefault('rayLine')).toEqual({});
    expect(buildSavedToolDefault('iconStamp')).toEqual({});
  });

  it('persistLastUsedToolConfig saves but skips iconStamp', () => {
    persistLastUsedToolConfig('segment', { line: { color: '#abcdef' } }, { opacity: 0.8 });
    expect(getToolDefaultConfig('segment')?.styles?.line?.color).toBe('#abcdef');
    persistLastUsedToolConfig('iconStamp', { line: { color: '#000000' } }, undefined);
    expect(getToolDefaultConfig('iconStamp')).toBeNull();
  });
});
