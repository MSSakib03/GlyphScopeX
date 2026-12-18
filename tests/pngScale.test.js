import { describe, it, expect } from 'vitest';
import { pngScaleFor, PNG_MAX_SIDE, PNG_MAX_AREA } from '../src/utils/utils.js';

describe('pngScaleFor', () => {
  it('keeps the wanted scale when the image fits', () => {
    expect(pngScaleFor(500, 500, 4)).toBe(4);
  });
  it('caps the scale so no side passes the limit', () => {
    const s = pngScaleFor(10000, 100, 4);
    expect(10000 * s).toBeLessThanOrEqual(PNG_MAX_SIDE);
  });
  it('caps the scale so the area stays under the limit', () => {
    const s = pngScaleFor(4000, 4000, 4);
    expect(4000 * s * 4000 * s).toBeLessThanOrEqual(PNG_MAX_AREA);
  });
});
