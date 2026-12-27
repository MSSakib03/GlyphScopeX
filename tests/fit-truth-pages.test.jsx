import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import ConjunctTab from '../src/studio/ConjunctTab.jsx';
import { checkProject } from '../src/fontlab/engine/health.js';
import { draw, fontOf } from './fit-hand.js';

const none = () => {};
const text = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const dialog = (p) => text(renderToString(<ExportDialog doc={{ id: 'x', project: p }} issues={checkProject(p, { madeHere: true })} onClose={none} onShowProblems={none} onDraw={none} />));

describe('the Export dialog says what will not work (H2-005)', () => {
  it('names the hasant, offers to draw it, counts the empty glyphs, and no longer says that all is well', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত'); const page = dialog(p);
    expect(page).toMatch(/Conjuncts will not form: the hasant ্ is not drawn \(\d+ conjuncts and forms wait for it\)\. Draw ্/);
    expect(page).not.toContain('No serious problems found');
    expect(page).toMatch(/1\d\d conjuncts, forms and ligatures \(glyphs without a character of their own\) not drawn yet are left out of the file: \d+ of 30\d glyphs go in\./);
  });
  it('says that all is well once the sign is drawn', async () => {
    const page = dialog(draw(await fontOf(['lang:bn'], ['Beng']), 'কত্'));
    expect(page).toContain('No serious problems found'); expect(page).not.toContain('will not form');
  });
  it('the Conjuncts page says it too', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত');
    const page = (q) => text(renderToString(<ConjunctTab project={q} apply={none} buffer={null} text="" setText={none} onOpenGlyph={none} onFiles={none} />));
    expect(page(p)).toContain('Conjuncts will not form: the hasant ্ is not drawn. Draw ্'); expect(page(draw(p, '্'))).not.toContain('will not form');
  });
});
