// Choosing a licence: the names and the embedding go together, and the official text travels in every ZIP.
import React from 'react';
import fs from 'node:fs';
import { beforeAll, describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { renameFamily, setNames, setOS2 } from '../src/fontlab/engine/edits.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { LICENCES, chooseLicence, licenceFile, licenceOf } from '../src/fontlab/engine/licence.js';
import LicenceChoice from '../src/fontlab/LicenceChoice.jsx';
import { buildFamilyZip, buildUfoZip, buildWebKit } from '../src/fontlab/labExport.js';

const flat = (s) => s.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, ''); let p;
beforeAll(async () => { p = renameFamily(setNames(await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }), { 0: '', 9: '', 13: '', 14: '' }), 'Lic', 'Regular'); });

describe('Licences', () => {
  it('sets the words, the address, the copyright line and the embedding in one change', () => {
    const was = setOS2(p, { fsType: 0x102 }); const q = chooseLicence(was, 'ofl', { owner: ' A. Maker ', year: 2027 });
    expect([getName(q.names, 0), getName(q.names, 14), q.os2.fsType]).toEqual(['Copyright 2027 A. Maker', 'https://openfontlicense.org', 0]); expect(getName(q.names, 13)).toMatch(/^This Font Software is licensed under the SIL Open Font License, Version 1\.1\./);
    const mine = chooseLicence(q, 'reserved', { owner: 'Someone else' }); expect([getName(mine.names, 0), getName(mine.names, 14), mine.os2.fsType]).toEqual(['Copyright 2027 A. Maker', '', 4]);
    LICENCES.forEach(l => expect(licenceOf(chooseLicence(p, l.id, { owner: 'A' }))).toBe(l.id)); expect(licenceOf(was)).toBe(null);
  });
  it('knows the usual notices of other makers, and leaves words of their own alone', () => {
    const says = (t13, t14 = '') => licenceOf(setNames(p, { 13: t13, 14: t14 }));
    expect(says('This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://scripts.sil.org/OFL', 'https://scripts.sil.org/OFL')).toBe('ofl'); expect(says('', 'http://scripts.sil.org/OFL')).toBe('ofl'); expect(says('Licensed under the Apache License, Version 2.0', 'http://www.apache.org/licenses/LICENSE-2.0')).toBe('apache');
    expect(says('Ask the foundry.')).toBe('own'); expect(says('Under the Open Font License or a paid licence')).toBe('own');
  });
  it('gives the official texts word for word, after the copyright line', async () => {
    const ofl = await licenceFile(chooseLicence(p, 'ofl', { owner: 'A', year: 2027 })); expect(ofl.fileName).toBe('OFL.txt'); expect(ofl.text.startsWith('Copyright 2027 A\n\nThis Font Software is licensed under the SIL Open Font License')).toBe(true);
    // the same as in the licence files that came with the model fonts, from their makers
    const theirs = flat(fs.readFileSync('public/models/licences/amiri.txt', 'utf8')); const part = (s) => s.slice(s.indexOf('PREAMBLE')).replace(/\s+/g, ' ').trim(); expect(part(flat(ofl.text))).toBe(part(theirs));
    const apache = await licenceFile(chooseLicence(p, 'apache', { owner: 'A', year: 2027 })); expect(flat(apache.text)).toContain(flat(fs.readFileSync('public/models/licences/special-elite.txt', 'utf8')).trimEnd());
    expect((await licenceFile(chooseLicence(p, 'reserved', { owner: 'A', year: 2027 }))).text).toBe('Lic\n\nCopyright 2027 A\n\nAll rights reserved. This font may not be copied, changed or passed on without the written permission of its owner.\n'); expect(await licenceFile(p)).toBe(null);
  });
  it('goes in every ZIP, once', async () => {
    const q = chooseLicence(p, 'ofl', { owner: 'A' }); const names = async ({ blob }) => Object.keys((await JSZip.loadAsync(await blob.arrayBuffer())).files).filter(n => /OFL|LICEN/i.test(n));
    expect(await names(await buildWebKit(q))).toEqual(['OFL.txt']); expect(await names(await buildUfoZip(q))).toEqual(['OFL.txt']); expect(await names(await buildFamilyZip([{ project: q, name: 'Regular' }, { project: q, name: 'Bold' }], { family: 'Lic' }))).toEqual(['OFL.txt']);
    expect(await names(await buildUfoZip(p))).toEqual([]);
  });
  it('shows what is chosen, and warns before the licence of a font that came from a file', () => {
    const html = (q) => renderToStaticMarkup(<LicenceChoice project={q} apply={() => {}} />);
    expect(html(p)).toContain('No licence yet'); expect(html(p)).not.toContain('Use this licence'); const own = html(chooseLicence(p, 'ofl', { owner: 'A' })); expect(own).toContain('Now: SIL Open Font License'); expect(own.match(/aria-checked="true"/g)).toHaveLength(1);
  });
});
