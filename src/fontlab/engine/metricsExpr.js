// Metric links: a glyph's left side, right side or width can follow another glyph's, as in
// FontLab. Each is kept as text in glyph.meta.metrics = { l, r, w } and worked out again when the
// glyphs it follows change.
//
//   n        the same side of glyph "n" (a name, or one character such as ক)
//   o+10     that, plus 10 (also o-5, o*1.1, o/2)
//   |        this glyph's other side (for symmetric letters); |+5 also works
//   =…       a formula: numbers, + - * / ( ), lsb("H") rsb("H") width("H"), l() r() w() for this
//            glyph, and bare glyph names meaning the same field of that glyph: =(n+o)/2

import { inkBounds, partsFirst } from './project';
import { setSpacing } from './edits';
import { inkChanged } from './layerOps';
import { formulaParts, linkCall, linkParts } from './glyphRefs';
import { mastersOf, masterProjects, setMasterGlyph } from './masters';

const FIELD = { l: 'lsb', r: 'rsb', w: 'width' };

/** Is a stored value a link (text) rather than nothing? */
export const isLink = (v) => typeof v === 'string' && v.trim() !== '' && !/^[-+]?\d+(\.\d+)?$/.test(v.trim());

const tokenize = (s, known) => formulaParts(s, known).map(x => x.t);

/**
 * Work out every link in one master's drawings and move glyphs to match.
 * @param {object} p project
 * @param {{ only?: number[], keep?: number[] }} [opts] only these glyphs and the ones that follow them; `keep`: stay as they are
 * @returns {{ project: object, problems: { gid: number, field: string, message: string }[], changed: number[], off: object[] }}  off: the problems of every field, also two of one letter that say the same
 */
const resolveOnce = (p, { only = null, keep = [] } = {}) => {
  const byName = new Map();
  const byChar = new Map();
  p.glyphs.forEach((g, i) => {
    if (g.removed) return;
    if (!byName.has(g.name)) byName.set(g.name, i);
    (g.unicodes || []).forEach(cp => { if (!byChar.has(cp)) byChar.set(cp, i); });
  });
  const lookup = (ref) => {
    const r = ref.replace(/^["']|["']$/g, '');
    if (byName.has(r)) return byName.get(r);
    const cps = [...r];
    if (cps.length === 1 && byChar.has(cps[0].codePointAt(0))) return byChar.get(cps[0].codePointAt(0));
    return null;
  };

  const linked = [];
  p.glyphs.forEach((g, i) => { const m = g.meta?.metrics; if (m && ['l', 'r', 'w'].some(k => isLink(m[k]))) linked.push(i); });
  if (!linked.length) return { project: p, problems: [], changed: [], off: [] };

  const ink = new Map();
  const geo = (gid) => {
    if (!ink.has(gid)) {
      const b = inkBounds(p, gid);
      const adv = p.glyphs[gid].advance;
      ink.set(gid, b ? { lsb: b.xMin, rsb: adv - b.xMax, inkW: b.xMax - b.xMin } : { lsb: 0, rsb: adv, inkW: 0 });
    }
    return ink.get(gid);
  };

  const problems = [];
  const done = new Map(); // `${gid}:${field}` → value
  const visiting = new Set();

  const inCircle = (gid) => Object.assign(new Error(`Links go round in a circle through ${p.glyphs[gid].name}`), { circle: true });
  const evalExpr = (gid, field, text) => {
    const t = text.trim();
    const other = field === 'l' ? 'r' : field === 'r' ? 'l' : 'w';
    if (!t.startsWith('=')) {
      // simple form: ref [op number] | "|" [op number]
      const m = linkParts(t);
      if (!m) throw new Error(`Can't read "${t}"`);
      let base;
      if (m[1] === '|') {
        if (field === 'w') throw new Error('"|" only works for a side');
        base = value(gid, other);
      } else {
        const ref = lookup(m[1]);
        if (ref === null) throw new Error(`No glyph "${m[1]}"`);
        base = value(ref, field);
      }
      if (!m[2]) return base;
      const n = +m[3];
      return m[2] === '+' ? base + n : m[2] === '-' ? base - n : m[2] === '*' ? base * n : base / n;
    }
    // formula
    const toks = tokenize(t.slice(1), ref => lookup(ref) !== null);
    let i = 0;
    const peek = () => toks[i];
    const take = () => toks[i++];
    const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = take(); const w = term(); v = op === '+' ? v + w : v - w; } return v; };
    const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const op = take(); const w = factor(); v = op === '*' ? v * w : v / w; } return v; };
    const factor = () => {
      const tk = take();
      if (tk === undefined) throw new Error('The formula ends too soon');
      if (tk === '-') return -factor();
      if (tk === '+') return factor();
      if (tk === '(') { const v = expr(); if (take() !== ')') throw new Error('A ")" is missing'); return v; }
      if (/^\d/.test(tk)) return +tk;
      if (tk === '|') { if (field === 'w') throw new Error('"|" only works for a side'); return value(gid, other); }
      const fn = linkCall(tk);
      if (fn) {
        const f = { lsb: 'l', l: 'l', rsb: 'r', r: 'r', width: 'w', w: 'w' }[fn[1]];
        const arg = fn[2].trim();
        if (!arg) { if (f === field) throw new Error('A glyph can\'t follow its own field'); return value(gid, f); }
        const ref = lookup(arg);
        if (ref === null) throw new Error(`No glyph "${arg}"`);
        return value(ref, f);
      }
      const ref = lookup(tk);
      if (ref === null) throw new Error(`No glyph "${tk}"`);
      return value(ref, field);
    };
    const v = expr();
    if (i < toks.length) throw new Error(`Unexpected "${toks[i]}"`);
    return v;
  };

  function value(gid, field) {
    const key = `${gid}:${field}`;
    if (done.has(key)) return done.get(key);
    const m = p.glyphs[gid].meta?.metrics || {};
    let v;
    if (isLink(m[field])) {
      if (visiting.has(key)) throw inCircle(gid);
      visiting.add(key);
      try { v = evalExpr(gid, field, m[field]); } finally { visiting.delete(key); }
    } else if (field === 'r' && isLink(m.w)) { // (the right side is what the width it follows leaves: what follows that side takes the new one)
      if (visiting.has(`${gid}:w`)) throw inCircle(gid);
      try { v = value(gid, 'w') - value(gid, 'l') - geo(gid).inkW; } catch (err) { if (err.circle) throw err; v = geo(gid).rsb; }
    } else if (field === 'w') {
      v = value(gid, 'l') + geo(gid).inkW + value(gid, 'r');
    } else {
      v = geo(gid)[FIELD[field]];
    }
    if (!Number.isFinite(v)) throw new Error('The result is not a number');
    done.set(key, v);
    return v;
  }

  // Which glyphs to work out: the asked ones and everything that follows them
  let targets = linked;
  if (only) {
    const want = new Set(only);
    const refsOf = (gid) => {
      const m = p.glyphs[gid].meta?.metrics || {};
      const out = new Set();
      ['l', 'r', 'w'].forEach((k) => {
        if (!isLink(m[k])) return;
        const t = m[k].trim(); let toks;
        try { toks = t.startsWith('=') ? tokenize(t.slice(1), ref => lookup(ref) !== null) : [t.replace(/\s*[-+*/]\s*\d+(\.\d+)?$/, '')]; } catch { return; }
        toks.forEach((tok) => {
          const ref = lookup(tok.replace(/^(?:lsb|rsb|width|l|r|w)\((.*)\)$/, '$1').trim());
          if (ref !== null) out.add(ref);
        });
      });
      return out;
    };
    let grew = true;
    while (grew) {
      grew = false;
      linked.forEach((gid) => { if (!want.has(gid) && [...refsOf(gid)].some(r => want.has(r))) { want.add(gid); grew = true; } });
    }
    targets = linked.filter(g => want.has(g));
  }
  if (keep.length) { const still = new Set(keep); targets = targets.filter(g => !still.has(g)); }

  let q = p;
  const changed = [];
  // a letter takes the glyphs built from it along, so their own sides are set after its
  partsFirst(p, targets).forEach((gid) => {
    const m = p.glyphs[gid].meta.metrics;
    const got = {};
    ['l', 'r', 'w'].forEach((k) => {
      if (!isLink(m[k])) return;
      try { got[k] = value(gid, k); } catch (err) { problems.push({ gid, field: k, message: err.message }); }
    });
    const g0 = geo(gid);
    const lsb = got.l;
    let rsb = got.r;
    // a width link moves the right side; when both sides are linked too, the sides win
    if (got.w !== undefined && rsb === undefined) rsb = got.w - (lsb !== undefined ? lsb : g0.lsb) - g0.inkW;
    const nl = lsb === undefined ? g0.lsb : lsb;
    const nr = rsb === undefined ? g0.rsb : rsb;
    if (q.glyphs[gid] === p.glyphs[gid] && Math.round(nl) === Math.round(g0.lsb) && Math.round(nr) === Math.round(g0.rsb)) return;
    q = setSpacing(q, gid, { lsb: Math.round(nl), rsb: Math.round(nr) });
    changed.push(gid);
  });
  return { project: q, problems: problems.filter((x, i, a) => a.findIndex(y => y.gid === x.gid && y.message === x.message) === i), changed, off: problems };
};

/** The links that do not work out as the letters stand now: { gid, field, message } for each of them. */
export const linksOff = (p) => resolveOnce(p).off;

/** The links worked out, and then what follows a glyph that only went along with its letter (é with a linked e). */
const resolveHere = (p, opts = {}) => {
  let res = resolveOnce(p, opts); let was = p;
  for (let n = 0; n < 3 && res.changed.length; n++) { // (a few rounds: links could go in a circle through such glyphs)
    const own = new Set(res.last || res.changed); const along = res.project.glyphs.flatMap((g, i) => (g !== was.glyphs[i] && !own.has(i) ? [i] : [])); if (!along.length) break;
    const more = resolveOnce(res.project, { ...opts, only: along }); if (!more.changed.length) break;
    was = res.project; res = { project: more.project, problems: res.problems, changed: [...new Set([...res.changed, ...more.changed])], last: more.changed };
  }
  return { project: res.project, problems: res.problems, changed: res.changed };
};

/** The links worked out in another master, by the drawings there, and put into it. */
const resolveThere = (p, name, opts) => {
  // a letter that is not drawn there goes on being the main one's: a copy of it would stay behind when that is changed
  const bare = p.glyphs.flatMap((g, i) => (g.contours?.length && !g.meta?.masters?.[name] ? [i] : [])); if (bare.length) opts = { ...opts, keep: [...(opts?.keep || []), ...bare] };
  const there = masterProjects(p)[mastersOf(p).all.findIndex(m => m.name === name)]; const res = resolveHere(there, opts); const keep = new Set(opts?.keep); if (!res.changed.length) return { ...res, project: p };
  const moved = (g, was) => g.components?.some((c, k) => c.dx !== was.components[k].dx || c.dy !== was.components[k].dy); // (parts that stay go on standing as in the main master)
  const project = res.project.glyphs.reduce((q, g, i) => (g === there.glyphs[i] || keep.has(i) ? q : setMasterGlyph(q, i, name, { contours: g.contours, advance: g.advance, ...(moved(g, there.glyphs[i]) && { parts: g.components }) })), p);
  return { ...res, project };
};
/** Work out every link in the project, in each of its masters by the sides the letters have there. Options and result as above. */
export const resolveMetrics = (p, opts = {}) => {
  const main = resolveHere(p, opts); const changed = new Set(main.changed); if (!p.glyphs.some(hasLinks)) return main;
  const project = mastersOf(p).masters.reduce((q, { name }) => { const res = resolveThere(q, name, opts); res.changed.forEach(i => changed.add(i)); return res.project; }, main.project);
  return { ...main, project, changed: [...changed] };
};
const hasLinks = (g) => !!g.meta?.metrics && Object.values(g.meta.metrics).some(isLink);

/** Whether a glyph is drawn or spaced in another way than it was: in the main master, or in the one called `name`. */
const redrawn = (was, g, name) => {
  const main = inkChanged(was, g) || was.components !== g.components || was.advance !== g.advance; if (!name) return main;
  const a = was.meta?.masters?.[name]; const b = g.meta?.masters?.[name]; return b ? a !== b || (!b.contours.length && was.components !== g.components) || (was.meta?.layers !== g.meta?.layers && inkChanged({ ...was, contours: a.contours }, { ...g, contours: b.contours })) : !!a || main;
};
/**
 * After a change: glyphs linked to one that changed move with it, in the master it changed in. The changed glyphs themselves
 * stay as they were set (a letter must not jump while it is drawn); one that only went along with its parts was not set.
 */
export const followMetrics = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(hasLinks)) return next;
  const old = new Set(mastersOf(prev).masters.map(m => m.name));
  return [null, ...mastersOf(next).masters.map(m => m.name).filter(n => old.has(n))].reduce((q, name) => {
    const list = (p) => new Set(p.glyphs.flatMap((g, i) => (prev.glyphs[i] && prev.glyphs[i] !== g && redrawn(prev.glyphs[i], g, name) ? [i] : []))); const by = list(next); const changed = q === next ? new Set(by) : list(q); if (!changed.size) return q;
    const keep = [...by].filter((i) => { const g = next.glyphs[i]; return !(g.meta?.built && g.meta.built !== prev.glyphs[i].meta?.built) && !g.components?.some(c => by.has(c.glyph)); });
    for (let n = 0; n !== changed.size;) { n = changed.size; q.glyphs.forEach((g, i) => { if (g.components?.some(c => changed.has(c.glyph))) changed.add(i); }); }
    const opts = { only: [...changed], keep }; if (name) return resolveThere(q, name, opts).project;
    const res = resolveHere(q, opts); if (!res.changed.length) return q;
    const glyphs = res.project.glyphs.slice(); keep.forEach((i) => { glyphs[i] = next.glyphs[i]; }); return { ...res.project, glyphs };
  }, next);
};

/** What a link works out to now, for showing next to the field ("o+10 (52)"). `p`: the font as the master that is shown draws it. */
export const previewLink = (p, gid, field, text) => {
  const g = p.glyphs[gid];
  if (!g || !isLink(text)) return null;
  const tmp = { ...p, glyphs: p.glyphs.map((x, i) => (i === gid ? { ...x, meta: { ...(x.meta || {}), metrics: { [field]: text } } } : x)) };
  try {
    const { problems } = resolveHere(tmp, { only: [gid] });
    const mine = problems.find(x => x.gid === gid);
    if (mine) return { error: mine.message };
    // read the value straight from a fresh evaluation
    const r = resolveHere(tmp, { only: [gid] }).project;
    const b = inkBounds(r, gid);
    const adv = r.glyphs[gid].advance;
    const v = field === 'l' ? (b ? b.xMin : 0) : field === 'r' ? (b ? adv - b.xMax : adv) : adv;
    return { value: Math.round(v) };
  } catch (err) {
    return { error: err.message };
  }
};
