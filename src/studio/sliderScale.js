// The scales of the sliders in the options bar.

/** The least and the most a brush (or the eraser) can be wide in a font of this em: the same for the field, the slider and the keys [ and ]. */
export const widthRange = (upm) => ({ least: 2, most: Math.round((upm || 1000) * 0.5) });
export const inWidths = (v, upm, least = 2) => Math.max(least, Math.min(widthRange(upm).most, Math.round(v)));

const PLACES = 200; // a slider of 200 places: thin widths a unit apart, wide ones a few units
/** The place of a width on the slider, 0 to 200. */
export const atWidth = (w, least, most) => Math.round(PLACES * Math.sqrt(Math.max(0, Math.min(1, (w - least) / (most - least || 1)))));
/** The width at a place of the slider. */
export const toWidth = (place, least, most) => Math.round(least + (most - least) * (Math.max(0, Math.min(PLACES, place)) / PLACES) ** 2);

/** How much of the hand's shake is taken out, in words: 0 to 10. */
export const STEADY_WORDS = [[0, 'Off'], [2, 'A little'], [4, 'Some'], [7, 'Much'], [10, 'Most']];
export const steadyWord = (v) => STEADY_WORDS.find(([to]) => v <= to)?.[1] || 'Most';
