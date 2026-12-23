// Tells the search engines that take part in IndexNow (Bing, Yandex, Seznam, Naver and others)
// that the pages of the site have a new version. Run by .github/workflows/indexnow.yml once a
// new version is live: node tools/indexnow.mjs
import { createRequire } from 'node:module';

const { pages, served } = createRequire(import.meta.url)('../site/build.js');
const host = new URL(pages.origin).host;
const keyLocation = `${pages.origin}/${pages.indexNowKey}.txt`;

// They fetch this file to see that the message comes from the site itself
const key = await fetch(keyLocation).then(r => (r.ok ? r.text() : ''));
if (key.trim() !== pages.indexNowKey) { console.error(`${keyLocation} does not hold the key`); process.exit(1); }

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key: pages.indexNowKey, keyLocation, urlList: ['/', ...served()].map(p => pages.origin + p) }),
});
console.log(res.status, res.statusText);
if (!res.ok) { console.error(await res.text()); process.exit(1); }
