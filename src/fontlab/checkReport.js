// The whole result of Problems as one page to keep, print or send: a plain HTML file that needs nothing else.

import { familyName, styleName } from './engine/project';
import { getName } from './engine/tables/name';
import { lettersOf } from './labUtils';
import { plural } from '../utils/utils';

const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WORD = { error: 'Problem', warning: 'Warning', info: 'Note' };

const item = (p, x) => {
  const list = x.glyphs?.length ? `${esc(lettersOf(p, x.glyphs, 200))}<br><small>${esc(x.glyphs.slice(0, 200).map(i => p.glyphs[i]?.name).filter(Boolean).join(', '))}${x.glyphs.length > 200 ? ` and ${x.glyphs.length - 200} more` : ''}</small>` : '';
  return `<li class="${x.severity}"><h3><span>${WORD[x.severity]}</span> ${esc(x.title)}</h3><p>${esc(x.detail)}</p>${list ? `<p class="g">${list}</p>` : ''}${x.fixes?.length ? `<p class="f">What the Studio can do: ${esc(x.fixes.map(f => f.label).join(' / '))}.</p>` : ''}</li>`;
};
const part = (p, title, issues, none) => `<h2>${esc(title)}</h2>${issues.length ? `<ol>${issues.map(x => item(p, x)).join('')}</ol>` : `<p class="ok">${esc(none)}</p>`}`;

/**
 * @param issues   of the usual checks, overlaps among them
 * @param google   { issues, passed } when those checks are on, else null
 * @param conjuncts  [{ script: its name, rows: testConjuncts }]
 */
export const reportHtml = (p, { issues, google = null, conjuncts = [], at = new Date() }) => {
  const name = `${familyName(p)} ${styleName(p)}`; const count = (s) => issues.filter(x => x.severity === s).length; const glyphs = p.glyphs.filter(g => !g.removed).length;
  const line = [[count('error'), 'problem'], [count('warning'), 'warning'], [count('info'), 'note']].filter(([k]) => k).map(([k, w]) => plural(k, w)).join(', ') || 'No problems found';
  const tested = conjuncts.map(({ script, rows }) => {
    const by = (s) => rows.filter(r => r.status === s); const say = (list, word) => (list.length ? `<p>${plural(list.length, 'conjunct')} ${word}:</p><p class="g">${esc(list.map(r => r.text).join('  '))}</p>` : '');
    return `<h2>Everyday conjuncts, ${esc(script)}</h2><p${by('ok').length === rows.length ? ' class="ok"' : ''}>${by('ok').length} of ${rows.length} join.</p>${say(by('broken'), 'that break')}${say(by('missing'), 'that wait for a drawing')}`;
  }).join('');
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)}: font check</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:46rem;margin:2.5rem auto;padding:0 1rem;color:#1c1917;background:#fff}h1{font-size:1.6rem;margin:0}h2{font-size:1.15rem;margin:2rem 0 .5rem;border-bottom:1px solid #d6d3d1}h3{font-size:1rem;margin:0}h3 span{font-size:.75rem;border:1px solid;border-radius:3px;padding:0 .35rem;margin-right:.35rem;font-weight:600}ol{padding:0;list-style:none}li{margin:0 0 1rem;break-inside:avoid}li p{margin:.2rem 0;overflow-wrap:anywhere}.error h3 span{color:#b91c1c}.warning h3 span{color:#92400e}.info h3 span{color:#1e40af}.g{font-size:1.1rem}.g small{font-size:.75rem;color:#57534e}.f{font-size:.875rem;color:#44403c}.ok{color:#047857}</style></head><body>
<h1>${esc(name)}</h1><p>${esc([getName(p.names, 5), plural(glyphs, 'glyph'), `checked ${at.toLocaleString([], { dateStyle: 'long', timeStyle: 'short' })}`].filter(Boolean).join(' · '))}</p><p><strong>${line}.</strong></p>
${part(p, 'The font', issues, 'No problems found.')}${google ? `${part(p, 'For Google Fonts', google.issues, 'Everything on this list is as it should be.')}<p>As they should be: ${esc(google.passed.join(', ') || 'none')}.</p><p><small>A list of GlyphScopeX’s own, of what can be read from the font. Google Fonts runs its own checks.</small></p>` : ''}${tested}
<p><small>Made with GlyphScopeX.</small></p></body></html>\n`;
};
