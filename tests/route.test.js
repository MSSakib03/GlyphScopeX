import { describe, it, expect } from 'vitest';
import { isTesterLocation, addressFor } from '../src/utils/route';

const web = (pathname, hash = '', search = '') => ({ protocol: 'https:', pathname, hash, search });
const file = (hash = '', search = '') => ({ protocol: 'file:', pathname: '/C:/app/dist/index.html', hash, search });

describe('Type Tester address', () => {
  it('knows the tester address on the web and in the desktop build', () => {
    expect(isTesterLocation(web('/typetester'))).toBe(true);
    expect(isTesterLocation(web('/typetester/'))).toBe(true);
    expect(isTesterLocation(web('/'))).toBe(false);
    expect(isTesterLocation(web('/typetesterx'))).toBe(false);
    expect(isTesterLocation(file('#typetester'))).toBe(true);
    expect(isTesterLocation(file())).toBe(false);
    expect(isTesterLocation(null)).toBe(false);
  });

  it('builds the address to switch to, keeping the query', () => {
    expect(addressFor(web('/', '', '?a=1'), true)).toBe('/typetester?a=1');
    expect(addressFor(web('/typetester'), false)).toBe('/');
    expect(addressFor(file('', '?x'), true)).toBe('/C:/app/dist/index.html?x#typetester');
    expect(addressFor(file('#typetester'), false)).toBe('/C:/app/dist/index.html');
  });
});
