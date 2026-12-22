// Small helpers shared by the editor's components.

/** How well a text matches a search: 0 = no match; every word must appear, word starts score higher. */
export const matchScore = (text, q) => {
  const t = text.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let score = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at < 0) return 0;
    score += at === 0 || /\W/.test(t[at - 1]) ? 3 : 1;
  }
  return score;
};

/** Colour flags (FontLab and FontForge both mark glyphs with colours). */
export const FLAGS = [
  { value: '#ef4444', label: 'Red' }, { value: '#f59e0b', label: 'Amber' }, { value: '#22c55e', label: 'Green' },
  { value: '#3b82f6', label: 'Blue' }, { value: '#a855f7', label: 'Purple' }, { value: '#6b7280', label: 'Grey' },
];
