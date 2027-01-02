// A project brought back from a backup shows its letters and how far it is in the list at once, not after it was opened.
import { expect, it, vi } from 'vitest';
import * as opentype from 'opentype.js';

const recs = vi.hoisted(() => new Map());
vi.mock('../src/fontlab/projectStore', () => ({ projectIds: async () => [...recs.keys()], loadProject: async id => recs.get(id), saveProject: async (rec) => { recs.set(rec.id, rec); return rec; } }));
const { backUpAll, bringBack, projectsIn } = await import('../src/studio/backup.js');
const { createFont } = await import('../src/fontlab/engine/newFont.js');
const { compileProject } = await import('../src/fontlab/engine/project.js');
const { projectFace } = await import('../src/fontlab/engine/projectFace.js');
const { howFar } = await import('../src/components/projectWords.js');

it('has its picture and its count', async () => {
  const parseCff = b => opentype.parse(b); const p = await createFont({ family: 'T', metrics: { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [32, 65, 66], opentype, parseCff });
  recs.set('1', { id: '1', name: 'T', bytes: compileProject(p, { forStorage: true }), original: null, createdAt: 1, updatedAt: 2, glyphCount: 3, face: projectFace(p) }); const was = howFar(recs.get('1')); expect(was).toMatch(/drawn$/);
  const zip = await projectsIn((await backUpAll([{ id: '1', name: 'T' }])).blob); recs.clear();
  const { added } = await bringBack(zip, [], { parseCff }); expect(howFar(added[0])).toBe(was);
});
