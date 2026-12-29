import { describe, expect, it } from 'vitest';
import { HEADER_BOX, HEADER_BUTTON, HEADER_ICON } from '../header';

describe('header icons', () => {
  it('are drawn on their native 28px grid, so the 1px lines stay sharp', () => {
    expect(HEADER_ICON).toBe(28);
  });

  it('have a 34px click area, which fits the 38px header', () => {
    expect(HEADER_BUTTON).toContain('w-[34px]');
    expect(HEADER_BUTTON).toContain('h-[34px]');
  });
});

describe('the box around the header', () => {
  // The layout picker and the snapshot menu open below the toolbar, inside this box
  it('does not clip, so the menus that hang below the toolbar stay visible', () => {
    expect(HEADER_BOX).not.toMatch(/\boverflow-(hidden|clip|auto|scroll)\b/);
  });
});
