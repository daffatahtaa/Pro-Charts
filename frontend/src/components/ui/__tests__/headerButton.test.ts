import { describe, expect, it } from 'vitest';
import { HEADER_BUTTON, HEADER_ICON } from '../headerButton';

describe('header icons', () => {
  it('are drawn on their native 28px grid, so the 1px lines stay sharp', () => {
    expect(HEADER_ICON).toBe(28);
  });

  it('have a 34px click area, which fits the 38px header', () => {
    expect(HEADER_BUTTON).toContain('w-[34px]');
    expect(HEADER_BUTTON).toContain('h-[34px]');
  });
});
