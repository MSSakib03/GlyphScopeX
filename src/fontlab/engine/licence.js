// The licence of a font: what people who have it may do. Choosing one fills in the names apps show (copyright, licence, its
// address) and the embedding value together; a ZIP with the font gets the licence as a file beside it.

import { setNames, setOS2 } from './edits';
import { getName } from './tables/name';
import { familyName } from './project';

/**
 * `embed`: OS/2 fsType, the part that says how documents may carry the font. `file`: the official text, as it was published.
 * One without a file is only named and linked to.
 */
export const LICENCES = [
  { id: 'ofl', label: 'SIL Open Font License', short: 'Free for everyone', url: 'https://openfontlicense.org', embed: 0, fileName: 'OFL.txt', file: () => import('../../data/licences/ofl.txt?raw'),
    about: 'Anyone may use, change and share the font, also in things they sell, but nobody may sell the font by itself. Most free fonts have it, and Google Fonts asks for it.',
    text: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org' },
  { id: 'apache', label: 'Apache License 2.0', short: 'Free, like software', url: 'https://www.apache.org/licenses/LICENSE-2.0', embed: 0, fileName: 'LICENSE.txt', file: () => import('../../data/licences/apache.txt?raw'),
    about: 'Anyone may use, change, share and sell the font, as long as the licence and your copyright stay with it.',
    text: 'Licensed under the Apache License, Version 2.0' },
  { id: 'cc0', label: 'CC0: no rights kept', short: 'Given to all', url: 'https://creativecommons.org/publicdomain/zero/1.0/', embed: 0,
    about: 'You give up your rights: anyone may do anything with the font, and need not name you. It can’t be taken back.',
    text: 'This font is dedicated to the public domain under CC0 1.0 Universal.' },
  { id: 'reserved', label: 'Only mine', short: 'All rights reserved', url: '', embed: 4,
    about: 'Nobody may copy, change or pass on the font without asking you. Documents may carry it only to be shown and printed.',
    text: 'All rights reserved. This font may not be copied, changed or passed on without the written permission of its owner.' },
];
export const LICENCE_BY_ID = Object.fromEntries(LICENCES.map(l => [l.id, l]));

/** Which licence the names speak of: one of the above, 'own' for any other words, or null when nothing is said. */
export const licenceOf = (p) => {
  const text = getName(p.names, 13).trim(); const url = getName(p.names, 14).trim(); const all = `${text} ${url}`; if (!text && !url) return null;
  const found = LICENCES.find(l => text === l.text && url === l.url); if (found) return found.id;
  // (words of another maker that name a licence among others, or with exceptions, are theirs: only the usual short notices are known)
  if (text.length < 600) {
    if (/\bopen font licen[sc]e\b/i.test(text) ? !/\bor\b.{0,40}licen[sc]e/i.test(text.replace(/open font licen[sc]e/ig, '')) : !text && /openfontlicense\.org|scripts\.sil\.org\/OFL/i.test(url)) return 'ofl';
    if (/^licensed under the apache licen[sc]e,? version 2\.0\.?$/i.test(text) || (!text && /apache\.org\/licenses\/LICENSE-2\.0/i.test(url))) return 'apache';
  }
  return all.trim() ? 'own' : null;
};

/** The copyright line a licence is given under: the one the font has, or one with the year and the owner. */
export const copyrightLine = (p, owner = '', year = new Date().getFullYear()) => getName(p.names, 0).trim() || (owner.trim() ? `Copyright ${year} ${owner.trim()}` : '');

/** The names and the embedding value for a licence, all in one change. `owner`: whose name goes in the copyright line when the font has none. */
export const chooseLicence = (p, id, { owner = '', year } = {}) => {
  const l = LICENCE_BY_ID[id]; if (!l) return p; const line = copyrightLine(p, owner, year);
  const q = setNames(p, { ...(line && { 0: line }), 13: l.text, 14: l.url });
  // where nothing is held back, neither is making the font smaller for a document (bits 8 and 9)
  return setOS2(q, { fsType: l.embed ? ((p.os2.fsType || 0) & ~0xF) | l.embed : 0 });
};

/**
 * The licence as a file to go with the font: { fileName, text }, or null when the font says nothing. An official text comes after the
 * font's own copyright line; other words are given as they are.
 */
export const licenceFile = async (p) => {
  const id = licenceOf(p); if (!id) return null; const l = LICENCE_BY_ID[id]; const copyright = getName(p.names, 0).trim();
  if (l?.file) { const text = (await l.file()).default.replace(/\r\n?/g, '\n'); return { fileName: l.fileName, text: `${copyright ? `${copyright}\n\n` : ''}${text.replace(/\s*$/, '\n')}` }; }
  const words = [familyName(p), copyright, getName(p.names, 13).trim(), getName(p.names, 14).trim()].filter(Boolean);
  return { fileName: 'LICENSE.txt', text: `${words.join('\n\n')}\n` };
};
/** The licences of several fonts for one ZIP: [{ project, stem }]. The same text goes in once; others are told apart by the names of the font files. */
export const licencesOf = async (fonts) => {
  const out = []; const names = new Set();
  for (const { project, stem } of fonts) {
    const f = await licenceFile(project); if (!f || out.some(x => x.text === f.text)) continue;
    let fileName = f.fileName; for (let k = 1; names.has(fileName.toLowerCase()); k++) fileName = `${stem}-${k > 1 ? `${k}-` : ''}${f.fileName}`;
    names.add(fileName.toLowerCase()); out.push({ fileName, text: f.text });
  }
  return out.map(({ fileName, text }) => ({ fileName, buffer: new TextEncoder().encode(text) }));
};
/** The same as an entry for a ZIP: a list with it, or an empty one. */
export const licenceEntries = async (p) => { const f = await licenceFile(p); return f ? [{ fileName: f.fileName, buffer: new TextEncoder().encode(f.text) }] : []; };
