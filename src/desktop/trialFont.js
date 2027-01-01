// The font as it stands, in the other programs of this computer (desktop/trialFonts.js): under a family name of its own that says "Trial".
import { useEffect, useSyncExternalStore } from 'react';
import { familyName, styleName } from '../fontlab/engine/project';
import { renameFamily, setNames } from '../fontlab/engine/edits';
import { familyNames, psName, uniqueName } from '../fontlab/engine/tables/name';
import { variationInfo } from '../fontlab/engine/variable';
import { desktop } from './desktop';

/** How many letters the style takes in the family name older apps show ("Kolmi Light"). */
const roomOf = (style) => Math.min(24, familyNames('', style).names[1].length);

/** The font under the family name `family` ("Kolmi Trial"), with nothing left of its real name. */
export const asTrial = (p, family) => {
  const style = styleName(p); const [, base, end] = /^(.*?) ?(Trial(?: \d+)?)$/.exec(family) || [null, family, 'Trial'];
  // (two fonts with Bangla names must not share the one PostScript name "Trial")
  const plain = `${psName(base || 'Font')}${end.replace(' ', '')}`; const ps = psName(plain, style); let q = renameFamily(p, family, style);
  q = setNames(q, { 6: ps, 3: uniqueName(q, ps), 18: '', 20: '', 21: '', 22: '', 25: '' });
  const styles = {}; (variationInfo(q)?.instances || []).forEach((i) => { if (i.psNameID && i.psNameID !== 0xFFFF && i.psNameID >= 256) styles[i.psNameID] = psName(plain, i.name); });
  return setNames(q, styles);
};

// what is on trial now, for everything that shows it; undefined: not asked yet
let now; const ears = new Set(); const tell = (next) => { now = next; ears.forEach(fn => fn()); };
const hear = (fn) => { ears.add(fn); return () => ears.delete(fn); };
let asking = null;
export const refreshTrials = () => { asking ||= desktop().trial.list().then(tell).catch((err) => { console.error(err); }).finally(() => { asking = null; }); return asking; };
/** { fonts: [{ id, family, style, at }], held } or undefined. `fresh`: look again. */
export const useTrials = (fresh = false) => {
  const got = useSyncExternalStore(hear, () => now, () => now);
  useEffect(() => { if (desktop() && (fresh || now === undefined)) refreshTrials(); }, [fresh]);
  return desktop() ? got : undefined;
};
/** For tests. */
export const forgetTrials = () => { now = undefined; };

/** Put the font into the other programs: { family, told, again }, or null when the person said no to Windows' question. `out`: the project as it would be exported. */
export const putOnTrial = async (out, { hinting = 'keep', removeOverlaps = false } = {}) => {
  const { buildFontFile } = await import('../fontlab/labExport'); const { trial } = desktop();
  const family = await trial.name(familyName(out), roomOf(styleName(out)));
  const buf = await buildFontFile(asTrial(out, family), { format: 'ttf', hinting, compact: true, removeOverlaps });
  const put = await trial.put(new Uint8Array(buf)); if (!put) return null; const { fonts, held, told, again } = put; tell({ fonts, held }); return { family, told, again };
};
/** Take fonts away by their numbers, or all of them (null). Gives how many files a program still holds. */
export const takeAway = async (ids) => { const next = await desktop().trial.take(ids); tell(next); return next.held; };
