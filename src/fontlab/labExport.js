// Building the font file a project downloads as.

import { breather, inPieces } from './engine/pieces';
import { compiling, openProject, familyName, styleName, hasInk, isVariable, withoutDamaged } from './engine/project';
import { stylesFromMasters } from './engine/masters';
import { forFont, readyForFont } from './engine/layerOps';
import { withNastaliq } from './engine/nastaliq';
import { variableFamily } from './builtNames';
import { nameInstance, variationInfo, styleForLocation } from './engine/variable';
import { readSfnt, writeSfnt } from './engine/sfnt';
import { readName, writeName } from './engine/tables/name';
import { readOS2, writeOS2 } from './engine/tables/os2';
import { readHead, writeHead } from './engine/tables/basic';
import { sourceOf } from './engine/source';
import { getName } from './engine/tables/name';
import { sanitizeFileName, plural } from '../utils/utils';
import { sampleTexts } from '../utils/specimen';
import { clearGlyphs, decompose } from './engine/edits';
import { licenceEntries } from './engine/licence';

/** Glyphs marked "not in downloads" are left out; glyphs built from them get their outlines instead. */
export const withoutHidden = (project) => {
  const hidden = new Set(project.glyphs.map((g, i) => (g.meta?.noExport && i > 0 && !g.removed ? i : -1)).filter(i => i > 0));
  if (!hidden.size) return project;
  let p = project;
  p.glyphs.forEach((g, i) => { if (!hidden.has(i) && g.components?.some(c => hidden.has(c.glyph))) p = decompose(p, i); });
  return clearGlyphs(p, [...hidden]);
};

/**
 * The font file for a project, in a format. `hinting`: 'keep' the font's own, 'auto' for simple
 * hinting made here (static fonts; PostScript hints in an .otf), 'smooth' to ask for smoothing at every size without any, or 'none'. `dropHinting` is the older way to say 'none'.
 */
export const buildFontFile = async (project, { format = 'ttf', dropHinting = false, hinting = dropHinting ? 'none' : 'keep', compact = false, removeOverlaps = false } = {}) => {
  await readyForFont(project);
  project = withNastaliq(forFont(stylesFromMasters(project))); // (what the layers make together: one cut out of another, one left out)
  let source = withoutHidden(project);
  if (removeOverlaps) {
    // FontLab "Remove overlaps on export": the project keeps its overlapping shapes
    const { loadPathOps, removingOverlapsIn, findOverlaps } = await import('./engine/pathops');
    await loadPathOps();
    const gids = await inPieces(findOverlaps(source));
    if (gids.length && !source.gvarInfo) source = (await inPieces(removingOverlapsIn(source, gids))).project;
  }
  if (source !== project) compact = true;
  if (format !== 'otf' && (hinting === 'auto' || hinting === 'smooth')) {
    const { autohinting, smoothOnly } = await import('./engine/autohint');
    source = hinting === 'auto' ? (await inPieces(autohinting(source))).project : smoothOnly(source);
  }
  dropHinting = hinting === 'none'; const cut = compact && source.glyphs.some(g => g.removed);
  if (cut) source = withoutDamaged(source); // (HarfBuzz takes no glyph out of a font with tables it can't read)
  let buffer;
  if (format === 'otf') { // PostScript (CFF) outlines
    const [{ buildOtfBy }, { shapes }] = await Promise.all([import('./engine/otf'), import('./engine/shapeWorker')]);
    buffer = await buildOtfBy(source, ask => shapes.run('cff', ask), { hints: hinting === 'auto' }); // (PostScript hints)
  } else buffer = await inPieces(compiling(source, { dropHinting }));
  if (cut) {
    const { subsetFont } = await import('../utils/hb');
    const unicodes = new Set(source.glyphs.flatMap(g => g.unicodes));
    // every glyph that was not deleted stays, with or without a character or a rule; and no
    // feature brings a deleted one back, empty (closure)
    const glyphIds = source.glyphs.map((g, i) => (g.removed && i ? -1 : i)).filter(i => i >= 0);
    buffer = await subsetFont(buffer, { unicodes, glyphIds, dropHinting, closure: false });
  }
  if (format === 'woff') { const { sfntToWoff } = await import('../utils/utils'); buffer = await sfntToWoff(buffer); }
  if (format === 'woff2') { const { sfntToWoff2 } = await import('../utils/woff2'); buffer = await sfntToWoff2(buffer); }
  return buffer;
};

/** The name a font is saved under. `variable`: it holds every style, so it is not called as its default one, which can be a file of its own beside it. */
export const defaultFileStem = (project, variable = isVariable(project)) => {
  const name = variable ? `${variableFamily(familyName(project))}${/italic|oblique/i.test(styleName(project)) ? '-Italic' : ''}` : getName(project.names, 6) || `${familyName(project)}-${styleName(project)}`;
  return sanitizeFileName(name).replace(/\s+/g, '-') || 'font';
};

/**
 * One static font from a variable font: HarfBuzz pins the axes, then the names, weight and width
 * classes and style flags are set for the new style.
 * @returns {Promise<{ buffer: ArrayBuffer, fileName: string, name: string }>}
 */
export const makeStaticFont = async (variableBuffer, { location, name, family }, { format = 'ttf' } = {}) => {
  const { subsetFont } = await import('../utils/hb');
  const opentype = await import('opentype.js');
  const pinned = await openProject(await subsetFont(variableBuffer, { all: true, pin: location }), { parseCff: (b) => (opentype.default || opentype).parse(b) });
  // every style of an italic font is italic, whatever it is called; one with an axis for it says so by its place
  const leans = Object.keys(location).some(t => t === 'ital' || t === 'slnt') ? location.ital || location.slnt : pinned.os2.fsSelection & 1;
  const style = leans && !/italic|oblique/i.test(name) ? (name === 'Regular' ? 'Italic' : `${name} Italic`) : name;
  const project = nameInstance(pinned, family, style, location);
  const buffer = await buildFontFile(project, { format });
  return { buffer, fileName: `${defaultFileStem(project)}.${format}`, name: `${family} ${style}`.replace(/ Regular$/, '') };
};

/** The tables naming needs, as a project without glyphs. */
const namingOf = (tables) => ({ names: readName(tables.get('name')), os2: readOS2(tables.get('OS/2')), head: readHead(tables.get('head')), raw: Object.fromEntries(tables), glyphs: [] });

/** A variable font with some axes narrowed (ranges) or fixed (pin); the rest stay as they are. The font is named for the style it shows now. */
export const limitAxes = async (variableBuffer, { ranges = {}, pin = {} }) => {
  const { subsetFont } = await import('../utils/hb');
  const limited = await subsetFont(variableBuffer, { all: true, ranges, pin });
  const was = readSfnt(variableBuffer).tables;
  if (!Object.keys(pin).length || !['name', 'OS/2', 'head', 'fvar'].every(t => was.has(t))) return limited;
  const { axes, italic } = variationInfo(namingOf(was));
  const { tables, flavor } = readSfnt(limited);
  const varies = tables.has('fvar');
  const location = Object.fromEntries(axes.map(a => [a.tag, pin[a.tag] ?? ranges[a.tag]?.[2] ?? a.default]));
  if (axes.some(a => location[a.tag] !== a.default)) { // at the font's own default its names are right already
    const p = namingOf(tables);
    const q = nameInstance(p, familyName(p), styleForLocation(location, axes, { italic }), location, { varies });
    tables.set('name', writeName(q.names)); tables.set('OS/2', writeOS2(q.os2)); tables.set('head', writeHead(q.head));
  }
  if (!varies) ['STAT', 'avar', 'HVAR', 'MVAR', 'gvar', 'cvar'].forEach(t => tables.delete(t));
  return writeSfnt(tables, flavor);
};

/** A file name in a link: a # or ? in it would end the address. */
const linkTo = (fileName) => encodeURIComponent(fileName);

/** Text inside a CSS comment: a name with the sign that ends one would spoil the rules after it. */
const inNote = (s) => s.replace(/[\n\r]+/g, ' ').replace(/\*\//g, '* /');

/** A sample with only what the font draws: a sign it lacks is left out, and a word with a letter it lacks (another font's would stand in for them). */
const ownText = (text, inked) => {
  const has = (c) => /[\s\p{Default_Ignorable_Code_Point}]/u.test(c) || inked.has(c.codePointAt(0)); if ([...text].every(has)) return text; const spaced = /\s/.test(text);
  return text.split(/(\s+)/).map(w => (spaced && [...w].some(c => !has(c) && /[\p{L}\p{M}]/u.test(c)) ? '' : [...w].filter(has).join(''))).join('').replace(/\s+/g, ' ').trim();
};
/** Text in the scripts a project writes, with its own characters only: { label, text, rtl }, the main script first. `inked`: the characters that are drawn. */
export const projectSamples = (project, inked) => sampleTexts({ tables: { os2: { ulCodePageRange1: project.os2?.ulCodePageRange?.[0] } } }, inked).slice(0, 4).map(s => ({ ...s, text: ownText(s.text, inked) })).filter(s => s.text);

/** Text inside a CSS string in double quotes (also safe in a page's <style>). */
const cssText = (s) => s.replace(/[\n\r]+/g, ' ').replace(/[\\"]/g, '\\$&').replace(/</g, '\\3c ');

/**
 * A web font kit: WOFF2 and WOFF, a CSS file with the @font-face rule, and a page that shows it
 * (and the font log, when one is written).
 * @returns {Promise<{ blob: Blob, fileName: string }>}
 */
export const buildWebKit = async (project, { stem = defaultFileStem(project), hinting = 'keep' } = {}) => {
  const [woff2, woff] = [await buildFontFile(project, { format: 'woff2', hinting, compact: true }), await buildFontFile(project, { format: 'woff', hinting, compact: true })];
  const family = familyName(project);
  // a variable font covers a range of weights and widths
  const axis = (tag) => variationInfo(project)?.axes.find(a => a.tag === tag);
  const wght = axis('wght'); const wdth = axis('wdth');
  const weight = wght ? `${Math.max(1, wght.min)} ${Math.min(1000, wght.max)}` : project.os2.usWeightClass || 400;
  const italic = !!(project.os2.fsSelection & 1) || /italic|oblique/i.test(styleName(project));
  const css = `/* ${inNote(`${family} ${styleName(project)}`)}: made with GlyphScopeX */\n@font-face {\n  font-family: "${cssText(family)}";\n  src: url("${linkTo(`${stem}.woff2`)}") format("woff2"),\n       url("${linkTo(`${stem}.woff`)}") format("woff");\n  font-weight: ${weight};\n${wdth ? `  font-stretch: ${wdth.min}% ${wdth.max}%;\n` : ''}  font-style: ${italic ? 'italic' : 'normal'};\n  font-display: swap;\n}\n`;
  // samples in what the font writes, and the characters it really has
  const inked = new Set(project.glyphs.flatMap(g => (g.removed || g.meta?.noExport || !hasInk(project, g) ? [] : g.unicodes)));
  const samples = projectSamples(project, inked);
  const listed = [...inked].sort((x, y) => x - y).map(cp => String.fromCodePoint(cp)).filter(c => /[\p{L}\p{N}\p{P}\p{S}\p{Co}]/u.test(c)).slice(0, 300);
  const esc = (t) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(family)}</title>\n<link rel="stylesheet" href="${linkTo(`${stem}.css`)}">\n<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#14233a}.f{font-family:"${cssText(family)}",sans-serif;overflow-wrap:anywhere}h1{font-size:1rem;margin:0 0 1rem}p.title{font-size:3rem;line-height:1.3;margin:0 0 1rem}p.big{font-size:2rem}code{font-family:monospace;background:#eceef1;padding:.1rem .3rem}</style>\n</head>\n<body>\n<h1>${esc(family)}</h1>\n${[...family].every(c => /\s/.test(c) || inked.has(c.codePointAt(0))) ? `<p class="f title">${esc(family)}</p>\n` : ''}${samples.map(s => `<p class="f big"${s.rtl ? ' dir="rtl"' : ''}>${esc(s.text)}</p>\n`).join('')}<p class="f">${esc(listed.join(' '))}</p>\n<p>To use it, copy <code>${esc(stem)}.woff2</code>, <code>${esc(stem)}.woff</code> and <code>${esc(stem)}.css</code> to your site, link the CSS and set <code>font-family: "${esc(cssText(family))}"</code>.</p>\n</body>\n</html>\n`;
  const log = sourceOf(project).fontlog?.trim();
  const blob = await zipFiles([
    { fileName: `${stem}.woff2`, buffer: woff2 }, { fileName: `${stem}.woff`, buffer: woff },
    { fileName: `${stem}.css`, buffer: new TextEncoder().encode(css) }, { fileName: 'index.html', buffer: new TextEncoder().encode(html) },
    ...await licenceEntries(project),
    ...(log ? [{ fileName: 'FONTLOG.txt', buffer: new TextEncoder().encode(`${log}\n`) }] : []),
  ]);
  return { blob, fileName: `${stem}-webfont.zip` };
};

/**
 * A family in one ZIP: a file for each style, and for websites a CSS file that names them all.
 * @param {{ project: object, name: string }[]} styles
 * @returns {Promise<{ blob: Blob, fileName: string }>}
 */
export const buildFamilyZip = async (styles, { family, format = 'ttf', hinting = 'smooth' }) => {
  const web = format === 'web'; const ext = web ? 'woff2' : format;
  const stem = (sanitizeFileName(family) || 'Family').replace(/\s+/g, '-');
  const files = []; let css = `/* ${inNote(family)}: made with GlyphScopeX */\n`;
  for (const { project, name } of styles) {
    const base = `${stem}-${(sanitizeFileName(name) || 'Regular').replace(/\s+/g, '')}`; let fileName = `${base}.${ext}`; // (a / in the name would make a folder in the ZIP)
    for (let k = 2; files.some(f => f.fileName.toLowerCase() === fileName.toLowerCase()); k++) fileName = `${base}-${k}.${ext}`; // Semi Bold and SemiBold
    files.push({ fileName, buffer: await buildFontFile(project, { format: ext, hinting, compact: true, removeOverlaps: true }) });
    css += `@font-face {\n  font-family: "${cssText(family)}";\n  src: url("${linkTo(fileName)}") format("woff2");\n  font-weight: ${project.os2.usWeightClass || 400};\n  font-style: ${/italic|oblique/i.test(name) ? 'italic' : 'normal'};\n  font-display: swap;\n}\n`;
  }
  if (web) files.push({ fileName: `${stem}.css`, buffer: new TextEncoder().encode(css) });
  if (styles.length) files.push(...await licenceEntries(styles[0].project));
  return { blob: await zipFiles(files), fileName: `${stem}-family.zip` };
};

/**
 * All masters of the project as a UFO each, with a .designspace beside them, in one ZIP.
 * @returns {Promise<{ blob: Blob, fileName: string, notes: string[] }>}
 */
export const buildDesignspaceZip = async (project, fontOf) => {
  const [{ projectToDesignspace }] = await Promise.all([import('./engine/designspace'), readyForFont(project)]);
  const { files, fileName, notes } = await inPieces(projectToDesignspace(project, fontOf));
  return { blob: await zipFiles([...files.map(f => ({ fileName: f.path, buffer: f.data })), ...await licenceEntries(project)]), fileName, notes };
};

/**
 * The files of the source, for a folder: a UFO, or with other masters a UFO each and the .designspace; the licence beside them.
 * @returns {Promise<{ files: { path: string, data: string|Uint8Array }[], notes: string[] }>}
 */
export const ufoFiles = async (project, fontOf) => {
  const [{ projectToUfo }, { projectToDesignspace }, { mastersOf }] = await Promise.all([import('./engine/ufo'), import('./engine/designspace'), import('./engine/masters'), readyForFont(project)]);
  const { files, notes } = mastersOf(project).masters.length ? await inPieces(projectToDesignspace(project, fontOf)) : projectToUfo(project);
  return { files: [...files, ...(await licenceEntries(project)).map(f => ({ path: f.fileName, data: f.buffer }))], notes };
};

/** Several files in one ZIP. */
export const zipFiles = async (files) => {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  files.forEach(f => zip.file(f.fileName, f.buffer));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
};

/**
 * The project as a UFO (the source format of Glyphs, FontForge, FontLab, RoboFont and fontmake),
 * in a ZIP holding the .ufo folder.
 * @returns {Promise<{ blob: Blob, fileName: string, notes: string[] }>}
 */
export const buildUfoZip = async (project) => {
  const [{ default: JSZip }, { projectToUfo }] = await Promise.all([import('jszip'), import('./engine/ufo'), readyForFont(project)]);
  const { folder, files, notes } = projectToUfo(project);
  const zip = new JSZip();
  files.forEach(f => zip.file(f.path, f.data)); (await licenceEntries(project)).forEach(f => zip.file(f.fileName, f.buffer));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { blob, fileName: `${folder.replace(/\.ufo$/, '')}.ufo.zip`, notes };
};

/**
 * A project from a UFO: a ZIP holding the .ufo folder, or the folder's files (picked as a folder).
 * @param {File[]} picked
 * @returns {Promise<{ project, notes: string[], name: string }>}
 */
export const readUfo = async (picked, { createFont, opentype, parseCff, onProgress }) => {
  const { ufoToProject } = await import('./engine/ufo');
  const files = new Map();
  const zips = picked.filter(f => /\.(zip|ufoz)$/i.test(f.name));
  if (zips.length) {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await zips[0].arrayBuffer());
    // (some at a time: a family of UFOs has thousands of files)
    const all = Object.values(zip.files).filter(f => !f.dir && !f.name.startsWith('__MACOSX/')); const rest = breather();
    for (let i = 0; i < all.length; i += 16) { const some = all.slice(i, i + 16); (await Promise.all(some.map(f => f.async('uint8array')))).forEach((data, k) => files.set(some[k].name, data)); await rest(); }
  } else {
    await Promise.all(picked.map(async f => files.set(f.webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer()))));
  }
  const deps = { createFont, opentype, parseCff, onProgress };
  // a designspace (several UFO masters) or a Glyphs package can come in the same ZIP
  const keys = [...files.keys()];
  let result;
  if (keys.some(k => /\.designspace$/i.test(k))) {
    const { designspaceToProject } = await import('./engine/glyphsFile');
    result = await designspaceToProject(files, ufoToProject, deps);
  } else if (keys.some(k => /\.glyphspackage\/fontinfo\.plist$/i.test(k))) {
    const { readGlyphsPackage, glyphsToProject } = await import('./engine/glyphsFile');
    result = await glyphsToProject(readGlyphsPackage(files), deps);
  } else if (keys.some(k => /\.glyphs$/i.test(k))) {
    const { glyphsToProject } = await import('./engine/glyphsFile');
    result = await glyphsToProject(new TextDecoder().decode(files.get(keys.find(k => /\.glyphs$/i.test(k)))), deps);
  } else result = await ufoToProject(files, deps);
  const { project } = result;
  // one project comes out of this: say so when more was picked
  const glyphsFiles = keys.filter(k => /\.glyphs$/i.test(k));
  const [first, more] = zips.length > 1 ? [zips[0].name, zips.length - 1] : [glyphsFiles[0], glyphsFiles.length - 1];
  const notes = more > 0 ? [`Only ${first.split('/').pop()} was opened. Open the other ${more === 1 ? 'file' : plural(more, 'file')} separately.`, ...result.notes] : result.notes;
  return { project, notes, name: `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '') };
};
