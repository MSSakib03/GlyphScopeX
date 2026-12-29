/** Which panels stand open when the Studio is first opened in a window of w by h; what one has set oneself (`v`) goes before it.
 *  On a laptop the letter has the room: the font map and the preview start folded there, one press away. On a phone every panel slides over the page. */
export const panelsAtStart = (v, w, h, touch = false) => ({
  preview: v.preview ?? h >= 820,
  inspector: w >= 768 && (v.inspector ?? !(touch && w < 1200)),
  map: v.map ?? w >= 1400,
});
/** Why a panel has no use on a page of this `type` (its button and its key say so), or null. `low`: a low window; `problems`: the list of problems stands where the preview would. */
export const noPanelOn = (type, { low = false, problems = false } = {}) => ({
  map: type === 'text' ? null : 'it stands beside a drawing',
  preview: low ? 'the window is too low for it' : problems ? 'close the problems first' : ['font', 'text', 'conjunct'].includes(type) ? null : 'it stands under the glyphs, a drawing or a conjunct',
  inspector: ['font', 'text'].includes(type) ? null : 'they stand beside the glyphs and a drawing',
});
