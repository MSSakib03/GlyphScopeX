// What the first page asks a font for goes with the files it is opened with, and a dialog does not outlive its page. (The app itself needs a
// browser; here its code is read.)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.jsx', 'utf8');
describe('the first page', () => {
  it('a task chosen with a file that can\'t be read is not done with the next font', () => {
    expect(app).not.toMatch(/taskRef/); expect(app).toMatch(/loadFiles\(files, task\)/); expect(app).toMatch(/setOpenedByHand\(\{ task \}\)/);
  });
  it('Back and Forward close what stands over the page', () => {
    const pop = app.slice(app.indexOf('const onPop'), app.indexOf("addEventListener('popstate'"));
    ['setConfirmState', 'setSubsetModal', 'setSpriteModal', 'setCssModalOpen(false)', 'setIsDownloadSheetOpen(false)', 'setShowShortcuts(false)'].forEach(x => expect(pop).toContain(x));
  });
});
