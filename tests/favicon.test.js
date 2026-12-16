import { describe, it, expect, afterEach } from 'vitest';
import { setThemeFavicon } from '../src/utils/favicon';

// A tiny stand-in for the page's <link rel="icon"> (the tests run without a DOM)
const makeDocument = (href) => {
  const doc = { link: null };
  const makeLink = (h) => {
    const attrs = { href: h };
    const link = {
      getAttribute: (k) => attrs[k],
      setAttribute: (k, v) => { attrs[k] = v; },
      cloneNode: () => makeLink(attrs.href),
      replaceWith: (other) => { doc.link = other; },
    };
    return link;
  };
  doc.link = makeLink(href);
  doc.querySelector = () => doc.link;
  return doc;
};

describe('setThemeFavicon', () => {
  afterEach(() => { delete globalThis.document; });

  it('switches the tab icon with the app theme', () => {
    const doc = makeDocument('./favicon.svg');
    globalThis.document = doc;
    setThemeFavicon(true);
    expect(doc.link.getAttribute('href')).toBe('./favicon-dark.svg');
    const same = doc.link;
    setThemeFavicon(true);
    expect(doc.link).toBe(same);
    setThemeFavicon(false);
    expect(doc.link.getAttribute('href')).toBe('./favicon.svg');
  });

  it('does nothing without a document or icon link', () => {
    expect(() => setThemeFavicon(true)).not.toThrow();
    globalThis.document = { querySelector: () => null };
    expect(() => setThemeFavicon(true)).not.toThrow();
  });
});
