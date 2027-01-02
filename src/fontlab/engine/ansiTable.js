// The code table a person brings for a font of 256 places: a CSV or TSV that says which letter stands at which code.
// Nothing is left out in silence: every line that can't be used comes back with its number and the reason.

/** What a Windows program of the western code page (1252) makes of the bytes 0x80 to 0x9F. The five without a character keep their own number. */
const HIGH = [0x20AC, 0x81, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8D, 0x017D, 0x8F, 0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x9D, 0x017E, 0x0178];
/** The Unicode character a program without Unicode asks a font for when its text holds this code. */
export const unicodeOfCode = (code) => (code >= 0x80 && code <= 0x9F ? HIGH[code - 0x80] : code);
/** The way back, for a code that is given as a typed character; undefined when it is none of the 256. */
export const codeOfChar = (cp) => { const at = HIGH.indexOf(cp); if (at >= 0) return 0x80 + at; if (cp >= 0xF020 && cp <= 0xF0FF) return cp - 0xF000; return cp <= 0xFF ? cp : undefined; };

/** Codes programs use themselves and never draw. */
const KEPT = { 0: 'the end of a text', 9: 'the tab', 10: 'a new line', 13: 'a new line' };
/** What may go wrong at a code although the font holds it, or null. */
export const codeWarning = (code) => {
  if (code === 32) return 'programs part words and lines here, and may not draw the letter';
  if (code === 160) return 'many programs take it for a space that does not part words, and may not draw the letter';
  if (code === 173) return 'many programs take it for a hyphen that shows only at the end of a line';
  if (code < 32 || code === 127) return 'most programs take it for a control sign and don’t draw it';
  return [0x81, 0x8D, 0x8F, 0x90, 0x9D].includes(code) ? 'Windows has no character at this code, and some programs leave it out' : null;
};

/** The text of a table file: UTF-8, or UTF-16 as spreadsheets save “Unicode text”. `guessed`: it was neither. */
export const decodeTable = (data) => {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  const utf16 = b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : b[0] === 0xFE && b[1] === 0xFF ? 'utf-16be' : null;
  if (utf16) return { text: new TextDecoder(utf16).decode(b), guessed: false };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), guessed: false }; } catch { return { text: new TextDecoder('windows-1252').decode(b), guessed: true }; }
};

/** The cells of one line. A quote opens a cell only when one closes it on the same line: 34;" is the quote itself. */
const cellsOf = (line, sep) => {
  const out = []; let at = 0;
  for (;;) {
    const lead = sep === '\t' ? 0 : /^ */.exec(line.slice(at))[0].length; const open = at + lead; let end = -1;
    if (line[open] === '"') for (let i = open + 1; i < line.length; i++) {
      if (line[i] !== '"') continue; if (line[i + 1] === '"') { i++; continue; }
      const rest = /^ */.exec(line.slice(i + 1))[0].length; const next = i + 1 + rest; if (next === line.length || line[next] === sep) end = i; break;
    }
    if (end >= 0) { out.push({ text: line.slice(open + 1, end).replace(/""/g, '"'), quoted: true }); at = line.indexOf(sep, end + 1); if (at < 0) return out; at++; continue; }
    const to = line.indexOf(sep, at + (line[at] === sep && at === 0 ? 1 : 0)); // (a line that begins with the separator has it as its code)
    if (to < 0) { out.push({ text: line.slice(at), quoted: false }); return out; }
    out.push({ text: line.slice(at, to), quoted: false }); at = to + 1;
  }
};

/** Bengali and Devanagari figures in a code are figures too: ৬৫ is 65. */
const figuresOf = (s) => s.replace(/[০-৯०-९]/g, c => String((c.charCodeAt(0) - 0x0966) % 0x80));
const isNumber = (s) => /^\d+$/.test(s) || /^(0x|&h|\\x|\$)[0-9a-f]+$/i.test(s);
/** The sign that parts the cells: the one most lines have after a code. */
const separatorOf = (lines) => {
  const score = (sep) => lines.reduce((n, l) => { const c = cellsOf(l, sep); return n + (c.length > 1 && (isNumber(figuresOf(c[0].text.trim())) || [...c[0].text.trim()].length === 1) ? 1 : 0); }, 0);
  return ['\t', ';', ','].map(sep => ({ sep, n: score(sep) })).reduce((a, b) => (b.n > a.n ? b : a)).sep;
};

const HEADS = { code: /^(code|codes|dec|decimal|hex|byte|ansi|ascii|no\.?|number|position|slot|char ?code|কোড)\b|^কোড/i, glyph: /^(glyph|glyph ?name|name)$/i, text: /^(chars?|characters?|unicode|letters?|text|stands|shows|অক্ষর|বর্ণ)/i };
const LONGEST = 24;
/** U+0995 U+09CD as the characters they name. */
const named = (s) => (/^(U\+[0-9a-f]{4,6})([\s,+]+U\+[0-9a-f]{4,6})*$/i.test(s) ? s.match(/U\+[0-9a-f]{4,6}/gi).map(u => parseInt(u.slice(2), 16)) : null);
/** A cell as it is meant: without the blanks around it, except that a cell of blanks only is a space. */
const trimmed = ({ text, quoted }) => text.trim() || (quoted && /^[ \u00A0]+$/.test(text) ? text[0] : '');

/**
 * Read a table.
 * @returns {{ rows: { line, code, text: string, glyph: string }[], problems: { line, why }[], notes: string[] }}
 * rows: one for each code; `text` holds characters (or a glyph's name: ansi.js knows the font and tells them apart), `glyph` a name from a column of names.
 */
export const readAnsiTable = (source) => {
  const lines = String(source ?? '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/); const full = lines.map((l, i) => ({ l, line: i + 1 })).filter(x => x.l.trim());
  const rows = []; const problems = []; const notes = []; if (!full.length) return { rows, problems, notes };
  const sep = separatorOf(full.map(x => x.l)); const table = full.map(x => ({ line: x.line, cells: cellsOf(x.l, sep) }));
  const plain = (c) => (c ? c.text.trim() || (/^[ \u00A0]+$/.test(c.text) && c.quoted ? c.text[0] : '') : '');
  let col = { code: 0, text: 1, glyph: -1 }; let hex = false;
  const first = table[0].cells.map(c => figuresOf(plain(c))); const codeLike = (s) => isNumber(s) || /^-/.test(s) || [...s].length < 2 || (/\d/.test(s) && !HEADS.code.test(s));
  const heads = first.map(h => Object.keys(HEADS).find(k => HEADS[k].test(h))); const codeAt = heads.indexOf('code');
  if (!codeLike(first[0]) || (codeAt > 0 && !codeLike(first[codeAt]))) {
    if (codeAt >= 0) { const other = (k) => heads.findIndex((h, i) => h === k && i !== codeAt); const t = other('text'); const g = other('glyph'); const rest = first.findIndex((_, i) => i !== codeAt && i !== g); col = { code: codeAt, text: t >= 0 ? t : g >= 0 ? -1 : rest, glyph: g }; hex = /hex/i.test(first[codeAt]); }
    notes.push(`Line ${table[0].line} is read as the heading.${hex ? ' The codes are read as hexadecimal numbers, as it says.' : ''}`); table.shift();
  }
  const used = Object.values(col).filter(i => i >= 0); const more = table.filter(r => r.cells.some((c, i) => !used.includes(i) && plain(c))).length;
  if (more) notes.push(`Only the code and what stands there are read: other columns (in ${more === 1 ? 'one line' : `${more} lines`}) are not.`);
  const given = table.map(r => figuresOf(plain(r.cells[col.code]))); const typed = given.some(s => [...s].length === 1 && !/\d/.test(s) && codeOfChar(s.codePointAt(0)) !== undefined) || !given.some(s => s.length > 1 && isNumber(s)); const figures = []; // a lone figure: the key that is typed, or a number?
  const codeOf = (s) => {
    if (hex && /^(0x)?[0-9a-f]{1,}$/i.test(s)) return { code: parseInt(s.replace(/^0x/i, ''), 16) };
    if (/^\d$/.test(s) && typed) { figures.push(s); return { code: s.charCodeAt(0) }; }
    if (isNumber(s)) return { code: /^\d+$/.test(s) ? parseInt(s, 10) : parseInt(s.replace(/^(0x|&h|\\x|\$)/i, ''), 16) };
    if ([...s].length === 1) { const code = codeOfChar(s.codePointAt(0)); return code === undefined ? { why: `“${s}” can’t be a code: programs without Unicode have no place for it` } : { code }; }
    return { why: /^[0-9a-f]{2}$/i.test(s) ? `“${s}” is no code: a hexadecimal number is written 0x${s}` : `“${s.slice(0, 20)}” is no code: it is a number from 0 to 255, like 65 or 0x41, or one typed character` };
  };
  const empty = []; const seen = new Map();
  table.forEach(({ line, cells }, i) => {
    const say = (why) => problems.push({ line, why });
    const text = col.text >= 0 && cells[col.text] ? trimmed(cells[col.text]) : ''; const glyph = col.glyph >= 0 ? plain(cells[col.glyph]) : '';
    if (!given[i]) { say(cells.length < 2 ? 'there is only one cell, and a line needs a code and what stands there' : 'the code is missing'); return; }
    const { code, why } = codeOf(given[i]); if (why) { say(cells.length < 2 && [...given[i]].length > 3 ? 'there is only one cell, and a line needs a code and what stands there' : why); return; }
    if (code > 255) { say(`${given[i]} is above 255, the last code there is`); return; }
    if (!text && !glyph) { empty.push(line); return; }
    if (KEPT[code]) { say(`code ${code} is kept by programs for ${KEPT[code]}, so no letter can stand there`); return; }
    const cps = named(text); if (cps?.some(c => c > 0x10FFFF || (c >= 0xD800 && c <= 0xDFFF))) { say(`“${text}” names a character that does not exist`); return; }
    const chars = cps ? String.fromCodePoint(...cps) : text; if (!glyph && [...chars].length > LONGEST && !/^\/?[\w.-]+$/.test(chars)) { say(`this is ${[...chars].length} characters long, too much for one code`); return; }
    if (seen.has(code)) { const was = seen.get(code); was.again.push(line); say(`code ${code} is given already in line ${was.line}${was.text === chars && was.glyph === glyph ? ', with the same' : ', and that one is used'}`); return; }
    const row = { line, code, text: chars, glyph, again: [] }; seen.set(code, row); rows.push(row);
  });
  if (figures.length) notes.push(`A single figure is read as the typed character: ${figures[0]} is code ${figures[0].charCodeAt(0)}. For the number, write 0x0${figures[0]}.`);
  if (empty.length) notes.push(`${empty.length === 1 ? 'One line has' : `${empty.length} lines have`} a code and nothing beside it, and ${empty.length === 1 ? 'is' : 'are'} passed over: ${empty.slice(0, 12).join(', ')}${empty.length > 12 ? '…' : ''}.`);
  return { rows, problems, notes };
};

/** A table that only shows the format: plain Latin letters at codes of no meaning. */
export const EXAMPLE_TABLE = [['code', 'characters'], ['65', 'A'], ['0x42', 'B'], ['c', 'C'], ['200', 'é'], ['201', 'fi'], ['202', 'U+00DF'], ['203', '/question']];
