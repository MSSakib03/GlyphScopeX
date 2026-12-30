// Tidy a written word: before and after below each other, how much of it, and only then the letters are changed.

import React, { useDeferredValue, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { hasInk } from '../fontlab/engine/project';
import { mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { tidyHand } from '../fontlab/engine/tidyHand';
import { drawnInMasters } from './beneathDesigns';
import { Card, Range } from './pageBits';
import { bankOf, glyphOf, lacksIn, lettersOf } from './wordBank';
import { runTool, staying } from './scriptTools';
import { fieldCls } from './styles';

const Line = ({ project, gids, frame, name }) => { const { items, x } = gids.reduce((s, g) => (g < 0 ? { ...s, x: s.x + project.upm * 0.25 } : { items: [...s.items, { g, x: s.x }], x: s.x + project.glyphs[g].advance }), { items: [], x: 0 }); return <figure className="min-w-0"><figcaption className="text-[11px] font-medium text-gray-600 dark:text-gray-300">{name}</figcaption><svg viewBox={`${-project.upm * 0.05} ${-frame.top} ${Math.max(x, project.upm) + project.upm * 0.1} ${frame.top - frame.bottom}`} className="w-full h-28 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-gray-950 dark:text-gray-50" preserveAspectRatio="xMinYMid meet" role="img" aria-label={name}><line x1={-9999} x2={99999} y1="0" y2="0" strokeWidth={project.upm / 200} className="stroke-sky-500" />{items.map((q, i) => <path key={i} d={glyphPath(project, q.g)} transform={`translate(${q.x} 0) scale(1 -1)`} fill="currentColor" />)}</svg></figure>; };

const TidyWord = ({ project, apply }) => {
  const script = mainScriptOf(project); const own = useMemo(() => { const w = bankOf(script).filter(x => !lacksIn(project, x)); const plain = w.filter(x => lettersOf(x).every(c => [...c].length === 1)); return (plain.length ? plain : w).slice().sort((a, b) => [...b].length - [...a].length)[0] || project.glyphs.filter(g => hasInk(project, g) && g.unicodes.some(c => scriptOf(c) === script && /\p{L}/u.test(String.fromCodePoint(c)))).slice(0, 8).map(g => String.fromCodePoint(g.unicodes[0])).join(''); }, [project, script]);
  const [text, setText] = useState(null); const [much, setMuch] = useState(60); const late = useDeferredValue(much); const word = text ?? own; const frame = useMemo(() => verticalFrame(project), [project]);
  const gids = useMemo(() => lettersOf(word).map(c => (/^\s+$/.test(c) ? -1 : glyphOf(project, c))).filter(i => i === -1 || (project.glyphs[i] && hasInk(project, project.glyphs[i]))), [word, project]); const letters = useMemo(() => [...new Set(gids.filter(i => i >= 0))], [gids]);
  const got = useMemo(() => tidyHand(project, letters, { much: late }), [project, letters, late]); if (!own) return null;
  const take = () => { let moved = []; runTool(apply, (p) => { const project = drawnInMasters(p, (seen, q) => { const res = tidyHand(seen, letters, { much, into: q }); moved = [...new Set([...moved, ...res.changed])]; return res.project; }); return { project, now: staying(p, project, moved) }; }, `Tidied ${word}`, ({ now }) => now.length && toast.success(`${plural(now.length, 'letter')} of “${word}” moved, in every word. Undo brings ${now.length === 1 ? 'it' : 'them'} back.`, { id: 'design' })); };
  return (
    <Card title="Tidy a written word" text="For letters that were written or traced: they come nearer to their line and to one size, and keep the hand. The strokes themselves are not changed.">
      <div className="space-y-2"><input value={word} onChange={e => setText(e.target.value)} dir="auto" aria-label="Word to tidy" className={cn(fieldCls, '!w-48 max-md:h-10 [@media(pointer:coarse)]:h-10')} /><Range label="How much of it" value={much} min={0} max={100} suffix="%" onChange={setMuch} /></div>
      <div className="space-y-2" data-tidy><Line project={project} gids={gids} frame={frame} name="Before" /><Line project={got.project} gids={gids} frame={frame} name="After" /></div>
      <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={take} disabled={!got.changed.length} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">Tidy these letters</Button><span role="status" className="text-xs text-gray-700 dark:text-gray-200">{got.changed.length ? `${plural(got.changed.length, 'letter')} ${got.changed.length === 1 ? 'moves' : 'move'}` : letters.length ? 'These letters stand on their lines already.' : 'Draw a few letters of this word first.'}</span></div>
    </Card>
  );
};

export default TidyWord;
