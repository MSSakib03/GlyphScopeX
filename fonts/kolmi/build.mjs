// Builds the font files: npx vite-node fonts/kolmi/build.mjs
import fs from 'fs';
import path from 'path';
import { buildFontFile } from '../../src/fontlab/labExport.js';
import { writeGsx } from '../../src/studio/gsxFile.js';
import { buildKolmi } from './font.mjs';

const { project, kerns } = await buildKolmi();
const dir = path.resolve('fonts/kolmi/dist'); fs.mkdirSync(dir, { recursive: true });
const ttf = await buildFontFile(project, { format: 'ttf', hinting: process.env.HINT || 'none' });
const otf = await buildFontFile(project, { format: 'otf' });
fs.writeFileSync(path.join(dir, 'Kolmi-Regular.ttf'), new Uint8Array(ttf));
fs.writeFileSync(path.join(dir, 'Kolmi-Regular.otf'), new Uint8Array(otf));
fs.writeFileSync(path.join(dir, 'Kolmi.gsx'), writeGsx({ name: 'Kolmi', project }));
console.log(`${project.glyphs.length} glyphs, ${project.rules.length} rules, ${kerns} kerning pairs; TTF ${ttf.byteLength}, OTF ${otf.byteLength} bytes`);
