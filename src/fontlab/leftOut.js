// What of the kerning, marks and moves of the masters does not change with the style in a variable font (`report.layout.skipped`), in plain words.

const KINDS = [
  [/^some of the kerning/, () => 'part of the kerning (it has too many pairs)'],
  [/^kerning that moves letters up or down/, () => 'kerning that moves letters up or down (it has too many pairs)'],
  [/^mark lookup \d+, which/, () => 'the places of some marks (there are too many)'],
  [/^mark lookup/, () => 'the places of some marks on their letters'],
  [/^rules in context that only (.*) has,/, (m) => `kerning of three letters and other rules in context that only ${m[1]} has (there are too many)`],
  [/^rules in context for marks that only (.*) has/, (m) => `places of marks beside certain letters that only ${m[1]} has`],
  [/^marks that only (.*) places/, (m) => `marks that only ${m[1]} puts on letters`],
  [/^position lookup \d+, which/, () => 'some pairs that rules in context move (there are too many)'],
];
const kindOf = (text) => { for (const [is, say] of KINDS) { const m = is.exec(text); if (m) return say(m); } return 'some moves of letters or marks that rules in context make'; };
/** One phrase for all of it: "the places of some marks on their letters and …", '' when nothing was left out. */
export const leftOutWords = (skipped) => { const all = [...new Set((skipped || []).map(kindOf))]; return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0] || ''; };
/** The same as a sentence. `main`: the master they stay as. */
export const leftOutSay = (skipped, main) => { const words = leftOutWords(skipped); return words && `In the variable font these stay as in ${main} in every style, because the masters differ there: ${words}.`; };
