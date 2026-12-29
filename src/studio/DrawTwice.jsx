// Draw twice, get five: the part of Natural writing where a letter is drawn a second time by hand, and three more are made
// between the two (engine/twice.js).

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { beginSecond, fiveFromTwo, secondOf } from '../fontlab/engine/twice';
import { letterGids } from '../fontlab/engine/variants';
import { runTool } from './scriptTools';
import { Card, Row, Sample } from './pageBits';
import { fieldCls } from './styles';

const DrawTwice = ({ project, apply, family, onOpen, ready }) => {
  const t = useT(); const all = useMemo(() => letterGids(project), [project]); const two = useMemo(() => all.filter(i => secondOf(project, i) >= 0), [project, all]); const [text, setText] = useState(''); const char = [...text.trim()][0]; const gid = char ? all.find(i => project.glyphs[i].unicodes.includes(char.codePointAt(0))) : undefined; const ch = (i) => String.fromCodePoint(project.glyphs[i].unicodes[0]);
  const begin = () => { let to = -1; apply((p) => { const r = beginSecond(p, gid); to = r.gid; return r.project; }, `A second ${char}`); setText(''); setTimeout(() => { if (to >= 0) onOpen(to); }, 0); };
  const charOf = (name) => { const g = project.glyphs.find(x => x.name === name); return g?.unicodes.length ? String.fromCodePoint(g.unicodes[0]) : name; };
  const go = () => runTool(apply, p => fiveFromTwo(p, two), 'Made forms between two drawings', (r) => { if (r.made) toast.success(`${plural(r.made, 'form')} made from your two drawings of ${r.letters.length > 6 ? plural(r.letters.length, 'letter') : r.letters.map(charOf).join(' ')}`, { id: 'design' }); if (r.apart.length) toast(`${r.apart.slice(0, 6).map(charOf).join(' ')}: the two drawings have other strokes. Draw the second with as many strokes as the first.`, { id: 'twice-apart', duration: 7000 }); });
  const rows = two.slice(0, 6).map(i => [i, secondOf(project, i), ...[2, 3, 4].map(k => project.glyphs.findIndex(g => !g.removed && g.name === `${project.glyphs[i].name}.var${k}` && g.contours?.length)).filter(x => x >= 0)]);
  return (
    <Card title={t('Draw a letter twice, get five')} text={t('Two drawings of a letter say more about a hand than one that is shaken. Draw it a second time: three more are blended from the two, and the font uses all five in turn. Draw both with the same number of strokes.')}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (gid !== undefined) begin(); }}>
        <label className="block w-28 text-xs text-gray-600 dark:text-gray-300">{t('Letter')}<input value={text} onChange={e => setText(e.target.value)} aria-label={t('Letter to draw a second time')} className={cn(fieldCls, 'mt-0.5 max-md:h-10 [@media(pointer:coarse)]:h-10')} /></label>
        <Button size="sm" type="submit" disabled={gid === undefined} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{char && gid !== undefined ? t('Draw a second {n}', { n: char }) : t('Draw it again')}</Button>
        {two.length > 0 && <Button size="sm" variant="outline" type="button" disabled={!ready} onClick={go} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{t('Make three more of {n}', { n: two.length > 6 ? plural(two.length, 'letter') : two.map(ch).join(' ') })}</Button>}
      </form>
      {char && gid === undefined && <p className="text-xs text-amber-700 dark:text-amber-300">{t('Draw {n} once first.', { n: char })}</p>}
      {rows.map(r => <Row key={r[0]} items={r.map(i => project.glyphs[i])} upm={project.upm} className="h-16 max-w-full text-gray-900 dark:text-gray-100" />)}
      {rows.some(r => r.length > 2) && <Sample project={project} family={family} start={two.slice(0, 3).map(i => ch(i).repeat(5)).join(' ')} />}
    </Card>
  );
};

export default DrawTwice;
