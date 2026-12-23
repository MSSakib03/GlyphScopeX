// What search engines and link previews see: a head of its own for every page of the app that has
// an address, the guide pages, sitemap.xml and robots.txt. vite.config.js writes them.
const fs = require('fs');
const path = require('path');
const pages = require('./pages.json');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (p) => pages.origin + p;

/** The same page in the other language, both ways, as search engines want it. */
const languages = (page) => {
  const other = page.alternate && pages.guides.find(g => g.path === page.alternate);
  if (!other) return '';
  return [page, other].map(p => `\n    <link rel="alternate" hreflang="${p.lang || 'en'}" href="${url(p.path)}" />`).join('');
};

/** The codes with which search engines know the owner (pages.json, "verify"): the content of the tag each one gives. */
const owner = () => Object.entries(pages.verify).filter(([, code]) => code).map(([name, code]) => `\n    <meta name="${name}" content="${esc(code)}" />`).join('');

const headTags = (page, type = 'website') => `<title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <link rel="canonical" href="${url(page.path)}" />${languages(page)}${page.path === '/' ? owner() : ''}
    <meta name="robots" content="max-image-preview:large" />
    <meta property="og:type" content="${type}" />
    <meta property="og:locale" content="${page.lang === 'bn' ? 'bn_BD' : 'en_US'}" />
    <meta property="og:site_name" content="${pages.name}" />
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(page.description)}" />
    <meta property="og:url" content="${url(page.path)}" />
    <meta property="og:image" content="${url('/guide-img/studio.jpg')}" />
    <meta property="og:image:width" content="1280" />
    <meta property="og:image:height" content="672" />
    <meta property="og:image:alt" content="A Bangla letter open for drawing in the GlyphScopeX Studio" />
    <meta name="twitter:card" content="summary_large_image" />`;

const author = { '@type': 'Person', name: 'MS Sakib', url: 'https://github.com/MSSakib03' };
const ld = (...things) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': things }).replace(/</g, '\\u003c')}</script>`;

/** Says what the app is, in the form search engines read (schema.org). */
const appData = () => ld({ '@type': 'WebSite', name: pages.name, url: url('/') }, {
  '@type': 'WebApplication',
  name: pages.name,
  url: url('/'),
  description: pages.app.home.description,
  applicationCategory: 'DesignApplication',
  operatingSystem: 'Any (web browser), Windows',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://www.gnu.org/licenses/gpl-3.0.html',
  sameAs: ['https://github.com/MSSakib03/GlyphScopeX'],
  featureList: ['View every glyph of a font', 'Export glyphs as SVG or PNG', 'Font editor: change outlines, spacing, kerning and OpenType features of a font', 'Font maker: draw a new font', 'Bangla and other Indic conjuncts', 'Merge two fonts', 'Subset fonts and convert to WOFF2', 'Compare and test fonts', 'Variable fonts'],
  screenshot: url('/guide-img/studio.jpg'),
  downloadUrl: 'https://github.com/MSSakib03/GlyphScopeX/releases/latest',
  author,
});

const guideData = (page) => ld({
  '@type': 'TechArticle', headline: page.title, description: page.description, url: url(page.path), inLanguage: page.lang || 'en',
  image: url('/guide-img/studio.jpg'), datePublished: page.updated, dateModified: page.updated, author,
}, {
  '@type': 'BreadcrumbList',
  itemListElement: [[pages.name, '/'], [pages.index.short, pages.index.path], [page.short, page.path]].map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url(p) })),
});

const indexData = () => ld({ '@type': 'CollectionPage', name: pages.index.title, description: pages.index.description, url: url(pages.index.path), author }, {
  '@type': 'ItemList', itemListElement: pages.guides.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.short, url: url(g.path) })),
});

const links = () => [...Object.values(pages.app).map(p => [p.path, p.heading]), [pages.index.path, pages.index.short], ...pages.guides.map(g => [g.path, g.short])];

/**
 * What the page is, with links to the others. It stands in the app's place until the app has
 * loaded, so a first visit has something to read at once, and it is what a crawler without
 * scripts gets. public/theme-init.js hides it for people who have used the app before.
 */
const plainBody = (page) => `<div class="boot">
      <h1>${esc(page.heading)}</h1>
      <p>${esc(page.text)}</p>
      <noscript><p>The app needs JavaScript.</p></noscript>
      <ul>${links().map(([p, label]) => `<li><a href="${p}">${esc(label)}</a></li>`).join('')}</ul>
    </div>`;

const between = (html, name, text) => {
  const re = new RegExp(`<!--${name}-->[\\s\\S]*?<!--/${name}-->`);
  if (!re.test(html)) throw new Error(`index.html has lost its ${name} marks`);
  return html.replace(re, () => `<!--${name}-->${text}<!--/${name}-->`);
};

/** index.html as one page of the app: 'home', 'tester', 'compare' or 'lab'. */
const appPage = (html, id) => {
  const page = pages.app[id];
  return between(between(html, 'page-head', headTags(page) + `\n    ${appData()}`), 'page-text', plainBody(page));
};

const guidePage = (page, body) => `<!doctype html>
<html lang="${page.lang || 'en'}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="stylesheet" href="./guide-img/style.css" />
    ${headTags(page, page.updated ? 'article' : 'website')}${page.updated ? `\n    ${guideData(page)}` : page === pages.index ? `\n    ${indexData()}` : ''}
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

const guideList = (list) => `<ul class="list">${list.map(g => `<li><a href=".${g.path}"${g.lang ? ` lang="${g.lang}" hreflang="${g.lang}"` : ''}><b>${esc(g.short)}</b><span>${esc(g.summary)}</span></a></li>`).join('')}</ul>`;

const trail = (g) => {
  const other = g.alternate && pages.guides.find(x => x.path === g.alternate);
  return `<p class="trail"><a href="./guides">${pages.index.short}</a>${other ? ` · <a href=".${other.path}" lang="${other.lang || 'en'}" hreflang="${other.lang || 'en'}">${other.lang === 'bn' ? 'বাংলায় পড়ুন' : 'Read in English'}</a>` : ''}</p>\n`;
};

/** Every guide page: { 'font-to-svg.html': '<!doctype html>…' }. */
const guidePages = () => {
  const out = {};
  pages.guides.forEach((g) => {
    const body = fs.readFileSync(path.join(__dirname, 'guides', `${g.file}.html`), 'utf8');
    out[`${g.file}.html`] = guidePage(g, `${trail(g)}${body}<p class="date">${g.lang === 'bn' ? 'হালনাগাদ' : 'Updated'} <time datetime="${g.updated}">${new Date(`${g.updated}T00:00:00Z`).toLocaleDateString(g.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time></p>\n<h2>${g.lang === 'bn' ? 'আরও গাইড' : 'More guides'}</h2>\n${guideList(pages.guides.filter(x => x !== g))}`);
  });
  out[`${pages.index.file}.html`] = guidePage(pages.index, `<h1>Guides</h1>\n<p class="lead">Short guides to working with fonts in the browser. No account, nothing to install.</p>\n${guideList(pages.guides)}`);
  return out;
};

const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...Object.values(pages.app), { ...pages.index, updated: pages.guides.map(g => g.updated).sort().at(-1) }, ...pages.guides].map(p => `  <url><loc>${url(p.path)}</loc><lastmod>${p.updated}</lastmod></url>`).join('\n')}
</urlset>
`;

const robots = () => `# Search engines and AI assistants are welcome.\nUser-agent: *\nAllow: /\n\nSitemap: ${url('/sitemap.xml')}\n`;

/** What the app is and where to read more, as plain text for AI assistants (llmstxt.org). */
const llms = () => `# ${pages.name}

> A free, open source font editor, font maker and glyph viewer that runs in the browser (and as a Windows app). It opens TTF, OTF, WOFF and WOFF2 fonts, edits outlines, spacing, kerning and OpenType features, draws new fonts from nothing, and builds Bangla and other Indic conjuncts. Fonts stay on the person's device.

## The app
${Object.values(pages.app).map(p => `- [${p.heading}](${url(p.path)}): ${p.description}`).join('\n')}

## Guides
${pages.guides.map(g => `- [${g.short}](${url(g.path)}): ${g.description}`).join('\n')}

## Source
- [GitHub](https://github.com/MSSakib03/GlyphScopeX): code (GPL-3.0), Windows downloads and full feature list
`;

/** Everything besides the app's own index.html, by file name. */
const extraFiles = (indexHtml) => ({
  ...Object.fromEntries(Object.keys(pages.app).filter(id => id !== 'home').map(id => [`${pages.app[id].path.slice(1)}.html`, appPage(indexHtml, id)])),
  ...guidePages(),
  '404.html': guidePage({ path: '/404', title: `Page not found | ${pages.name}`, description: 'There is nothing at this address.' }, `<h1>There is nothing here</h1>\n<p class="lead">The address may have changed. Go to <a href="/">the app</a> or the <a href="/studio">Studio</a>, or read a guide:</p>\n${guideList(pages.guides)}`)
    .replace(/\n\s*<meta name="robots"[^>]*>/, '').replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex" />').replace(/(href|src)="\.\//g, '$1="/'),
  [`${pages.indexNowKey}.txt`]: pages.indexNowKey,
  'sitemap.xml': sitemap(),
  'robots.txt': robots(),
  'llms.txt': llms(),
});

// The addresses a build serves. Old and doubled ones lead to the one address search engines know.
const served = () => [...Object.values(pages.app).slice(1), pages.index, ...pages.guides].map(p => p.path);

module.exports = { pages, appPage, guidePages, sitemap, robots, extraFiles, served };
