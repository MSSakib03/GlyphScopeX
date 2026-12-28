// Nastaliq: the last pass over the dots of a word (nastaliq.js moves them pair by pair before it). Letters step down over each other, so
// a dot can also come too near a letter two or three places away, and one that was moved for its next letter can meet the one before.
// The pass goes from the first letter to the last. Each letter with dots sets them free of all letters within reach, before and after,
// and of the dots of the letters before it, which have their place by then. Only what is still too near is moved.

const REACH = 3; // letters after it

const inIn = (x, y, lines) => { let n = false; lines.forEach((l) => { for (let i = 0, k = l.length - 1; i < l.length; k = i++) if ((l[i].y > y) !== (l[k].y > y) && x < ((l[k].x - l[i].x) * (y - l[i].y)) / (l[k].y - l[i].y) + l[i].x) n = !n; }); return n; };
const far2 = (px, py, ax, ay, bx, by) => { const dx = bx - ax; const dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))); return (ax + dx * t - px) ** 2 + (ay + dy * t - py) ** 2; };
/** Whether a dot is nearer than `least` to a piece moved by (dx, dy). Asked very often, so only the edges near the dot are measured. */
const tooNear = (dot, piece, dx, dy, least) => {
  const a = dot.box; const b = piece.box; if (!a || !b) return false; const x0 = a.xMin - least - dx; const x1 = a.xMax + least - dx; const y0 = a.yMin - least - dy; const y1 = a.yMax + least - dy; if (b.xMin > x1 || b.xMax < x0 || b.yMin > y1 || b.yMax < y0) return false; const lim = least * least;
  for (const l of piece.lines) for (let i = 0, k = l.length - 1; i < l.length; k = i++) {
    const p = l[k]; const q = l[i]; if ((p.x < x0 && q.x < x0) || (p.x > x1 && q.x > x1) || (p.y < y0 && q.y < y0) || (p.y > y1 && q.y > y1)) continue; const px = p.x + dx; const py = p.y + dy; const qx = q.x + dx; const qy = q.y + dy;
    for (const m of dot.lines) for (let j = 0, h = m.length - 1; j < m.length; h = j++) if (far2(m[j].x, m[j].y, px, py, qx, qy) < lim || far2(qx, qy, m[h].x, m[h].y, m[j].x, m[j].y) < lim) return true;
  }
  return dot.lines.some(l => inIn(l[0].x - dx, l[0].y - dy, piece.lines)) || piece.lines.some(l => inIn(l[0].x + dx, l[0].y + dy, dot.lines));
};

/**
 * @param o.forms   the joining forms: [{ gid, name, form, P: pieces, entry, exit }]
 * @param o.meets   (a, b) → whether form b can follow form a
 * @param o.ahead, o.behind   what the passes before did: Map name → Map(neighbour as it stands then → { x, y })
 * @param o.white, o.unit, o.steps, o.past, o.between, o.shifted   as nastaliq.js has them
 * @param o.nameOf  (form, x, y) → the name of the form with its dots moved, which makes it one of the font's
 * @returns {{ cases: { from: string[], to: string[], of: string[], before: string[][], next: string[][] }[], left: { a, b }[] }}  before, next: from the letter outwards
 */
export const spreadDots = ({ forms, meets, ahead, behind, white, unit, steps, past, between, shifted, nameOf }) => {
  const all = [[0, 0], ...steps]; const free = white - 0.5; const states = new Map(); const found = new Map(); const left = new Map(); const made = new Set(); let fresh = [];
  const boxOf = (l) => l.reduce((a, { box: b }) => (b ? { xMin: Math.min(a.xMin, b.xMin), xMax: Math.max(a.xMax, b.xMax), yMin: Math.min(a.yMin, b.yMin), yMax: Math.max(a.yMax, b.yMax) } : a), { xMin: Infinity, xMax: -Infinity, yMin: Infinity, yMax: -Infinity });
  const apart = (a, b, dx, dy) => a.xMin - b.xMax - dx >= white || b.xMin + dx - a.xMax >= white || a.yMin - b.yMax - dy >= white || b.yMin + dy - a.yMax >= white;
  // a form with its dots at a step
  const state = (f, x = 0, y = 0) => {
    if (!states.has(f)) states.set(f, new Map()); const m = states.get(f); const key = `${x},${y}`; if (m.has(key)) return m.get(key);
    const dy = Math.round(y * unit * (f.P.above ? 1 : -1)); const dots = x || y ? f.P.dots.map(d => shifted(d, Math.round(x * unit), dy)) : f.P.dots; const s = { f, x, y, dots, box: dots.length ? boxOf(dots) : null, whole: boxOf([f.P.body, ...dots]) }; m.set(key, s); return s;
  };
  const name = s => (s.name ||= nameOf(s.f, s.x, s.y)); const sets = new Map(); const setKey = (l) => { if (!sets.has(l)) sets.set(l, l.map(name).join(' ')); return sets.get(l); };
  // whether the dots of `s` come too near a letter at (dx, dy) from it; `dots`: near its dots as well
  const measured = (s, { t, dx, dy, dots }, least) => !apart(s.box, dots ? t.whole : t.f.P.body.box, dx, dy) && s.dots.some(d => tooNear(d, t.f.P.body, dx, dy, least) || (dots && t.dots.some(e => tooNear(d, e, dx, dy, least))));
  const clash = (s, o, least = white - 1) => { const k = least === free ? 'near' : 'hit'; const m = (o[k] ||= new Map()); if (!m.has(s)) m.set(s, measured(s, o, least)); return m.get(s); };
  const own = new Map(); const ownWhite = (f) => { if (!own.has(f)) own.set(f, Math.min(white, ...f.P.dots.map(d => between(d, f.P.body, 0, 0, white)))); return own.get(f); };
  // the least step that sets a letter free of all of these
  const place = (f, others) => {
    const works = ([x, y]) => { const s = state(f, x, y); return (s.clear ??= !(x || y) || !s.dots.some(d => tooNear(d, f.P.body, 0, 0, ownWhite(f) - 0.5))) && !others.some(o => clash(s, o, free)); };
    const at = all.find(works) || (f.P.above ? null : past.find(works)); return at ? state(f, at[0], at[1]) : null;
  };

  const dotted = forms.filter(f => f.P.dots.length); const firsts = forms.filter(f => f.form !== 'fina' && f.exit); const lasts = forms.filter(f => f.form !== 'init' && f.entry); const middles = firsts.filter(f => f.form === 'medi' && f.entry);
  // how each form can stand when this pass begins, and beside a certain neighbour
  const moved = (map, a) => [...(map.get(a.name)?.values() || [])].map(m => state(a, m.x, m.y)); const start = new Map(forms.map(f => [f, [...new Set([state(f), ...moved(ahead, f), ...moved(behind, f)])]]));
  const before = (a, b) => { const m = ahead.get(a.name)?.get(b.name); return m ? [state(a, m.x, m.y)] : [...new Set([state(a), ...moved(behind, a)])]; }; // a, when b follows
  const after = (b, sa) => { const m = behind.get(b.name)?.get(name(sa)); return [...new Set([m ? state(b, m.x, m.y) : state(b), ...moved(ahead, b)])]; }; // b, when a stands so
  // middle letters of one shape step alike and count once: { m: one of them, list, states: all ways they can stand }
  const kinds = new Map(); middles.forEach((m) => { const b = m.P.body.box; const k = [m.exit[0] - m.entry[0], m.exit[1] - m.entry[1], b.xMin - m.entry[0], b.xMax - m.entry[0], b.yMin - m.entry[1], b.yMax - m.entry[1], m.group].map(q => q ?? '').join(' '); if (!kinds.has(k)) kinds.set(k, { m, list: [], states: null, vx: m.exit[0] - m.entry[0], vy: m.exit[1] - m.entry[1] }); kinds.get(k).list.push(m); });
  const ways = [[], [{ vx: 0, vy: 0, via: [] }]]; for (let n = 2; n <= REACH; n++) ways.push(ways[n - 1].flatMap(w => [...kinds.values()].filter(c => !w.via.length || w.via[w.via.length - 1].list.some(x => c.list.some(y => meets(x, y)))).map(c => ({ vx: w.vx + c.vx, vy: w.vy + c.vy, via: [...w.via, c] }))));
  const ends = new Map(); lasts.forEach((c) => { const b = c.P.body.box; const k = [c.form, b.xMin - c.entry[0], b.xMax - c.entry[0], b.yMin - c.entry[1], b.yMax - c.entry[1]].join(' '); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(c); });
  const span = ways.map(l => l.reduce((a, w) => [Math.min(a[0], w.vx), Math.max(a[1], w.vx), Math.min(a[2], w.vy), Math.max(a[3], w.vy)], [Infinity, -Infinity, Infinity, -Infinity]));
  const follows = (a, via, l1) => { const l = [[a], ...via.map(k => k.list), l1]; return l.every((x, i) => !i || l[i - 1].some(q => x.some(z => meets(q, z)))); };
  /** The least white a letter has from these. */
  const room = (s, list) => Math.min(white, ...list.flatMap(({ t, dx, dy, dots }) => s.dots.flatMap(d => [t.f.P.body, ...(dots ? t.dots : [])].map(q => between(d, q, dx, dy, white)))));
  const put = (s, to, back, fore) => {
    const id = `${name(s)}|${back.map(setKey).join('/')}|${fore.map(setKey).join('/')}`; if (found.has(id)) return; found.set(id, { s, to, back, fore }); if (to !== s && !made.has(to)) { made.add(to); fresh.push(to); }
  };
  const miss = (a, b) => left.set(`${a.f.name} ${b.f.name}`, { a: a.f.name, b: b.f.name });
  // `offs`: what it has to clear; `others`: what may stand there besides, { o, at: the surroundings it makes of these }
  const mend = (s, offs, back, fore, others) => {
    const to = place(s.f, offs); if (!to) { miss(s, offs[offs.length - 1].t); return; }
    // one step that suits whatever stands beside it, if there is one not much longer
    const beside = others.filter(x => !x.c || x.now.includes(s)); const cost = q => Math.abs(q.x) * 1.25 + q.y; let one = to; const more = [];
    for (let k = 0; k < 5 && one; k++) { const bad = beside.filter(x => clash(one, x.o)); if (!bad.length) break; more.push(...bad.map(x => x.o)); one = k < 4 ? place(s.f, [...offs, ...more]) : null; } if (one && cost(one) <= cost(to) + 3) { put(s, one, back, fore); return; }
    // else one for each, and where no place clears both, the better of the two
    beside.forEach((x) => {
      if (!clash(to, x.o)) return; const both = [...offs, x.o]; let at = place(s.f, both); if (!at) { miss(s, x.o.t); at = room(s, both) >= room(to, both) ? s : to; }
      const [b2, f2] = x.at(back, fore); put(s, at, b2, f2);
    });
    put(s, to, back, fore);
  };
  const nextTo = b => (b.form === 'fina' || !b.exit ? [] : lasts.filter(c => meets(b, c)).map(c => ({ c, now: before(b, c), o: { t: state(c), dx: b.exit[0] - c.entry[0], dy: b.exit[1] - c.entry[1] }, at: (x, y) => [x, [start.get(c), ...y.slice(1)]] })));
  const prevTo = b => (b.form === 'init' || !b.entry ? [] : firsts.filter(a => meets(a, b)).flatMap(a => start.get(a).map(t => ({ o: { t, dx: b.entry[0] - a.exit[0], dy: b.entry[1] - a.exit[1], dots: true }, at: (x, y) => [[[t], ...x.slice(1)], y] }))));

  // letters after it: only what is drawn of them counts, their dots come later
  dotted.filter(b => b.form !== 'fina' && b.exit).forEach((b) => {
    const from = start.get(b); const box = boxOf(from.map(s => ({ box: s.box }))); let sides = null;
    ends.forEach((list) => { const [c] = list; for (let n = 1; n <= REACH; n++) {
      const e = c.P.body.box; const bx = b.exit[0] - c.entry[0]; const by = b.exit[1] - c.entry[1]; const [x0, x1, y0, y1] = span[n]; if (e.xMin + bx + x0 > box.xMax + white || e.xMax + bx + x1 < box.xMin - white || e.yMin + by + y0 > box.yMax + white || e.yMax + by + y1 < box.yMin - white) continue; // (no way of this length comes near)
      ways[n].forEach((w) => {
      const o = { t: state(c), dx: b.exit[0] + w.vx - c.entry[0], dy: b.exit[1] + w.vy - c.entry[1] }; if (apart(box, c.P.body.box, o.dx, o.dy) || !follows(b, w.via, list)) return; const hit = from.filter(s => clash(s, o)); if (!hit.length) return;
      let x = b.exit[0]; let y = b.exit[1]; const mid = w.via.map(({ m, vx, vy }) => { const q = { t: state(m), dx: x - m.entry[0], dy: y - m.entry[1] }; x += vx; y += vy; return q; }); const near = w.via[0]?.list || list;
      hit.filter(s => near.some(m => meets(b, m) && before(b, m).includes(s))).forEach((s) => { sides ||= prevTo(b); mend(s, [...mid, o], [], [...w.via.map(k => (k.states ||= k.list.flatMap(m => start.get(m)))), (list.states ||= list.flatMap(m => start.get(m)))], sides); });
      });
    } });
  });
  // letters before it, with their dots, each as this pass leaves it: one that is moved here is looked at again
  const seconds = dotted.filter(b => b.form !== 'init' && b.entry).map(b => ({ b, box: boxOf(start.get(b).map(s => ({ box: s.box }))), sides: null })); fresh = [...firsts.flatMap(a => start.get(a)).map(t => [t, true]), ...[...made].map(t => [t, false])]; 
  for (let i = 0; i < fresh.length; i++) {
    const [t, first] = Array.isArray(fresh[i]) ? fresh[i] : [fresh[i], false]; const a = t.f; if (a.form === 'fina' || !a.exit) continue; // (first: as the passes before left it)
    seconds.forEach((q) => {
      const { b, box } = q; const next = () => (q.sides ||= nextTo(b)); const o = { t, dx: b.entry[0] - a.exit[0], dy: b.entry[1] - a.exit[1], dots: true };
      if (!apart(box, t.whole, o.dx, o.dy) && meets(a, b) && (!first || before(a, b).includes(t))) new Set((first ? [t] : before(a, b)).flatMap(x => after(b, x))).forEach((s) => { if (clash(s, o)) mend(s, [o], [[t]], [], next()); }); // (a letter the passes before left like this stands so only before some letters)
    });
  }

  // the same step in like surroundings is one case; the longer surroundings are asked first
  let cases = [...found.values()].map(({ s, to, back, fore }, id) => ({ id, from: [name(s)], to: [name(to)], of: [s.f.name], before: back.map(l => l.map(name)), next: fore.map(l => l.map(name)) })); const text = (l) => [...new Set(l)].sort().join(' ');
  const joinOn = (keyOf, add) => { const by = new Map(); cases.forEach((c) => { const k = keyOf(c); if (by.has(k)) add(by.get(k), c); else by.set(k, c); }); cases = [...by.values()]; };
  const parts = (c) => [...c.before.map((l, i) => ['before', i, l]), ...c.next.map((l, i) => ['next', i, l])];
  for (let i = 0; i < REACH; i++) ['before', 'next'].forEach(side => joinOn(c => [c.from, c.to, c.before.length, c.next.length, c[side].length > i ? '' : c.id, ...parts(c).filter(([k, n]) => k !== side || n !== i).map(([k, n, l]) => `${k}${n}${text(l)}`)].join('|'), (a, c) => { a[side][i] = [...new Set([...a[side][i], ...c[side][i]])]; }));
  joinOn(c => parts(c).map(([k, n, l]) => `${k}${n}${text(l)}`).join('|'), (a, c) => { const i = a.from.indexOf(c.from[0]); if (i < 0) { a.from.push(...c.from); a.to.push(...c.to); a.of.push(...c.of); } });
  cases.sort((a, b) => b.before.length + b.next.length - a.before.length - a.next.length);
  cases.forEach(c => delete c.id);
  return { cases, left: [...left.values()] };
};
