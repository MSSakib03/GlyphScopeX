// The last steps of a project, kept with it so that Undo works after the page was closed or read again. A step holds only what it
// changed: the glyphs as they were before it, and the small parts of the project beside them (settings, kerning, names…).

const MOST = 20; // steps
const ROOM = 1500000; // characters all of them may take
/** Parts of a project that are the font's own files or are worked out from it: a step that changes one of them ends the list. */
const FIXED = new Set(['raw', 'id', 'upm']);
const namesOf = (p) => p.glyphs.map(g => g?.name).join('\n');
// (the instructions and the variations of a glyph are bytes, which JSON does not know: they go as text; a list of numbers by place is how they were kept before)
const asText = (k, v) => (v instanceof Uint8Array ? { '@bytes': btoa(Array.from(v, b => String.fromCharCode(b)).join('')) } : v);
const asBytes = (k, v) => (typeof v?.['@bytes'] === 'string' ? Uint8Array.from(atob(v['@bytes']), c => c.charCodeAt(0)) : (k === 'instructions' || k === 'vars') && v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) ? Uint8Array.from(Object.values(v)) : v);
const print = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

/** What turns `after` back into `before`: { glyphs: [[index, glyph]], rest: { key: value }, gone: [keys it did not have] }, or null when it is more than a step may hold. */
const difference = (before, after) => {
  if (before.glyphs.length !== after.glyphs.length) return null; const glyphs = [];
  if (before.glyphs !== after.glyphs) for (let i = 0; i < before.glyphs.length; i++) if (before.glyphs[i] !== after.glyphs[i]) { if (before.glyphs[i].name !== after.glyphs[i].name || !!before.glyphs[i].removed !== !!after.glyphs[i].removed) return null; glyphs.push([i, before.glyphs[i]]); }
  const rest = {}; const gone = []; for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if (k !== 'glyphs' && before[k] !== after[k]) { if (FIXED.has(k)) return null; if (before[k] === undefined) gone.push(k); else rest[k] = before[k]; }
  return { glyphs, rest, ...(gone.length && { gone }) };
};
/**
 * The steps to write beside a project, or undefined when there are none.
 * @param doc  { project, past } — `past` as useProjectDoc.js keeps it: each step the project before it
 */
export const packSteps = ({ project, past }, { most = MOST, room = ROOM } = {}) => {
  if (!past?.length || project.glyphs.some(g => g.removed)) return undefined; // (a glyph taken out is not in the file: the others would have other numbers)
  const steps = []; let after = project; let size = 0;
  for (let i = past.length - 1; i >= 0 && steps.length < most; i--) {
    const d = difference(past[i].project, after); if (!d) break; let text; try { text = JSON.stringify(d, asText); } catch { break; } size += text.length; if (size > room) break;
    steps.unshift({ label: past[i].label, at: past[i].at, sel: past[i].sel || null, was: text }); after = past[i].project;
  }
  return steps.length ? { names: print(namesOf(project)), steps } : undefined;
};
/** The steps back again for the project as it was opened; [] when they do not belong to it. */
export const unpackSteps = (project, kept) => {
  try {
    if (!kept?.steps?.length || kept.names !== print(namesOf(project))) return [];
    const out = []; let after = project;
    for (let i = kept.steps.length - 1; i >= 0; i--) {
      const s = kept.steps[i]; const d = JSON.parse(s.was, asBytes); const next = { ...after, ...d.rest }; d.gone?.forEach((k) => { delete next[k]; });
      if (d.glyphs.length) { next.glyphs = after.glyphs.slice(); for (const [k, g] of d.glyphs) { if (next.glyphs[k]?.name !== g.name) return out; next.glyphs[k] = g; } }
      out.unshift({ project: next, label: s.label, at: s.at, sel: s.sel }); after = next;
    }
    return out;
  } catch { return []; }
};
