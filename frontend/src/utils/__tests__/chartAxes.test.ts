import { describe, expect, it } from 'vitest';
import { axisAt } from '../chartAxes';

const size = { width: 800, height: 500 };
const axis = { yAxisWidth: 70, xAxisHeight: 28 };

describe('axisAt', () => {
  it('finds the price axis down the right side', () => {
    expect(axisAt(790, 200, size, axis)).toBe('price');
    expect(axisAt(730, 10, size, axis)).toBe('price');
  });
  it('finds the time axis along the bottom', () => {
    expect(axisAt(300, 490, size, axis)).toBe('time');
    expect(axisAt(0, 472, size, axis)).toBe('time');
  });
  it('is neither on the chart itself or in the corner where the axes meet', () => {
    expect(axisAt(300, 200, size, axis)).toBeNull();
    expect(axisAt(780, 490, size, axis)).toBeNull();
  });
  it('is null outside the chart', () => {
    expect(axisAt(-1, 200, size, axis)).toBeNull();
    expect(axisAt(900, 200, size, axis)).toBeNull();
  });
});
