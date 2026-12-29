// The scales of the sliders in the options bar.

/** The least and the most a brush (or the eraser) can be wide in a font of this em: the same for the field, the slider and the keys [ and ]. */
export const widthRange = (upm) => ({ least: 2, most: Math.round((upm || 1000) * 0.5) });
export const inWidths = (v, upm, least = 2) => Math.max(least, Math.min(widthRange(upm).most, Math.round(v)));

const PLACES = 200; // a slider of 200 places: thin widths a unit apart, wide ones a few units
/** The place of a width on the slider, 0 to 200. */
export const atWidth = (w, least, most) => Math.round(PLACES * Math.sqrt(Math.max(0, Math.min(1, (w - least) / (most - least || 1)))));
/** The width at a place of the slider. */
export const toWidth = (place, least, most) => Math.round(least + (most - least) * (Math.max(0, Math.min(PLACES, place)) / PLACES) ** 2);
/**
 * The width an arrow key on that slider gives: one unit more or less; null for another key. (Left to the slider a key goes to the
 * next place, and two places of a thin width are the same width: it would stand still there.)
 */
export const widthByKey = (key, w, least, most) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[key]; return by ? Math.max(least, Math.min(Math.max(most, w), Math.round(w) + by)) : null; };

/** The curl an arrow key gives a part that has none: the first one there is, for nearer to the middle the slider catches on none. */
export const curlByKey = (key) => ({ ArrowRight: 6, ArrowUp: 6, ArrowLeft: -6, ArrowDown: -6 }[key] || 0);

/** How much of the hand's shake is taken out, in words: 0 to 10. */
export const STEADY_WORDS = [[0, 'Off'], [2, 'A little'], [4, 'Some'], [7, 'Much'], [10, 'Most']];
export const steadyWord = (v) => STEADY_WORDS.find(([to]) => v <= to)?.[1] || 'Most';
