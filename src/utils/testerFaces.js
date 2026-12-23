// The Type Tester's FontFaces in document.fonts, kept here so that they can be let go when a
// font is removed, also while the Type Tester isn't open (each face holds a copy of the font).

/** What a font's faces and caches are kept under: its id, and another key once a newer version has taken its place. */
export const faceId = (f) => (f.rev ? `${f.id}-${f.rev}` : f.id);

/** Font id → promise of its FontFace. */
export const registeredFaces = new Map();
/** Font id → { shown: { key, family, face } | null, pending: { key, promise } | null }: static instance copies. */
export const instanceFaces = new Map();

/** Font id → what the tester worked out for it: placed lines, outlines, wrapped rows, characters it can draw. */
const caches = new Map();
export const cacheFor = (id) => {
  if (!caches.has(id)) caches.set(id, { lines: new Map(), paths: new Map(), rows: new Map(), chars: new Map() });
  return caches.get(id);
};
/** The value kept under `key`, or a new one from `make`; past the limit the oldest one goes. */
export const cached = (map, key, make, limit) => {
  if (map.has(key)) return map.get(key);
  const value = make();
  if (map.size >= limit) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
};

export const dropInstance = (id) => {
  const e = instanceFaces.get(id);
  if (!e) return;
  instanceFaces.delete(id);
  if (e.shown) document.fonts.delete(e.shown.face);
};

/** Take the faces of fonts that are no longer open out of document.fonts. */
export const forgetClosedFonts = (openIds) => {
  const live = new Set(openIds);
  [...registeredFaces.keys()].filter(id => !live.has(id)).forEach(id => {
    const pending = registeredFaces.get(id);
    registeredFaces.delete(id);
    pending.then(face => document.fonts.delete(face)).catch(() => {});
  });
  [...instanceFaces.keys()].filter(id => !live.has(id)).forEach(dropInstance);
  [...caches.keys()].filter(id => !live.has(id)).forEach(id => caches.delete(id));
};
