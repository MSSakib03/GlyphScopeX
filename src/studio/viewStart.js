/** Which panels stand open when the Studio is first opened in a window of w by h; what one has set oneself (`v`) goes before it.
 *  On a laptop the letter has the room: the font map, the preview and the right panel start folded there, one press away (the strip over the canvas has what the tool in hand needs). On a phone the letter has the screen: the sheet of panels opens when it is asked for, and stays as it was left (`v.sheet`). */
export const panelsAtStart = (v, w, h, touch = false) => ({
  preview: v.preview ?? h >= 820,
  inspector: w < 768 ? !!v.sheet : (v.inspector ?? (w >= 1400 && !(touch && w < 1200))),
  map: v.map ?? w >= 1400,
});
/** Why a panel has no use on a page of this `type` (its button and its key say so), or null. `low`: a low window; `problems`: the list of problems stands where the preview would; `phone` and `tiny`: a window under 768 and under 640. */
export const noPanelOn = (type, { low = false, problems = false, phone = false, tiny = false } = {}) => ({
  map: phone ? 'a phone has no room for it beside the drawing' : type === 'text' ? null : 'it stands beside a drawing',
  preview: low ? 'the window is too low for it' : tiny && type === 'text' ? 'a phone gives the drawing the room' : problems ? 'close the problems first' : ['font', 'text', 'conjunct'].includes(type) ? null : 'it stands under the glyphs, a drawing or a conjunct',
  inspector: ['font', 'text'].includes(type) ? null : 'they stand beside the glyphs and a drawing',
});
