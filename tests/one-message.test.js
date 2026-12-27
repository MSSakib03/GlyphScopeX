import { describe, expect, it } from 'vitest';
import { oneOf } from '../src/studio/messagePlace';
const m = (id, type, createdAt, visible = true) => ({ id, type, createdAt, visible });
describe('one message at a time', () => {
  it('the newest stands, a fault before it, and one that is going does not count', () => {
    expect(oneOf([])).toBe(null); expect(oneOf([m('a', 'success', 1), m('b', 'blank', 2)]).id).toBe('b'); expect(oneOf([m('a', 'error', 1), m('b', 'blank', 2)]).id).toBe('a');
    expect(oneOf([m('a', 'error', 1), m('c', 'error', 3), m('b', 'blank', 4)]).id).toBe('c'); expect(oneOf([m('a', 'error', 1, false), m('b', 'blank', 2)]).id).toBe('b'); expect(oneOf([m('a', 'error', 1, false)])).toBe(null);
  });
});
