// Whether two projects say the same. A command that puts in what is there already builds new objects around the same values:
// that is no change, and must neither be a step nor throw away what could be redone.

const same = (a, b) => {
  if (a === b || (a !== a && b !== b)) return true; if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const proto = Object.getPrototypeOf(a); if (proto !== Object.getPrototypeOf(b)) return false;
  if (Array.isArray(a) || ArrayBuffer.isView(a)) { const n = a.length; if (n === undefined || n !== b.length) return false; for (let i = 0; i < n; i++) if (!same(a[i], b[i])) return false; return true; }
  if (a instanceof Map) { if (a.size !== b.size) return false; for (const [k, v] of a) if (!b.has(k) || !same(v, b.get(k))) return false; return true; }
  if (a instanceof Set) { if (a.size !== b.size) return false; for (const v of a) if (!b.has(v)) return false; return true; }
  if (proto !== Object.prototype && proto !== null) return false; // (a kind of thing not known here: taken as changed)
  for (const k in a) if (!same(a[k], b[k])) return false; // a missing value and one that is undefined are the same
  for (const k in b) if (!(k in a) && b[k] !== undefined) return false;
  return true;
};
/** Whether `b` says the same as `a`. What the two share is passed over, and the first difference ends it, so it is quick after a real change. */
export const sameProject = same;
