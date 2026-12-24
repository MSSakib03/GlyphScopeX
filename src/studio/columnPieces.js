// Vertical text cut into pieces: upright characters, and the turned words of scripts drawn for a line.

// Mongolian and Phags-pa are drawn for a line from left to right, which is turned as a whole: the letters go on joining
const TURNED = /((?:[\p{scx=Mongolian}\p{scx=Phags_Pa}\u200C\u200D]+\s*)+)/u;
/**
 * A line of text as pieces to set one under another, none broken: { height, turned, glyphs: [{ id, x, y, cluster }] }.
 * A turned word has its glyphs as they stand in a line, `x` along the column.
 */
export const columnPieces = (m, hb, buffer, line, { fontSize, features }) => line.split(TURNED).filter(Boolean).flatMap((run) => {
  if (TURNED.test(run)) return run.match(/\S+\s*|\s+/g).map((word) => { const { width, glyphs } = m.layoutLine(hb, buffer, word, { fontSize, features }); return { height: width, turned: true, glyphs }; });
  const { height, glyphs } = m.layoutColumn(hb, buffer, run, { fontSize, features }); const out = [];
  // between glyphs, never inside a cluster; `y` counts from the top of the piece, where each glyph hangs as far down as the first does
  const down = glyphs[0]?.y || 0;
  glyphs.forEach((g) => {
    const last = out[out.length - 1];
    if (last && last.cluster === g.cluster) last.glyphs.push({ ...g, y: g.y - last.top });
    else out.push({ cluster: g.cluster, top: g.y - down, glyphs: [{ ...g, y: down }] });
  });
  return out.map((q, i) => ({ ...q, height: (out[i + 1]?.top ?? height) - q.top }));
});
