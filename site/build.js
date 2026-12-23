// What search engines and link previews see: a head of its own for every page of the app that has
// an address, the guide pages, sitemap.xml and robots.txt. vite.config.js writes them.
const fs = require('fs');
const path = require('path');
const pages = require('./pages.json');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (p) => pages.origin + p;

const headTags = (page, type = 'website') => `<title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <link rel="canonical" href="${url(page.path)}" />
    <meta property="og:type" content="${type}" />
    <meta property="og:site_name" content="${pages.name}" />
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(page.description)}" />
    <meta property="og:url" content="${url(page.path)}" />
    <meta property="og:image" content="${url('/guide-img/studio.jpg')}" />
    <meta property="og:image:width" content="1280" />
    <meta property="og:image:height" content="672" />
    <meta name="twitter:card" content="summary_large_image" />`;

/** Says what the app is, in the form search engines read (schema.org). */
const appData = () => `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: pages.name,
  url: url('/'),
  description: pages.app.home.description,
  applicationCategory: 'DesignApplication',
  operatingSystem: 'Any (web browser), Windows',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://www.gnu.org/licenses/gpl-3.0.html',
  sameAs: ['https://github.com/MSSakib03/GlyphScopeX'],
  author: { '@type': 'Person', name: 'MS Sakib', url: 'https://github.com/MSSakib03' },
}).replace(/</g, '\\u003c')}</script>`;

const links = () => [...Object.values(pages.app).map(p => [p.path, p.heading]), [pages.index.path, pages.index.short], ...pages.guides.map(g => [g.path, g.short])];

/** Shown where scripts don't run: what the page is, and links to the others. */
const plainBody = (page) => `<noscript>
      <h1>${esc(page.heading)}</h1>
      <p>${esc(page.text)}</p>
      <p>The app needs JavaScript.</p>
      <ul>${links().map(([p, label]) => `<li><a href="${p}">${esc(label)}</a></li>`).join('')}</ul>
    </noscript>`;

const between = (html, name, text) => {
  const re = new RegExp(`<!--${name}-->[\\s\\S]*?<!--/${name}-->`);
  if (!re.test(html)) throw new Error(`index.html has lost its ${name} marks`);
  return html.replace(re, () => `<!--${name}-->${text}<!--/${name}-->`);
};

/** index.html as one page of the app: 'home', 'tester', 'compare' or 'lab'. */
const appPage = (html, id) => {
  const page = pages.app[id];
  return between(between(html, 'page-head', headTags(page) + (id === 'home' ? `\n    ${appData()}` : '')), 'page-text', plainBody(page));
};

const guidePage = (page, body) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="stylesheet" href="./guide-img/style.css" />
    ${headTags(page, 'article')}
  </head>
  <body>
    <header><nav class="bar" aria-label="Main"><a class="home" href="./"><img src="./favicon.svg" alt="" />${pages.name}</a><a href="./studio">Studio</a><a href="./typetester">Type Tester</a><a href="./compare">Compare</a><a href="./guides">Guides</a></nav></header>
    <main>
${body}
    </main>
    <footer><nav class="bar" aria-label="More"><span>Free and open source</span><a href="https://github.com/MSSakib03/GlyphScopeX">Source on GitHub</a><a href="https://github.com/MSSakib03/GlyphScopeX/issues">Report a problem</a></nav></footer>
  </body>
</html>
`;

const guideList = (list) => `<ul class="list">${list.map(g => `<li><a href=".${g.path}"><b>${esc(g.short)}</b><span>${esc(g.summary)}</span></a></li>`).join('')}</ul>`;

/** Every guide page: { 'font-to-svg.html': '<!doctype html>…' }. */
const guidePages = () => {
  const out = {};
  pages.guides.forEach((g) => {
    const body = fs.readFileSync(path.join(__dirname, 'guides', `${g.file}.html`), 'utf8');
    out[`${g.file}.html`] = guidePage(g, `${body}<h2>More guides</h2>\n${guideList(pages.guides.filter(x => x !== g))}`);
  });
  out[`${pages.index.file}.html`] = guidePage(pages.index, `<h1>Guides</h1>\n<p class="lead">Short guides to working with fonts in the browser. No account, nothing to install.</p>\n${guideList(pages.guides)}`);
  return out;
};

const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...Object.values(pages.app), pages.index, ...pages.guides].map(p => `  <url><loc>${url(p.path)}</loc></url>`).join('\n')}
</urlset>
`;

const robots = () => `# Search engines and AI assistants are welcome.\nUser-agent: *\nAllow: /\n\nSitemap: ${url('/sitemap.xml')}\n`;

/** Everything besides the app's own index.html, by file name. */
const extraFiles = (indexHtml) => ({
  ...Object.fromEntries(Object.keys(pages.app).filter(id => id !== 'home').map(id => [`${pages.app[id].path.slice(1)}.html`, appPage(indexHtml, id)])),
  ...guidePages(),
  'sitemap.xml': sitemap(),
  'robots.txt': robots(),
});

module.exports = { pages, appPage, guidePages, sitemap, robots, extraFiles };
