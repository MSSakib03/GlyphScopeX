// All masters of a font for other font apps: a UFO for each and a .designspace that says where on the axes they sit
// (fontmake, FontLab, Glyphs, RoboFont and this Studio read the two together). A master that only adjusts some letters
// is a layer of the main UFO, as those programs keep it.

import { familyName, styleName, withoutDamaged } from './project';
import { mastersOf, masterProjects, placeOn, removeMaster, withoutAxes } from './masters';
import { forFont } from './layerOps';
import { setSource, sourceOf } from './source';
import { plainLetters } from './tables/name';
import { glyphFileName, projectToUfo, usableNames, writeGlif, writePlist } from './ufo';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => String(Math.round(v * 1000) / 1000);

/** A master's font without what it knows of the other masters: those are files of their own. */
const alone = (p) => setSource(mastersOf(p).masters.reduce((q, m) => removeMaster(q, m.name), p), { axes: [], masters: [], mainMaster: undefined, styles: undefined });

/** A file name from the family's, and none that Windows keeps for itself (Con.designspace). */
const fileStem = (family) => (plainLetters(family).replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-') || 'font').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '$1-font');
/** Folder names apart from each other, also where a and A are the same. */
const freeFolder = (folder, taken) => { const stem = folder.replace(/\.ufo$/, ''); let name = folder; for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${stem}-${k}.ufo`; taken.add(name.toLowerCase()); return name; };

/**
 * @param {object} project  a font with other masters
 * @param {(p, name) => object} fontOf  one of its other masters as a font of its own, with its kerning, marks and name (studio/masterTools.js `masterFont`)
 * @returns {Generator<void, { fileName: string, files: { path: string, data: string|Uint8Array }[], notes: string[] }>}  gives way between the steps of each master
 */
export const projectToDesignspace = function* (project, fontOf) {
  const p = withoutAxes(withoutDamaged(project)); const info = mastersOf(p); if (!info.masters.length) throw new Error('Add a second master first.');
  const family = familyName(p); const stem = fileStem(family); const files = []; const notes = []; const taken = new Set(); const sources = [];
  const place = (loc) => info.axes.map(a => ({ name: a.name || a.tag, value: placeOn(a, loc[a.tag] ?? a.default) }));
  // (a master stands where it is on the way between the others; the values people see go by the axis's map)
  const spot = (loc) => info.axes.map(a => ({ name: a.name || a.tag, value: loc[a.tag] ?? a.default }));
  let mainFolder = '';
  for (const m of info.all.filter(x => !x.adjust)) {
    const own = m.main ? p : fontOf(p, m.name); yield; let named = alone(own); yield;
    if (m.main) { const pens = Object.fromEntries(info.masters.flatMap(x => (x.pen ? [[x.name, x.pen]] : []))); if (Object.keys(pens).length) named = setSource(named, { pens }); } // (the masters that are written with a thicker pen: glyphsFile.js puts it back)
    const made = projectToUfo(named); yield; const folder = freeFolder(made.folder, taken); if (m.main) mainFolder = folder;
    made.files.forEach(f => files.push({ path: `${folder}${f.path.slice(made.folder.length)}`, data: f.data }));
    made.notes.forEach((n) => { if (!notes.includes(n)) notes.push(n); }); sources.push({ folder, name: m.name, style: styleName(named), location: spot(m.location), main: !!m.main });
    yield;
  }
  // the letters that a master adjusts, as a layer of the main UFO
  const adjusts = info.masters.filter(m => m.adjust); if (adjusts.length) {
    const { project: usable } = usableNames(p); const there = masterProjects(usable); const listed = files.find(f => f.path === `${mainFolder}/layercontents.plist`); const layers = [['public.default', 'glyphs']]; const dirs = new Set(['glyphs']);
    adjusts.forEach((m) => {
      const dir = glyphFileName(m.name, dirs).replace(/\.glif$/, ''); const folder = `glyphs.${dir}`; layers.push([m.name, folder]);
      const shown = forFont(there[info.all.findIndex(x => x.name === m.name)]); const names = new Set(); const contents = {};
      usable.glyphs.forEach((g, i) => { if (g.removed || !g.meta?.masters?.[m.name] || contents[g.name]) return; contents[g.name] = glyphFileName(g.name, names); files.push({ path: `${mainFolder}/${folder}/${contents[g.name]}`, data: writeGlif(shown, i) }); });
      files.push({ path: `${mainFolder}/${folder}/contents.plist`, data: writePlist(contents) });
      sources.push({ folder: mainFolder, layer: m.name, name: m.name, style: m.name, location: spot(m.location) });
    });
    listed.data = writePlist(layers);
    yield;
  }
  const at = (loc, pad) => [`${pad}<location>`, ...loc.map(d => `${pad}  <dimension name="${esc(d.name)}" xvalue="${num(d.value)}"/>`), `${pad}</location>`];
  const mapOf = (a) => { if (!a.map?.length) return []; const spots = new Map([a.min, a.default, a.max].map(v => [v, v])); a.map.forEach(([u]) => { if (u >= a.min && u <= a.max) spots.set(u, placeOn(a, u)); }); return [...spots].sort((x, y) => x[0] - y[0]); };
  const text = ['<?xml version="1.0" encoding="UTF-8"?>', '<designspace format="4.1">', '  <axes>',
    ...info.axes.flatMap((a) => { const head = `    <axis tag="${esc(a.tag)}" name="${esc(a.name || a.tag)}" minimum="${num(a.min)}" maximum="${num(a.max)}" default="${num(a.default)}"`; const map = mapOf(a); return map.length ? [`${head}>`, ...map.map(([u, d]) => `      <map input="${num(u)}" output="${num(d)}"/>`), '    </axis>'] : [`${head}/>`]; }),
    '  </axes>', '  <sources>',
    ...sources.flatMap((s, i) => [`    <source filename="${esc(s.folder)}" familyname="${esc(family)}" stylename="${esc(s.name)}" name="master.${i + 1}"${s.layer ? ` layer="${esc(s.layer)}"` : ''}>`,
      ...(s.main ? ['      <lib copy="1"/>', '      <groups copy="1"/>', '      <features copy="1"/>', '      <info copy="1"/>'] : []), ...at(s.location, '      '), '    </source>']),
    '  </sources>', '  <instances>',
    ...[...info.all.filter(m => !m.adjust).map(m => ({ name: m.name, at: spot(m.location) })), ...(sourceOf(p).styles || []).map(s => ({ name: s.name, at: place(s.location) }))]
      .flatMap((s, i, all) => (all.findIndex(x => x.name === s.name) < i ? [] : [`    <instance familyname="${esc(family)}" stylename="${esc(s.name)}" name="${esc(`${family} ${s.name}`)}">`, ...at(s.at, '      '), '    </instance>'])),
    '  </instances>', '</designspace>', ''].join('\n');
  files.push({ path: `${stem}.designspace`, data: text });
  return { fileName: `${stem}-masters.zip`, files, notes };
};
