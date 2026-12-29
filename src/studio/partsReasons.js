/** The accented letters that wait, together by what they wait for: [{ lacks: [{ cp, gid }], letters: [{ cp, gid }], why }], the most first. */
export const byReason = (waits) => {
  const out = new Map();
  waits.forEach((w) => { const key = w.why || w.lacks.map(l => l.cp).join(); if (!out.has(key)) out.set(key, { lacks: w.lacks, why: w.why || null, letters: [] }); out.get(key).letters.push(w); });
  return [...out.values()].sort((a, b) => b.letters.length - a.letters.length);
};
