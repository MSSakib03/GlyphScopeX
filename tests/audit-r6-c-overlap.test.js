// Sixth round of the deep audit (a random walk in a variable font that was opened): "Remove overlap" could be pressed there, and failed as an
// error of the app. It is greyed now, with the reason.
import { it, expect } from 'vitest';
import * as commands from '../src/studio/commands.js';
import { removeOverlapsIn } from '../src/fontlab/engine/pathops.js';

it('where overlaps cannot be removed the command says so beforehand', () => {
  const glyphs = [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }]; const opened = { upm: 1000, glyphs, gvarInfo: { axisCount: 1 } };
  expect(() => removeOverlapsIn(opened, [0])).toThrow(/variable font/);
  const cmd = { id: 'remove-overlap', when: () => commands.mayJoin(opened) }; expect(commands.canRun(cmd)).toMatch(/variable font/);
  expect(commands.mayJoin({ upm: 1000, glyphs })).toBe(true);
});
