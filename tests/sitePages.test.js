import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const site = createRequire(import.meta.url)('../site/build.js');
const { PAGES } = await import('../src/utils/route');
const index = fs.readFileSync('index.html', 'utf8');
const files = site.extraFiles(index);
const { rewrites, redirects } = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const listed = [...Object.values(site.pages.app), site.pages.index, ...site.pages.guides];

describe('pages for search engines', () => {
  it('gives every listed page its own title, description and canonical address', () => {
    expect(new Set(listed.map(p => p.title)).size).toBe(listed.length);
    expect(new Set(listed.map(p => p.description)).size).toBe(listed.length);
    listed.forEach((p) => {
      const html = p.path === '/' ? site.appPage(index, 'home') : files[`${p.path.slice(1)}.html`];
      expect(html).toContain(`<link rel="canonical" href="${site.pages.origin}${p.path}" />`);
      expect(html.match(/<title>/g)).toHaveLength(1);
      expect(html).toMatch(/<h1>/);
      expect(files['sitemap.xml']).toContain(`<loc>${site.pages.origin}${p.path}</loc>`);
    });
  });

  it('serves each address from a file the build writes', () => {
    listed.filter(p => p.path !== '/').forEach(p => expect(rewrites.map(r => r.source)).toContain(p.path));
    rewrites.forEach(({ destination }) => expect([...Object.keys(files), 'index.html']).toContain(destination.slice(1)));
  });

  it('sends doubled and old addresses to the one that counts', () => {
    const doubled = redirects.find(r => r.source.endsWith('.html') && r.source.includes(':page')).source;
    site.served().forEach(p => expect(doubled).toMatch(new RegExp(`[(|]${p.slice(1)}[)|]`)));
    expect(redirects.find(r => r.source === '/lab').destination).toBe('/studio');
  });

  it('links the two languages of a guide both ways and marks their language', () => {
    site.pages.guides.filter(g => g.alternate).forEach((g) => {
      const other = site.pages.guides.find(x => x.path === g.alternate);
      expect(other.alternate).toBe(g.path);
      [g, other].forEach(p => expect(files[`${g.file}.html`]).toContain(`hreflang="${p.lang || 'en'}" href="${site.pages.origin}${p.path}"`));
      expect(files[`${g.file}.html`]).toContain(`<html lang="${g.lang || 'en'}">`);
    });
  });

  it('keeps titles and descriptions within what a results page shows', () => {
    listed.forEach((p) => { expect(p.title.length, p.title).toBeLessThanOrEqual(62); expect(p.description.length, p.path).toBeLessThanOrEqual(160); });
  });

  it('writes structured data that parses', () => {
    Object.values(files).join('').match(/<script type="application\/ld\+json">.*?<\/script>/gs).forEach(t => expect(JSON.parse(t.replace(/<\/?script[^>]*>/g, ''))['@graph'].length).toBe(2));
  });

  it('keeps the page for a wrong address out of the results', () => {
    expect(files['404.html']).toContain('content="noindex"');
    expect(files['404.html']).not.toContain('canonical');
  });

  it('uses the addresses the app itself uses', () => {
    ['tester', 'compare', 'lab'].forEach(id => expect(site.pages.app[id].path).toBe(PAGES[id].path));
  });

  it('has no dead links or pictures in the guides', () => {
    const known = new Set(['/', ...rewrites.map(r => r.source)]);
    Object.entries(files).filter(([n]) => n.endsWith('.html')).forEach(([, html]) => {
      [...html.matchAll(/<a [^>]*href="\.(\/[^"]*)"/g)].forEach(m => expect(known).toContain(m[1]));
      [...html.matchAll(/<img src="\.(\/[^"]+)"/g)].forEach(m => expect(fs.existsSync(`public${m[1]}`), m[1]).toBe(true));
    });
  });
});
