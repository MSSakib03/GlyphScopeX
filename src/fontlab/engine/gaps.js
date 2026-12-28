// What a font cannot do yet though its letters are drawn, and why: the one sign a script's
// conjuncts are typed with has no drawing, or the forms joined letters take are still copies.
// One list for the Export dialog, the checks, Progress and the Conjuncts page, so that what
// the text tab shows and what the downloaded font does are said in the same words.

import { SCRIPT_BY_ID, scriptOf, isConsonant } from './scripts';
import { profileOf } from './scriptProfiles';
import { rulesWaiting } from './rules';
import { hasDrawing, needsDrawing } from './drawn';
import { formsOf } from './joining';
import { formOf } from './ownForms';
import { formState } from './conjuncts';

const JOINING = new Set(['init', 'medi', 'fina', 'isol', 'med2', 'fin2', 'fin3']);
const few = (list, n = 6) => `${list.slice(0, n).join(' ')}${list.length > n ? '…' : ''}`;
const s = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** The scripts a font has letters of, with how many. */
const scriptsIn = (p) => { const n = new Map(); p.glyphs.forEach(g => !g.removed && g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id]) n.set(id, (n.get(id) || 0) + 1); })); return [...n.keys()]; };

/**
 * What will not work in text, in the app and in the downloaded font alike.
 * @returns {{ id: string, script: string, what: string, why: string, text: string, draw: number[], add?: number, rules: number }[]}
 *   `text`: the whole sentence; `draw`: the glyphs to draw to mend it (the first is the one to open); `add`: a character the font lacks.
 */
export const featureGaps = (p) => {
  const out = []; const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach((cp) => { if (!at.has(cp)) at.set(cp, i); }); });
  const waiting = rulesWaiting(p); const scripts = scriptsIn(p);
  // 1. the sign conjuncts are typed with
  scripts.forEach((id) => {
    const prof = profileOf(id); const sign = prof.sign; if (!sign) return;
    const gid = at.get(sign.cp); const there = gid !== undefined; if (there && !needsDrawing(p.glyphs[gid], p)) return;
    const letters = p.glyphs.filter(g => !g.removed && g.unicodes.some(cp => isConsonant(id, cp)) && hasDrawing(p, g)).length; if (!letters) return;
    const rules = there ? waiting.find(w => w.gid === gid)?.rules.length || 0 : 0;
    const what = prof.conjuncts ? 'Conjuncts will not form' : 'A consonant without its vowel cannot be written';
    const why = `the ${sign.name} ${sign.char} is ${there ? 'not drawn' : 'not in the font'}`;
    out.push({ id: `sign-${id}`, script: id, what, why, text: `${what}: ${why}${rules ? ` (${s(rules, 'conjunct or form waits', 'conjuncts and forms wait')} for it)` : ''}.`, draw: there ? [gid] : [], ...(!there && { add: sign.cp }), sign: sign.char, rules });
  });
  // 2. joined writing: forms that are still the letter itself
  scripts.filter(id => ['arabic', 'mongolian'].includes(SCRIPT_BY_ID[id].model)).forEach((id) => {
    const byName = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
    const form = new Map((p.rules || []).filter(r => r.kind === 'sub' && JOINING.has(r.feature) && r.input.length === 1).map(r => [`${r.feature}|${r.input[0]}`, r.output]));
    const copies = []; const letters = new Set(); const none = new Set();
    p.glyphs.forEach((g, gid) => {
      const cp = g.unicodes.find(c => scriptOf(c) === id && formsOf(c).length); if (g.removed || cp === undefined || !hasDrawing(p, g)) return;
      formsOf(cp).forEach((f) => { const own = formOf(p, gid, f); const fid = own !== undefined && p.glyphs[own].name !== `${g.name}.${f}` ? own : byName.get(form.get(`${f}|${g.name}`)); if (fid === undefined) none.add(String.fromCodePoint(cp)); else if (formState(p, fid) === 'copy') { copies.push(fid); letters.add(String.fromCodePoint(cp)); } });
    });
    if (copies.length) { const what = 'Letters will not look joined'; const why = `${s(copies.length, 'joining form is still a copy of its letter', 'joining forms are still copies of their letters')} (${few([...letters])})`; out.push({ id: `joining-${id}`, script: id, what, why, text: `${what}: ${why}. Draw the first, middle and last forms.`, draw: copies, rules: copies.length }); }
    if (none.size) { const what = 'Letters will not join'; const why = `${s(none.size, 'letter has', 'letters have')} no first, middle or last form (${few([...none])})`; out.push({ id: `joining-none-${id}`, script: id, what, why, text: `${what}: ${why}. Forms › Joining forms makes them.`, draw: [], rules: 0 }); }
  });
  return out;
};

/** How many rules wait for letters that are simply not drawn yet (the signs above apart). */
export const rulesWaitingForLetters = (p) => { const signs = new Set(Object.values(SCRIPT_BY_ID).map(x => x.virama).filter(Boolean)); const seen = new Set(); rulesWaiting(p).forEach((w) => { if (!p.glyphs[w.gid]?.unicodes.some(cp => signs.has(cp))) w.rules.forEach(r => seen.add(r.index)); }); return seen.size; };
