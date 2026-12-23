// The Studio's own health check on the finished font
import fs from 'fs';
import * as opentype from 'opentype.js';
import { openProject } from '../../src/fontlab/engine/project.js';
import { checkProject } from '../../src/fontlab/engine/health.js';
import { loadPathOps } from '../../src/fontlab/engine/pathops.js';
await loadPathOps();
for (const e of ['ttf', 'otf']) {
  const b = fs.readFileSync(`fonts/kolmi/dist/Kolmi-Regular.${e}`); const p = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff: x => (opentype.default || opentype).parse(x) });
  console.log('==', e); checkProject(p).forEach(({ fix, gids, ...r }) => console.log(r.severity, r.id || '', '|', r.title || r.message || JSON.stringify(r).slice(0, 200), '|', (r.detail || '').slice(0, 160), gids && gids.length < 60 ? gids.map(g => p.glyphs[g].name).join(' ') : ''));
}
