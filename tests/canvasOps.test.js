import { describe, it, expect } from 'vitest';
import { polygonContour, roundedRectContour, alignShapes, distributeShapes, selectionBox, scaleByHandle, rotateByDrag, placeImage, resizeImage, keysOfContours } from '../src/fontlab/engine/canvasOps';
import { signedArea, boundsOfContours } from '../src/fontlab/engine/outline';
import { allKeys } from '../src/fontlab/editorOps';

const sq = (x, y, w) => [{ x, y, on: true }, { x, y: y + w, on: true }, { x: x + w, y: y + w, on: true }, { x: x + w, y, on: true }];

describe('drawing window geometry', () => {
  it('draws polygons and stars clockwise', () => {
    const hex = polygonContour(0, 0, 100, { sides: 6 });
    expect(hex).toHaveLength(6);
    expect(hex[0]).toMatchObject({ x: 0, y: 100 });
    expect(signedArea(hex)).toBeLessThan(0);
    const star = polygonContour(0, 0, 100, { sides: 5, inner: 0.5 });
    expect(star).toHaveLength(10);
    expect(Math.hypot(star[1].x, star[1].y)).toBeCloseTo(50, -1);
  });
  it('rounds rectangle corners', () => {
    const plain = roundedRectContour({ x: 0, y: 0 }, { x: 100, y: 50 });
    expect(plain).toHaveLength(4);
    const round = roundedRectContour({ x: 0, y: 0 }, { x: 100, y: 50 }, 10);
    expect(round).toHaveLength(16);
    expect(boundsOfContours([round])).toEqual({ xMin: 0, yMin: 0, xMax: 100, yMax: 50 });
  });
  it('aligns and spreads whole shapes', () => {
    const cs = [sq(0, 0, 10), sq(50, 20, 10), sq(200, 5, 10)];
    const keys = allKeys(cs);
    const top = alignShapes(cs, keys, 'top');
    expect(top.map(c => boundsOfContours([c]).yMax)).toEqual([30, 30, 30]);
    const left = alignShapes(cs, keysOfContours(cs, [0, 1]), 'left');
    expect(boundsOfContours([left[1]]).xMin).toBe(0);
    expect(left[2]).toBe(cs[2]);
    const spread = distributeShapes(cs, keys, 'x');
    expect(boundsOfContours([spread[1]]).xMin).toBe(100);
  });
  it('scales and turns the selection with its box', () => {
    const cs = [sq(0, 0, 100)];
    const keys = allKeys(cs);
    const box = selectionBox(cs, keys);
    const { contours, sx } = scaleByHandle(cs, keys, box, 'e', 200, 50);
    expect(sx).toBe(2);
    expect(boundsOfContours(contours)).toEqual({ xMin: 0, yMin: 0, xMax: 200, yMax: 100 });
    const both = scaleByHandle(cs, keys, box, 'ne', 150, 120, { keepRatio: true });
    expect(both.sx).toBe(both.sy);
    const turned = rotateByDrag(cs, keys, 50, 50, { x: 100, y: 50 }, { x: 50, y: 100 }, { step: 15 });
    expect(turned.deg).toBe(90);
    expect(boundsOfContours(turned.contours)).toEqual({ xMin: 0, yMin: 0, xMax: 100, yMax: 100 });
  });
  it('places a picture across the font and resizes it in proportion', () => {
    const img = placeImage(400, 200, { ascender: 800, descender: -200 });
    expect(img).toEqual({ x: 0, y: 800, w: 2000, h: 1000 });
    const smaller = resizeImage(img, 'se', 1000, 0);
    expect(smaller).toMatchObject({ x: 0, y: 800, w: 1000, h: 500 });
  });
});
