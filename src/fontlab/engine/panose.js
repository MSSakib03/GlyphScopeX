// PANOSE digits the font itself shows (FontForge's "default" PANOSE): the weight from its
// weight class, and monospaced when every ASCII character drawn has the same width.

/** @returns {number[]} ten PANOSE digits; digits the font doesn't show are kept */
export const guessPanose = (p) => {
  const pan = [...(p.os2.panose || new Array(10).fill(0))];
  if (!pan[0]) pan[0] = 2;
  if (pan[0] !== 2) return pan;
  const w = p.os2.usWeightClass || 400;
  pan[2] = Math.max(2, Math.min(11, Math.round(w / 100) + 1)); // 100 very light … 400 book … 700 bold … 900 black
  const ascii = p.glyphs.filter(g => !g.removed && (g.contours?.length || g.components?.length) && g.unicodes.some(cp => cp > 0x20 && cp < 0x7F));
  const widths = new Set(ascii.map(g => g.advance));
  // one width says something only once a few letters are drawn, a narrow one among them
  if (widths.size > 1) { if (pan[3] === 9) pan[3] = 0; } else if (ascii.length > 3 && ascii.some(g => g.unicodes.some(cp => 'iIjl'.includes(String.fromCodePoint(cp))))) pan[3] = 9;
  return pan;
};
