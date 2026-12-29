const UNSEEN = { '\u200C': 'ZWNJ', '\u200D': 'ZWJ', '\u180B': 'FVS1', '\u180C': 'FVS2', '\u180D': 'FVS3', '\u180E': 'MVS' };
/** What a key of the typing help shows: a mark stands on a dotted circle, a sign without ink has its name. */
export const faceOf = (text) => UNSEEN[text] || (/^\p{M}/u.test(text) ? `◌${text}` : text);

/** The value of a field with a letter put in where the caret is (null: one letter back), and the place of the caret after it. */
export const typedInto = (value, from, to, text) => {
  if (text !== null) return { value: value.slice(0, from) + text + value.slice(to), at: from + text.length };
  if (to > from) return { value: value.slice(0, from) + value.slice(to), at: from };
  const last = [...value.slice(0, from)].at(-1) || ''; return { value: value.slice(0, from - last.length) + value.slice(to), at: from - last.length };
};
