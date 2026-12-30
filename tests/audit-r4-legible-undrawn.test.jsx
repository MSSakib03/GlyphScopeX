// Proof > Legibility sets letters side by side that are taken for each other: one that is not drawn yet has nothing to be taken for.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ProofPage from '../src/studio/ProofPage.jsx';
import { boxFont } from './fea-font.helper.js';

it('shows only pairs that are drawn', async () => {
  const p = await boxFont('latn'); const html = (q) => renderToStaticMarkup(<ProofPage project={q} family="F" view="legible" />); html(p); await vi.dynamicImportSettled();
  expect(html(p)).toContain('<span>c</span><span>e</span>');
  const waiting = { ...p, glyphs: p.glyphs.map(g => (g.name === 'e' ? { ...g, contours: [], components: [] } : g)) }; expect(html(waiting)).not.toContain('<span>c</span><span>e</span>');
});
