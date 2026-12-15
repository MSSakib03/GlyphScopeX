// Split a line of text into runs of one script each, so every run can be shaped with the
// right HarfBuzz shaper ("A বাংলা" shaped as one Latin run would leave the Bengali unshaped).
// Spaces, digits and punctuation (Common / Inherited script) stay with the run around them.

const SCRIPTS = [
  ['Latin', /\p{Script=Latin}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Armenian', /\p{Script=Armenian}/u],
  ['Hebrew', /\p{Script=Hebrew}/u, true],
  ['Arabic', /\p{Script=Arabic}/u, true],
  ['Syriac', /\p{Script=Syriac}/u, true],
  ['Thaana', /\p{Script=Thaana}/u, true],
  ['Nko', /\p{Script=Nko}/u, true],
  ['Devanagari', /\p{Script=Devanagari}/u],
  ['Bengali', /\p{Script=Bengali}/u],
  ['Gurmukhi', /\p{Script=Gurmukhi}/u],
  ['Gujarati', /\p{Script=Gujarati}/u],
  ['Oriya', /\p{Script=Oriya}/u],
  ['Tamil', /\p{Script=Tamil}/u],
  ['Telugu', /\p{Script=Telugu}/u],
  ['Kannada', /\p{Script=Kannada}/u],
  ['Malayalam', /\p{Script=Malayalam}/u],
  ['Sinhala', /\p{Script=Sinhala}/u],
  ['Thai', /\p{Script=Thai}/u],
  ['Lao', /\p{Script=Lao}/u],
  ['Tibetan', /\p{Script=Tibetan}/u],
  ['Myanmar', /\p{Script=Myanmar}/u],
  ['Georgian', /\p{Script=Georgian}/u],
  ['Hangul', /\p{Script=Hangul}/u],
  ['Ethiopic', /\p{Script=Ethiopic}/u],
  ['Khmer', /\p{Script=Khmer}/u],
  ['Mongolian', /\p{Script=Mongolian}/u],
  // Chinese and Japanese mix Han with kana in one run
  ['CJK', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}]/u],
];

const scriptOf = (ch) => {
  for (const [name, re, rtl] of SCRIPTS) if (re.test(ch)) return { name, rtl: !!rtl };
  return null; // Common, Inherited or a script not listed: joins its neighbour
};

/**
 * @returns {{ text: string, start: number, rtl: boolean }[]} runs in logical order;
 *          `start` is the UTF-16 offset of the run in `text`.
 */
export const splitScriptRuns = (text) => {
  const runs = [];
  let current = null;
  let offset = 0;
  for (const ch of String(text)) {
    const script = scriptOf(ch);
    if (!current) {
      current = { text: ch, start: offset, script: script?.name ?? null, rtl: script?.rtl ?? false };
    } else if (script && current.script && script.name !== current.script) {
      runs.push(current);
      current = { text: ch, start: offset, script: script.name, rtl: script.rtl };
    } else {
      current.text += ch;
      if (script && !current.script) { current.script = script.name; current.rtl = script.rtl; }
    }
    offset += ch.length;
  }
  if (current) runs.push(current);
  return runs.map(({ text: t, start, rtl }) => ({ text: t, start, rtl }));
};
