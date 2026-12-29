// Pictures in a saved project (L26): the same photo can stand behind several letters, in two layers and in kept versions of a
// letter. In the file it is written once, under a name made from what is in it, and the places that show it hold that name.
// Files saved before this hold the pictures themselves, and open as they did.

export const MARK = '@pic:'; const LEAST = 300; const names = new Map(); // picture → its name, for the ones seen last
/** A name made from the content (two different ones cannot get the same: the store looks). */
const nameOf = (s) => {
  const had = names.get(s); if (had) return had; let a = 2166136261; let b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  const name = `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`; if (names.size > 60) names.delete(names.keys().next().value); names.set(s, name); return name;
};
/** What is to be written, with every picture once in `pictures` and its name where it stood. The same thing back when it holds none. */
export const storePictures = (data) => {
  const pictures = {}; const put = (v) => { let n = nameOf(v); while (pictures[n] !== undefined && pictures[n] !== v) n += '_'; pictures[n] = v; return MARK + n; };
  const walk = (v) => {
    if (typeof v === 'string') return v.length >= LEAST && v.startsWith('data:image') ? put(v) : v; if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) { const a = v[0]; if (typeof a === 'number' || (a && typeof a === 'object' && 'on' in a)) return v; let out = v; v.forEach((x, i) => { const y = walk(x); if (y !== x) { if (out === v) out = v.slice(); out[i] = y; } }); return out; } // (points and numbers are passed over: there are many)
    let out = v; Object.keys(v).forEach((k) => { const y = walk(v[k]); if (y !== v[k]) { if (out === v) out = { ...v }; out[k] = y; } }); return out;
  };
  const out = walk(data); return out === data ? data : { ...out, pictures };
};
/** What was read, with its pictures back in their places. */
export const withPictures = (o) => {
  const from = o?.pictures; if (!from || typeof from !== 'object') return o; const back = (v) => { if (typeof v === 'string') return v.startsWith(MARK) ? from[v.slice(MARK.length)] ?? '' : v; if (Array.isArray(v)) { if (typeof v[0] === 'number') return v; v.forEach((x, i) => { v[i] = back(x); }); return v; } if (v && typeof v === 'object') Object.keys(v).forEach((k) => { v[k] = back(v[k]); }); return v; };
  const { pictures: _, ...rest } = o; return back(rest);
};
