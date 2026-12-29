// The part of Help that is about the script one draws in (X1): how its letters are built, the pen, the lines, which letters
// to begin with, and what needs care. All of it comes from the script's profile (engine/scriptProfiles.js).

import React, { useMemo } from 'react';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { FAMILIES, kindOf, linesOf, metricsIn, profileOf } from '../fontlab/engine/scriptProfiles';
import { headlineBand } from '../fontlab/engine/headline';
import { hasInk } from '../fontlab/engine/project';
import { strokesDrawn } from '../fontlab/engine/scriptHelp';
import { langIn, languageNote, spacingRule, textLine } from '../fontlab/engine/scriptTexts';
import { typeOf } from '../fontlab/engine/fontTypes';
import { controlLetters } from '../fontlab/engine/scriptProfiles';
import { languageName } from './glyphSets';
import { penWords } from './typeFacts';

const ScriptHelp = ({ project, current = null }) => {
  const id = mainScriptOf(project); const p = useMemo(() => profileOf(id, kindOf(project, id)), [id, project]); const lines = useMemo(() => linesOf(p, metricsIn(project, headlineBand(project)?.hi ?? null), project.upm).filter((l, i, a) => a.findIndex(q => q.y === l.y) === i).sort((a, b) => b.y - a.y), [p, project]);
  const lang = langIn(project, id); const name = lang === 'ja' ? 'Japanese' : p.name; const drawn = (c) => project.glyphs.some(g => !g.removed && g.unicodes.includes(c.codePointAt(0)) && hasInk(project, g)); const type = typeOf(project, id); const first = [...new Set(controlLetters(id, type?.id))].slice(0, 8);  const note = languageNote(lang); const line = textLine(id, lang) || p.line;
  const g = current === null ? null : project.glyphs[current]; const n = g ? strokesDrawn(g) : 0; const dt = 'text-xs font-medium text-gray-900 dark:text-white'; const dd = 'text-xs leading-snug text-gray-600 dark:text-gray-300';
  return (
    <section className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2" aria-label={`Writing ${name}`} data-script-help>
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Writing {name}</h3>
      <p className={dd}>{FAMILIES[p.family]?.about}{p.hand ? ` ${p.hand.name}: ${p.hand.about}` : type ? ` ${type.en}: ${type.about}` : ''}</p>
      <dl className="space-y-2">
        <div><dt className={dt}>The pen</dt><dd className={dd}>{penWords(p.pen, type?.contrast ?? null)}.</dd></div>
        <div><dt className={dt}>Its lines</dt><dd className={dd}>{lines.map(l => `${l.name} ${l.y}`).join(' · ')}</dd></div>
        {first.length > 0 && <div><dt className={dt}>Draw these first</dt><dd className="text-lg leading-snug text-gray-900 dark:text-white" dir={p.dir === 'rtl' ? 'rtl' : undefined}>{first.map(c => <span key={c} title={drawn(c) ? 'Drawn' : 'Not drawn yet'} className={drawn(c) ? 'mr-1.5 text-gray-400 dark:text-gray-500' : 'mr-1.5'}>{/\p{M}/u.test(c) ? `◌${c}` : c}</span>)}</dd><dd className={dd}>The other letters take their shapes and their spacing from them.</dd></div>}
        {p.strokes.length > 0 && <div><dt className={dt}>The strokes it is made of</dt><dd className={dd}>{p.strokes.join(', ')}. Draw each well once, and use it again.</dd></div>}
        {n > 0 && <div><dt className={dt}>This letter</dt><dd className={dd}>You wrote it with {n} {n === 1 ? 'stroke' : 'strokes'}.</dd></div>}
        {p.care.length > 0 && <div><dt className={dt}>What needs care</dt>{p.care.map(c => <dd key={c.id} className={dd}>{c.text}</dd>)}</div>}
        {id === 'Arab' && type?.id === 'nastaliq' && <div><dt className={dt}>Words that step down</dt><dd className={dd}>Draw the shapes without dots, then their first, middle and last forms. Let each joining stroke leave lower than it came in: the letters then hang on each other, and the last stands on the line. Forms, Nastaliq shows where they meet, which forms before other letters are worth drawing, and how high the line has to be.</dd></div>}
        {note && <div data-language-note><dt className={dt}>For {languageName(lang)}</dt><dd className={dd}>{note.text}</dd></div>}
        <div data-spacing-rule><dt className={dt}>Spacing</dt><dd className={dd}>{spacingRule(id).text}</dd></div>
        {line && <div><dt className={dt}>A line to try</dt><dd className="text-base leading-relaxed text-gray-900 dark:text-white" dir="auto" lang={lang || undefined}>{line}</dd></div>}
        {p.vertical && <div><dt className={dt}>Vertical lines</dt><dd className={dd}>{p.id === 'Mong' ? 'Written downwards, the columns from left to right. In the font the letters lie on their side: the program that sets the text turns the line.' : 'The same signs also run downwards, the columns from right to left. Forms, Make the vertical forms gives brackets, dashes and small kana the shapes and places they need there.'}</dd></div>}
        {p.dir === 'rtl' && <div><dt className={dt}>Direction</dt><dd className={dd}>Written from right to left: the first letter of a word stands at its right.</dd></div>}
      </dl>
    </section>
  );
};

export default ScriptHelp;
