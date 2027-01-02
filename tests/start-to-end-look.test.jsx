import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import StartPage from '../src/components/StartPage.jsx';
import Home from '../src/components/Home.jsx';
import { whenQuiet } from '../src/toastPlace.js';
import { draw, fontOf } from './fit-hand.js';

const none = () => {};
const dialog = (p, more = {}) => renderToString(<ExportDialog doc={{ id: 'x', project: p }} issues={[]} onClose={none} onShowProblems={none} onDraw={none} first={5} {...more} />).replace(/<!-- -->/g, '');

describe('a font with nothing drawn is not offered as a file', () => {
  it('says so, offers a letter to draw, and holds the download back', async () => {
    const page = dialog(await fontOf(['lang:bn'], ['Beng'])); expect(page).toContain('Nothing is drawn yet'); expect(page).toContain('Draw a letter'); expect(page).not.toContain('No serious problems found');
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Download<\/button>/s);
  });
  it('goes back to the usual words with the first letter', async () => {
    const page = dialog(draw(await fontOf(['lang:bn'], ['Beng']), 'ক')); expect(page).not.toContain('Nothing is drawn yet'); expect(page).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Download<\/button>/s);
  });
});

describe('the pages before a font is open', () => {
  it('Compare says what Compare is for', () => {
    const page = renderToString(<StartPage view="compare" onOpenFonts={none} onGo={none} onLab={none} />); expect(page).toContain('Compare fonts side by side'); expect(page).toContain('Open fonts'); expect(page).not.toContain('New font');
  });
  it('the first page gives making and seeing the same room, and says what one can do with any font', () => {
    vi.stubGlobal('window', { location: { pathname: '/', search: '', hash: '', protocol: 'https:' }, innerWidth: 1280, addEventListener: none, removeEventListener: none });
    try { const page = renderToString(<Home onOpenFonts={none} onGo={none} onLab={none} />); expect(page).toMatch(/own font\.<\/h2>[^]*New font[^]*and glyphs\.<\/h2>[^]*Open a font/); ['See every glyph', 'Save as SVG or PNG', 'Try it on your text', 'Compare fonts', 'Languages, features', 'Ready for the web'].forEach(x => expect(page).toContain(x)); expect(page.match(/role="tab"/g)).toHaveLength(12); } finally { vi.unstubAllGlobals(); }
  });
  it('the first page holds the fonts still open, the one last shown first, and does a task with it at once', () => {
    vi.stubGlobal('window', { location: { pathname: '/', search: '', hash: '', protocol: 'https:' }, innerWidth: 1280, addEventListener: none, removeEventListener: none });
    try {
      const page = renderToString(<Home onOpenFonts={none} onGo={none} onLab={none} onTask={none} onFont={none} fonts={[{ id: 1, name: 'Amiri' }, { id: 2, name: 'Abril' }]} shown={1} />).replace(/<!-- -->/g, '');
      expect(page).toMatch(/Go on with[^]*Abril[^]*Amiri/); expect(page).toContain('See every glyph: with Abril'); expect(page).not.toContain('open a font first'); expect(page).toContain('Open a font<input');
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('a message that can wait', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('waits while a letter is being drawn on a phone', () => {
    vi.useFakeTimers(); vi.stubGlobal('document', { querySelectorAll: () => [] }); let busy = true; const say = vi.fn();
    try { whenQuiet(say, 100, () => busy); vi.advanceTimersByTime(350); expect(say).not.toHaveBeenCalled(); busy = false; vi.advanceTimersByTime(100); expect(say).toHaveBeenCalledTimes(1); } finally { vi.unstubAllGlobals(); }
  });
});
