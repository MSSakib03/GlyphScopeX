// Type of design, a page of Info (W1): the type of each script of the font, chosen as in the wizard, and what stands behind its
// letters. Another type changes the pale letter, the pen that is offered, the guides and the lists. Nothing drawn is touched; the
// heights are asked for by themselves.

import React from 'react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { setOS2, setVerticalMetrics } from '../fontlab/engine/edits';
import { sourceOf } from '../fontlab/engine/source';
import { hasInk } from '../fontlab/engine/project';
import { modelOfType, regionOf, setType, typeOf, typeScript, typeScriptOf, typesOf } from '../fontlab/engine/fontTypes';
import { hasScriptGuides, withScriptGuides } from '../fontlab/engine/scriptProfiles';
import { SCRIPT_BY_ID, mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { fetchAhead, modelInfo, useModels } from '../fontlab/models';
import { targetSet } from './glyphSets';
import { ghostSource } from './ghost';
import { Card } from './pageBits';
import ModelPanel from './ModelPanel';
import TypeCards from './TypeCards';
import { typeFacts } from './typeFacts';
import { kitLeads } from './kitHand';
import { guidesFollow } from '../fontlab/engine/designs';

const scriptsIn = (p) => { const own = sourceOf(p).settings?.scripts || []; const l = own.length ? own : [...new Set(p.glyphs.filter(g => !g.removed && g.unicodes.length).map(g => scriptOf(g.unicodes[0])))]; const sets = sourceOf(p).targets?.sets || []; const chosen = Object.keys(sourceOf(p).settings?.types || {}); const cjk = sets.some(id => /^(lang\+?|step):(ja|ko)\b/.test(id)) && !sets.some(id => /^(lang\+?|step):zh/.test(id)); return [...new Set([...chosen, ...sets.map(id => typeScriptOf(targetSet(id))), ...[mainScriptOf(p), ...l].map(typeScript)])].filter(s => s && typesOf(s).length && !(cjk && s === 'Hani')); };
/** The heights a type wants, put into a font: line, capitals, small letters and headline, as far as the type says them. */
const withHeights = (p, type) => {
  const k = p.upm / 1000; const m = type.metrics; const r = (v) => Math.round(v * k); let q = p; const v = {}; if (m.ascender) Object.assign(v, { ascender: r(m.ascender), sTypoAscender: r(m.ascender), usWinAscent: Math.max(p.os2.usWinAscent || 0, r(m.ascender)) }); if (m.descender) Object.assign(v, { descender: r(m.descender), sTypoDescender: r(m.descender), usWinDescent: Math.max(p.os2.usWinDescent || 0, -r(m.descender)) });
  if (Object.keys(v).length) q = setVerticalMetrics(q, v); const o = { ...(m.xHeight && { sxHeight: r(m.xHeight) }), ...(m.capHeight && { sCapHeight: r(m.capHeight) }) }; return Object.keys(o).length ? setOS2(q, o) : q;
};
const TypePage = ({ project, apply }) => {
  const t = useT(); useModels(); const scripts = scriptsIn(project); const sets = sourceOf(project).targets?.sets || []; const region = regionOf(sets); const drawn = project.glyphs.some(g => !g.removed && g.unicodes.length && hasInk(project, g));
  const pick = (script, id) => { kitLeads(); apply((p) => { const q = guidesFollow(setType(p, script, id)); return hasScriptGuides(q, script) ? withScriptGuides(q, script) : q; }, 'Another type of design'); if (drawn) toast(t('What you drew stays as it is. The pale letter, the pen that is offered and the guides follow the new type.'), { id: 'type', duration: 6000 }); };
  if (!scripts.length) return <Card title={t('Type of design')} text={t('There are no types for the scripts of this font yet.')} />;
  return (
    <div className="space-y-4">
      {scripts.map((s) => {
        const lang = sets.map(id => targetSet(id)).find(x => x?.lang && typeScriptOf(x) === s)?.lang || null; const type = typeOf(project, s); const src = ghostSource(project, s); const reg = s === 'Kana' ? 'ja' : region; const m = type?.metrics; const k = project.upm / 1000; const other = m && ((m.ascender && project.hhea.ascender !== Math.round(m.ascender * k)) || (m.descender && project.hhea.descender !== Math.round(m.descender * k)) || (m.xHeight && project.os2.sxHeight !== Math.round(m.xHeight * k)) || (m.capHeight && project.os2.sCapHeight !== Math.round(m.capHeight * k)));
        return (
          <Card key={s} title={`${t('Type of design')}: ${SCRIPT_BY_ID[s].name}`} text={type ? t('It sets the pale letter behind the canvas, the pen that is offered and the guides. Nothing you drew is changed.') : t('None was chosen yet: the first one stands behind the letters.')}>
            <TypeCards script={s} region={reg} lang={lang} value={type?.id || null} name={SCRIPT_BY_ID[s].name} onPick={id => pick(s, id)} onSeen={x => { const key = modelOfType(x, reg); if (key) fetchAhead([key]); }} />
            {other && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200" data-type-heights><span className="flex-1 min-w-[12rem]">{t('This type usually has other heights: {h}. They are not changed by themselves.', { h: [m.ascender && `${m.ascender} above`, m.descender && `${-m.descender} below`, m.capHeight && `capitals ${m.capHeight}`, m.xHeight && `small letters ${m.xHeight}`].filter(Boolean).join(', ') })}</span><Button size="sm" variant="outline" onClick={() => apply(p => withHeights(p, type), 'Took the heights of the type')}>{t('Use them')}</Button></div>}
            <div className="grid md:grid-cols-2 gap-4 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div><h3 className="mb-1 text-xs font-semibold text-gray-900 dark:text-white">{t('Behind the letters')}</h3><ModelPanel project={project} apply={apply} script={s} /></div>
              {type && <dl className="space-y-1.5">{typeFacts(s, type.id, { region: reg, info: src.kind === 'model' ? modelInfo(src.key) : null }).slice(0, 5).map(([a, b]) => <div key={a}><dt className="text-[11px] text-gray-500 dark:text-gray-400">{t(a)}</dt><dd className="text-xs text-gray-800 dark:text-gray-100">{b}</dd></div>)}</dl>}
            </div>
          </Card>
        );
      })}
    </div>
  );
};

export default TypePage;
