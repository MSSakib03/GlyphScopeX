// The grid holds only while it is shown.
import { describe, it, expect } from 'vitest';
import * as viewAids from '../src/fontlab/engine/viewAids.js';

describe('The grid', () => {
  it('a grid that is not shown holds nothing', () => { expect(viewAids.gridHolds({ gridSnap: true }, { grid: true })).toBe(true); expect(viewAids.gridHolds({ gridSnap: true }, { grid: false })).toBe(false); expect(viewAids.gridHolds({ gridSnap: false }, { grid: true })).toBe(false); });
});
