import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import StartPage from '../src/components/StartPage.jsx';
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
    const page = renderToString(<StartPage view="compare" onOpenFonts={none} onGo={none} onLab={none} />); expect(page).toContain('Compare fonts side by side'); expect(page).not.toContain('See every glyph of a font');
    expect(renderToString(<StartPage view="all" onOpenFonts={none} onGo={none} onLab={none} />)).toContain('See every glyph of a font');
  });
});

describe('a message that can wait', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('waits while a letter is being drawn on a phone', () => {
    vi.useFakeTimers(); vi.stubGlobal('document', { querySelectorAll: () => [] }); let busy = true; const say = vi.fn();
    try { whenQuiet(say, 100, () => busy); vi.advanceTimersByTime(350); expect(say).not.toHaveBeenCalled(); busy = false; vi.advanceTimersByTime(100); expect(say).toHaveBeenCalledTimes(1); } finally { vi.unstubAllGlobals(); }
  });
});
