// The tabs of the drawing window: several letters can be open at once, each in a tab of its own.
// The rules, as plain functions on the window's state ({ tabs, active, current, … }):
//
//   - A letter opened in passing (a click in the font map, "Next", a link, the step keys) goes into the glyph tab
//     in front when that tab is only a look (not kept): the look moves on to the new letter. Its title is in italics.
//   - A letter opened to stay (a double click, Ctrl or middle click, "Open in a new tab") gets a tab of its own, kept.
//   - Drawing in a tab keeps it. A kept tab never changes its letter by itself.
//   - A letter that is open already is shown in its tab, not opened twice.
//   - At most MOST letters are open: the tab used longest ago makes room for a new one.
//
// A glyph tab is a text tab ({ type: 'text', glyphWindow: true }) with the letter it shows (`gid`), whether it is
// kept (`pinned`), when it was last in front (`used`), and its own view (`view`: zoom and place), mode and line.

export const MOST = 8;
export const isGlyphTab = (t) => t?.type === 'text' && !!t.glyphWindow;

/** A glyph tab as it is when a letter is opened in it to draw: the neighbours it was lent for spacing go (`stock`: that line). */
const toDraw = (t, stock) => (t.lent || (stock !== null && t.text === stock) ? { ...t, mode: 'draw', text: '/?', lent: false } : { ...t, mode: 'draw' });

/**
 * Open a letter. Gives what changes of the window's state: { tabs, active, lastText, current }, and `closed` (the letter
 * of a tab that made room) for a word to the user; take `closed` out before it goes into the state.
 * @param ui  { tabs, active }
 * @param o  { fresh: a tab of its own, kept; stay: a tab that has the letter already keeps its mode and view (a step of the history shown there); id: the id for a new tab; now; stock: the line a letter is lent for spacing; most; fixed: how many tabs stand first for good }
 */
export const openIn = (ui, gid, { fresh = false, stay = false, id, now = Date.now(), stock = null, most = MOST, fixed = 2 } = {}) => {
  const tabs = ui.tabs; const front = tabs.find(t => t.id === ui.active);
  const has = isGlyphTab(front) && front.gid === gid ? front : tabs.find(t => isGlyphTab(t) && t.gid === gid); // (going along the line of a tab can bring a letter into it that another tab has as well)
  if (has) {
    // (opened once more while it is in front: fitted anew)
    const again = has.id === ui.active && !stay ? { activeIdx: undefined, view: null, fitAt: now } : {};
    return { current: gid, active: has.id, lastText: has.id, closed: null, tabs: tabs.map(t => (t === has ? { ...(stay ? t : toDraw(t, stock)), ...again, pinned: !!t.pinned || fresh, used: now } : t)) };
  }
  const look = fresh ? null : (isGlyphTab(front) && !front.pinned ? front : tabs.find(t => isGlyphTab(t) && !t.pinned)) || null;
  if (look) return { current: gid, active: look.id, lastText: look.id, closed: null, tabs: tabs.map(t => (t === look ? { ...toDraw(t, stock), gid, pinned: false, used: now, activeIdx: undefined, view: null, fitAt: now } : t)) };
  const made = { id, type: 'text', text: '/?', mode: 'draw', glyphWindow: true, gid, pinned: fresh, used: now };
  // beside the glyph tab in front; else after the last glyph tab; else right after the tabs that stand first
  const lastGlyph = tabs.reduce((at, t, i) => (isGlyphTab(t) ? i : at), -1);
  const at = isGlyphTab(front) ? tabs.indexOf(front) + 1 : lastGlyph >= 0 ? lastGlyph + 1 : Math.min(fixed, tabs.length);
  let next = [...tabs.slice(0, at), made, ...tabs.slice(at)]; let closed = null;
  const open = next.filter(isGlyphTab);
  if (open.length > most) { const old = open.filter(t => t !== made).sort((a, b) => (a.pinned ? 1 : 0) - (b.pinned ? 1 : 0) || (a.used || 0) - (b.used || 0))[0]; next = next.filter(t => t !== old); closed = old.gid ?? null; }
  return { current: gid, active: id, lastText: id, closed, tabs: next };
};

/** Bring a tab to the front. A glyph tab brings its letter with it. */
export const activate = (ui, id, now = Date.now()) => {
  const t = ui.tabs.find(x => x.id === id); if (!t) return {};
  return isGlyphTab(t) ? { active: id, current: t.gid ?? ui.current, tabs: ui.tabs.map(x => (x === t ? { ...x, used: now } : x)) } : { active: id };
};

/** Close a tab (not one of `fixed`, the ids that stay). The tab before it comes to the front. */
export const closeIn = (ui, id, fixed = [], now = Date.now()) => {
  const at = ui.tabs.findIndex(x => x.id === id); if (at < 0 || fixed.includes(id)) return {};
  const tabs = ui.tabs.filter(x => x.id !== id); if (ui.active !== id) return { tabs };
  return { tabs, ...activate({ ...ui, tabs }, tabs[Math.max(0, at - 1)].id, now) };
};

/** Close every glyph tab but one. */
export const closeOthers = (ui, id) => { const tabs = ui.tabs.filter(t => !isGlyphTab(t) || t.id === id); return { tabs, ...(tabs.some(t => t.id === ui.active) ? {} : activate({ ...ui, tabs }, id)) }; };

/** Keep a tab: it is no longer a look that the next letter takes over. The same state when nothing changes. */
export const pin = (ui, id) => { const t = ui.tabs.find(x => x.id === id); return !isGlyphTab(t) || t.pinned ? ui : { ...ui, tabs: ui.tabs.map(x => (x === t ? { ...x, pinned: true } : x)) }; };

/**
 * Move a tab to where another stands (dragging it there). The tabs that stand first for good (`fixed` of them) neither move nor make room.
 * @returns the tabs in their new order (the same list when nothing moves)
 */
export const moveTab = (tabs, id, toId, fixed = 2) => {
  const from = tabs.findIndex(t => t.id === id); const to = tabs.findIndex(t => t.id === toId);
  if (from < fixed || to < fixed || from === to || from < 0 || to < 0) return tabs;
  const next = tabs.filter((_, i) => i !== from); next.splice(to, 0, tabs[from]); return next;
};

/** The tab one step on (by 1) or back (by -1) from the one in front, round the ends. */
export const cycle = (ui, by) => { const at = ui.tabs.findIndex(t => t.id === ui.active); const n = ui.tabs.length; return n ? ui.tabs[(((at < 0 ? 0 : at) + by) % n + n) % n].id : null; };

/** The letter in view: a glyph tab in front shows its own, any other page the one chosen last. */
export const currentOf = (ui) => { const t = ui.tabs.find(x => x.id === ui.active); return isGlyphTab(t) && t.gid !== undefined && t.gid !== null ? t.gid : ui.current; };

/** Choose a letter where one is (the line of a tab, a step back in the history of one tab): a glyph tab in front goes with it. */
export const setCurrentIn = (ui, gid) => {
  const t = ui.tabs.find(x => x.id === ui.active);
  return isGlyphTab(t) && gid !== null && gid !== undefined && t.gid !== gid ? { current: gid, tabs: ui.tabs.map(x => (x === t ? { ...x, gid } : x)) } : { current: gid };
};

// --- kept on this device, for each project ----------------------------------------------------------------

const KEPT = ['turn', 'id', 'type', 'text', 'mode', 'glyphWindow', 'gid', 'pinned', 'used', 'lent', 'features', 'vertical', 'page', 'group', 'script', 'showText', 'fitWhole'];
const round = (v) => Math.round(v * 1000) / 1000;
/**
 * What is written down of the open tabs, so that they are there again after a reload: which tabs, their lines of text,
 * the letter of each glyph tab (with its name, for a font whose glyphs have changed since) and its view.
 * @param glyphs  the project's glyphs
 */
export const packTabs = (ui, glyphs) => ({
  active: ui.active, current: ui.current ?? null, tool: ui.tool, ...(ui.lastDraw && { lastDraw: ui.lastDraw }), // (left on a page of another area: the tab Draw comes back to)
  tabs: ui.tabs.map((t) => {
    const out = {}; KEPT.forEach((k) => { if (t[k] !== undefined) out[k] = t[k]; });
    if (isGlyphTab(t) && glyphs[t.gid]) out.name = glyphs[t.gid].name;
    if (t.view && [t.view.s, t.view.ox, t.view.oy].every(Number.isFinite)) out.view = { s: round(t.view.s), ox: round(t.view.ox), oy: round(t.view.oy) };
    return out;
  }),
});

/**
 * The tabs as they were written down, made to fit the project as it is now. Null when there is nothing to use.
 * @param kept  what `packTabs` gave
 * @param o  { glyphs, fixed: the tabs that always stand first ([{ id, type, … }]), pages: the types of page that may be open, tools: ids }
 * @returns {{ tabs, active, current, tool? } | null}
 */
export const restoreTabs = (kept, { glyphs, fixed = [], pages = [], tools = [] }) => {
  if (!kept || typeof kept !== 'object' || !Array.isArray(kept.tabs)) return null;
  const live = (gid) => Number.isInteger(gid) && !!glyphs[gid] && !glyphs[gid].removed;
  // the same letter: by its place in the font, or where a glyph of that name is now
  const letterOf = (t) => (live(t.gid) && (!t.name || glyphs[t.gid].name === t.name) ? t.gid : glyphs.findIndex(g => g && !g.removed && g.name === t.name && !!t.name));
  // (two tabs can have come to the same letter: the one in front stays)
  const ahead = kept.tabs.find(t => t?.id === kept.active && t.type === 'text' && t.glyphWindow && typeof t.text === 'string'); const inFront = ahead ? letterOf(ahead) : -1;
  const seen = new Set(fixed.map(f => f.id)); const seenGlyph = new Set(); const rest = [];
  kept.tabs.forEach((t) => {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || seen.has(t.id)) return;
    if (t.type === 'text') {
      if (typeof t.text !== 'string') return;
      const tab = {}; KEPT.forEach((k) => { if (t[k] !== undefined) tab[k] = t[k]; });
      if (!['draw', 'space', 'kern'].includes(tab.mode)) tab.mode = 'draw';
      if (t.glyphWindow) {
        const gid = letterOf(t);
        if (!live(gid) || seenGlyph.has(gid) || (gid === inFront && t.id !== kept.active)) return;
        tab.gid = gid; tab.pinned = !!t.pinned; seenGlyph.add(gid);
      } else { delete tab.gid; delete tab.pinned; }
      if (t.view && [t.view.s, t.view.ox, t.view.oy].every(Number.isFinite) && t.view.s > 0) tab.view = { s: t.view.s, ox: t.view.ox, oy: t.view.oy };
      seen.add(t.id); rest.push(tab); return;
    }
    if (!pages.includes(t.type) || rest.some(x => x.type === t.type)) return;
    const tab = {}; KEPT.forEach((k) => { if (t[k] !== undefined && !['gid', 'pinned', 'glyphWindow', 'mode', 'lent'].includes(k)) tab[k] = t[k]; });
    seen.add(t.id); rest.push(tab);
  });
  const tabs = [...fixed, ...rest];
  const active = tabs.some(t => t.id === kept.active) ? kept.active : (fixed[fixed.length - 1] || tabs[0])?.id;
  const front = tabs.find(t => t.id === active);
  const current = isGlyphTab(front) ? front.gid : live(kept.current) ? kept.current : null;
  return { tabs, active, current, ...(tabs.some(t => t.id === kept.lastDraw) ? { lastDraw: kept.lastDraw } : {}), ...(tools.includes(kept.tool) ? { tool: kept.tool } : {}) };
};

/** The name the tabs of every project are kept under on this device, and the list with one project's tabs put in (the `most` used last stay). */
export const TABS_PREF = 'gsx-studio-tabs';
export const keepIn = (all, key, packed, now = Date.now(), most = 24) => {
  const next = { ...(all && typeof all === 'object' ? all : {}), [key]: { ...packed, at: now } };
  return Object.fromEntries(Object.keys(next).sort((a, b) => (next[b]?.at || 0) - (next[a]?.at || 0)).slice(0, most).map(k => [k, next[k]]));
};

// --- undo and the letter in view --------------------------------------------------------------------------

/**
 * What Undo (or Redo) does when asked for on a drawing: the font has one history, and its last step may be in
 * another letter than the one in view.
 * @param step  the step that would be taken back ({ label, sel: { current } }) or undefined
 * @param o  { current: the letter in view, drawing: whether a drawing is in view, asked: the step this was asked for a moment ago (and said) }
 * @returns 'none' | 'do' | 'say' (say where the step is, and do nothing yet) | 'go' (asked twice: do it, and show that letter)
 */
export const undoGate = (step, { current = null, drawing = false, asked = null } = {}) => {
  if (!step) return 'none';
  const where = step.sel?.current;
  if (!drawing || where === null || where === undefined || current === null || where === current) return 'do';
  return asked === step ? 'go' : 'say';
};
