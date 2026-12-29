/** Which panels stand open when the Studio is first opened in a window of w by h; what one has set oneself (`v`) goes before it.
 *  On a laptop the letter has the room: the font map and the preview start folded there, one press away. On a phone every panel slides over the page. */
export const panelsAtStart = (v, w, h, touch = false) => ({
  preview: v.preview ?? h >= 820,
  inspector: w >= 768 && (v.inspector ?? !(touch && w < 1200)),
  map: v.map ?? w >= 1400,
});
