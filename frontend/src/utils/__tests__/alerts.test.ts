import { describe, expect, it } from 'vitest';
import { alertHit } from '../alerts';

describe('alertHit', () => {
  it('fires when the price crosses up and the alert watches upward moves', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING_UP' }, 9.9, 10)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING_UP' }, 10.5, 11)).toBe(false);
  });

  it('fires when the price crosses down and the alert watches downward moves', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING_DOWN' }, 10.1, 10)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING_DOWN' }, 9, 9.5)).toBe(false);
  });

  it('fires either way for a plain crossing, and not without a cross', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 9, 11)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 11, 9)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 8, 9)).toBe(false);
  });
});
