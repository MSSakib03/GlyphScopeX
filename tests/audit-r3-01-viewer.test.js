// The glyph viewer: found in the deep audit, round 3.
import { describe, expect, it } from 'vitest';
import { originalFileName } from '../src/utils/viewer.js';
import { fontEditsKey } from '../src/utils/fontEdits.js';

describe('comparing a Studio project with the font it began with', () => {
  const free = (...open) => (name) => open.includes(name);
  it('opens it under its own name where that is free', () => {
    expect(originalFileName('Hind.ttf', free())).toBe('Hind.ttf');
  });
  it('gives it a name, and so a place in the store, beside a newer version of the same name and size', () => {
    const name = originalFileName('Hind.v1.ttf', free('Hind.v1.ttf'));
    expect(name).toBe('Hind.v1 (original).ttf');
    const key = (fileName) => fontEditsKey({ fileName, fileSize: 10, sourceFormat: 'TTF' });
    expect(key(name)).not.toBe(key('Hind.v1.ttf'));
    expect(originalFileName('Hind.ttf', free('Hind.ttf', 'Hind (original).ttf'))).toBe('Hind (original 2).ttf');
    expect(originalFileName('Hind', free('Hind'))).toBe('Hind (original)');
  });
});
