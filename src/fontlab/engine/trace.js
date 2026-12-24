// What HarfBuzz does to a piece of text, lookup by lookup (FontLab's and HarfBuzz's shaping
// trace): the glyphs after each lookup that changed them.

const LOOKUP_RE = /^(start|end) lookup (\d+)(?: feature '(.{4})')?/;

// one HarfBuzz font per compiled file: its copy of the file is large, and the trace runs on every key press
const fonts = new WeakMap(); // ArrayBuffer -> hb.Font
const fontOf = (hb, buffer) => { if (!fonts.has(buffer)) fonts.set(buffer, new hb.Font(new hb.Face(new hb.Blob(buffer)))); return fonts.get(buffer); };

/**
 * @param {object} hb      the harfbuzzjs API (getHarfBuzz())
 * @param {ArrayBuffer} buffer  the compiled font
 * @param {string} text
 * @param {{ features?: string, script?: string, language?: string }} opts
 * @returns {{ steps: { table: 'GSUB'|'GPOS'|null, lookup: number|null, feature: string|null, glyphs: { g: number, cl: number, dx?: number, dy?: number, ax?: number }[], changed: number[] }[], final: object[] }}
 */
export const traceShape = (hb, buffer, text, { features = '' } = {}) => {
  const font = fontOf(hb, buffer);
  const buf = new hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  const feats = features ? features.split(/[\s,]+/).filter(Boolean).map(f => hb.Feature.fromString(f)).filter(Boolean) : undefined;
  const trace = hb.shapeWithTrace(font, buf, feats, 0, hb.TracePhase?.DONT_STOP ?? 0);
  const final = buf.getGlyphInfos().map((info, i) => ({ g: info.codepoint, cl: info.cluster, ...buf.getGlyphPositions()[i] }));
  const steps = [];
  let table = null; let prev = null;
  const key = (t) => t.map(x => (table === 'GPOS' ? `${x.g}:${x.dx || 0}:${x.dy || 0}:${x.ax || 0}` : x.g)).join(',');
  trace.forEach(({ m, t, glyphs }) => {
    if (m.startsWith('start table GSUB')) table = 'GSUB';
    else if (m.startsWith('start table GPOS')) { table = 'GPOS'; prev = null; }
    if (!glyphs) return;
    if (!prev && table === 'GSUB' && m.startsWith('start table')) { steps.push({ table: null, lookup: null, feature: null, glyphs: t, changed: [] }); prev = t; return; }
    const mm = LOOKUP_RE.exec(m);
    if (!mm || mm[1] !== 'end') { if (!prev) prev = t; return; }
    if (prev && key(prev) === key(t)) return;
    // which glyphs are new: not in the step before with the same cluster (and, for GPOS, the same position)
    const id = (x) => `${x.cl}:${x.g}${table === 'GPOS' ? `:${x.dx || 0}:${x.dy || 0}:${x.ax || 0}` : ''}`;
    const left = new Map();
    (prev || []).forEach((x) => left.set(id(x), (left.get(id(x)) || 0) + 1));
    const changed = [];
    t.forEach((x, i) => { const k = id(x); if (left.get(k)) left.set(k, left.get(k) - 1); else changed.push(i); });
    steps.push({ table, lookup: Number(mm[2]), feature: mm[3] || null, glyphs: t, changed });
    prev = t;
  });
  return { steps, final };
};
