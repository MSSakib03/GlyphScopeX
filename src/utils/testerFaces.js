// The Type Tester's FontFaces in document.fonts, kept here so that they can be let go when a
// font is removed, also while the Type Tester isn't open (each face holds a copy of the font).

/** Font id → promise of its FontFace. */
export const registeredFaces = new Map();
/** Font id → { shown: { key, family, face } | null, pending: { key, promise } | null }: static instance copies. */
export const instanceFaces = new Map();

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
};
