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

const FIELD = { l: 'lsb', r: 'rsb', w: 'width' };

/** Is a stored value a link (text) rather than nothing? */
export const isLink = (v) => typeof v === 'string' && v.trim() !== '' && !/^[-+]?\d+(\.\d+)?$/.test(v.trim());

/** The parts of a formula. `known(name)` tells n-o the glyph from n minus o. */
const tokenize = (s, known) => {
  const out = [];
  const re = /\s*(\d+(?:\.\d+)?|"[^"]*"|'[^']*'|[A-Za-z_.][\w.-]*(?:\([^)]*\))?|\||[-+*/(),]|[^\s\d"'()+\-*/|,]+)/gy;
  let m;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) throw new Error(`Can't read "${s.slice(pos)}"`);
    if (m[1] === undefined) break;
    let t = m[1];
    // "-" can be in a name: the longest name the font has, or else it is a minus
    if (/^[A-Za-z_.][\w.-]*$/.test(t) && t.includes('-') && !known(t)) {
      const cuts = [...t.matchAll(/-/g)].map(x => x.index).reverse();
      t = t.slice(0, cuts.find(c => known(t.slice(0, c))) ?? cuts[cuts.length - 1]);
    }
    out.push(t);
    pos = re.lastIndex - m[1].length + t.length;
    if (/^\s*$/.test(s.slice(pos))) break;
  }
  return out;
};

/**
 * Work out every link in the project and move glyphs to match.
 * @param {object} p project
 * @param {{ only?: number[], keep?: number[] }} [opts] only these glyphs and the ones that follow them; `keep`: stay as they are
 * @returns {{ project: object, problems: { gid: number, field: string, message: string }[], changed: number[] }}
 */
export const resolveMetrics = (p, { only = null, keep = [] } = {}) => {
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
  if (!linked.length) return { project: p, problems: [], changed: [] };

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

  const evalExpr = (gid, field, text) => {
    const t = text.trim();
    const other = field === 'l' ? 'r' : field === 'r' ? 'l' : 'w';
    if (!t.startsWith('=')) {
      // simple form: ref [op number] | "|" [op number]
      const m = t.match(/^(\||.+?)\s*(?:([-+*/])\s*(\d+(?:\.\d+)?))?$/u);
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
      const fn = tk.match(/^(lsb|rsb|width|l|r|w)\((.*)\)$/);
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
      if (visiting.has(key)) throw new Error(`Links go round in a circle through ${p.glyphs[gid].name}`);
      visiting.add(key);
      try { v = evalExpr(gid, field, m[field]); } finally { visiting.delete(key); }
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
  return { project: q, problems: problems.filter((x, i, a) => a.findIndex(y => y.gid === x.gid && y.message === x.message) === i), changed };
};

/**
 * After a change: glyphs linked to one that changed move with it. The changed glyphs themselves
 * stay as they were set (a letter must not jump while it is drawn).
 */
export const followMetrics = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(g => g.meta?.metrics && Object.values(g.meta.metrics).some(isLink))) return next;
  const changed = new Set();
  next.glyphs.forEach((g, i) => { const was = prev.glyphs[i]; if (was && was !== g && (was.contours !== g.contours || was.components !== g.components || was.advance !== g.advance)) changed.add(i); });
  if (!changed.size) return next;
  const own = [...changed];
  for (let n = 0; n !== changed.size;) { n = changed.size; next.glyphs.forEach((g, i) => { if (g.components?.some(c => changed.has(c.glyph))) changed.add(i); }); }
  const res = resolveMetrics(next, { only: [...changed], keep: own });
  if (!res.changed.length) return next;
  const glyphs = res.project.glyphs.slice(); own.forEach((i) => { glyphs[i] = next.glyphs[i]; });
  return { ...res.project, glyphs };
};

/** What a link works out to now, for showing next to the field ("o+10 (52)"). */
export const previewLink = (p, gid, field, text) => {
  const g = p.glyphs[gid];
  if (!g || !isLink(text)) return null;
  const tmp = { ...p, glyphs: p.glyphs.map((x, i) => (i === gid ? { ...x, meta: { ...(x.meta || {}), metrics: { [field]: text } } } : x)) };
  try {
    const { problems } = resolveMetrics(tmp, { only: [gid] });
    const mine = problems.find(x => x.gid === gid);
    if (mine) return { error: mine.message };
    // read the value straight from a fresh evaluation
    const r = resolveMetrics(tmp, { only: [gid] }).project;
    const b = inkBounds(r, gid);
    const adv = r.glyphs[gid].advance;
    const v = field === 'l' ? (b ? b.xMin : 0) : field === 'r' ? (b ? adv - b.xMax : adv) : adv;
    return { value: Math.round(v) };
  } catch (err) {
    return { error: err.message };
  }
};
