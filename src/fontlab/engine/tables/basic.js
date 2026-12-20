// head, hhea, maxp and post: read into plain objects, write back.

import { Reader, Writer } from '../binary';

export const readHead = (bytes) => {
  const r = new Reader(bytes);
  return {
    version: r.fixed(), fontRevision: r.u32() / 65536,
    checkSumAdjustment: r.u32(), magicNumber: r.u32(), flags: r.u16(), unitsPerEm: r.u16(),
    created: r.longDateTime(), modified: r.longDateTime(),
    xMin: r.i16(), yMin: r.i16(), xMax: r.i16(), yMax: r.i16(),
    macStyle: r.u16(), lowestRecPPEM: r.u16(), fontDirectionHint: r.i16(),
    indexToLocFormat: r.i16(), glyphDataFormat: r.i16(),
  };
};

export const writeHead = (h) => {
  const w = new Writer(54);
  w.u16(1).u16(0);
  w.u32(Math.round(h.fontRevision * 65536));
  w.u32(0).u32(0x5F0F3CF5).u16(h.flags).u16(h.unitsPerEm);
  w.longDateTime(h.created).longDateTime(h.modified);
  w.i16(h.xMin).i16(h.yMin).i16(h.xMax).i16(h.yMax);
  w.u16(h.macStyle).u16(h.lowestRecPPEM).i16(h.fontDirectionHint).i16(h.indexToLocFormat).i16(0);
  return w.toBytes();
};

export const readHhea = (bytes) => {
  const r = new Reader(bytes);
  return {
    version: r.fixed(), ascender: r.i16(), descender: r.i16(), lineGap: r.i16(),
    advanceWidthMax: r.u16(), minLeftSideBearing: r.i16(), minRightSideBearing: r.i16(), xMaxExtent: r.i16(),
    caretSlopeRise: r.i16(), caretSlopeRun: r.i16(), caretOffset: r.i16(),
    _r: [r.i16(), r.i16(), r.i16(), r.i16()], metricDataFormat: r.i16(), numberOfHMetrics: r.u16(),
  };
};

export const writeHhea = (h) => {
  const w = new Writer(36);
  w.u16(1).u16(0).i16(h.ascender).i16(h.descender).i16(h.lineGap);
  w.u16(h.advanceWidthMax).i16(h.minLeftSideBearing).i16(h.minRightSideBearing).i16(h.xMaxExtent);
  w.i16(h.caretSlopeRise).i16(h.caretSlopeRun).i16(h.caretOffset);
  w.i16(0).i16(0).i16(0).i16(0).i16(0).u16(h.numberOfHMetrics);
  return w.toBytes();
};

const MAXP_FIELDS = ['maxPoints', 'maxContours', 'maxCompositePoints', 'maxCompositeContours', 'maxZones', 'maxTwilightPoints', 'maxStorage', 'maxFunctionDefs', 'maxInstructionDefs', 'maxStackElements', 'maxSizeOfInstructions', 'maxComponentElements', 'maxComponentDepth'];

export const readMaxp = (bytes) => {
  const r = new Reader(bytes);
  const version = r.u32();
  const m = { version, numGlyphs: r.u16() };
  if (version === 0x00010000 && bytes.length >= 32) MAXP_FIELDS.forEach(f => { m[f] = r.u16(); });
  return m;
};

export const writeMaxp = (m) => {
  const w = new Writer(32);
  w.u32(0x00010000).u16(m.numGlyphs);
  MAXP_FIELDS.forEach(f => w.u16(m[f] || 0));
  return w.toBytes();
};

// Standard Macintosh glyph names (post format 2 indexes 0–257)
export const MAC_GLYPH_NAMES = '.notdef .null nonmarkingreturn space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde Adieresis Aring Ccedilla Eacute Ntilde Odieresis Udieresis aacute agrave acircumflex adieresis atilde aring ccedilla eacute egrave ecircumflex edieresis iacute igrave icircumflex idieresis ntilde oacute ograve ocircumflex odieresis otilde uacute ugrave ucircumflex udieresis dagger degree cent sterling section bullet paragraph germandbls registered copyright trademark acute dieresis notequal AE Oslash infinity plusminus lessequal greaterequal yen mu partialdiff summation product pi integral ordfeminine ordmasculine Omega ae oslash questiondown exclamdown logicalnot radical florin approxequal Delta guillemotleft guillemotright ellipsis nonbreakingspace Agrave Atilde Otilde OE oe endash emdash quotedblleft quotedblright quoteleft quoteright divide lozenge ydieresis Ydieresis fraction currency guilsinglleft guilsinglright fi fl daggerdbl periodcentered quotesinglbase quotedblbase perthousand Acircumflex Ecircumflex Aacute Edieresis Egrave Iacute Icircumflex Idieresis Igrave Oacute Ocircumflex apple Ograve Uacute Ucircumflex Ugrave dotlessi circumflex tilde macron breve dotaccent ring cedilla hungarumlaut ogonek caron Lslash lslash Scaron scaron Zcaron zcaron brokenbar Eth eth Yacute yacute Thorn thorn minus multiply onesuperior twosuperior threesuperior onehalf onequarter threequarters franc Gbreve gbreve Idotaccent Scedilla scedilla Cacute cacute Ccaron ccaron dcroat'.split(' ');
const MAC_INDEX = new Map(MAC_GLYPH_NAMES.map((n, i) => [n, i]));

/** @returns {{ header: object, names: (string|null)[] }} */
export const readPost = (bytes, numGlyphs) => {
  const r = new Reader(bytes);
  const header = {
    version: r.u32(), italicAngle: r.fixed(), underlinePosition: r.i16(), underlineThickness: r.i16(),
    isFixedPitch: r.u32(), minMemType42: r.u32(), maxMemType42: r.u32(), minMemType1: r.u32(), maxMemType1: r.u32(),
  };
  let names = new Array(numGlyphs).fill(null);
  if (header.version === 0x00020000 && bytes.length >= 34) {
    const n = r.u16();
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(r.u16());
    const extra = [];
    while (r.pos < bytes.length) {
      const len = r.u8();
      if (r.pos + len > bytes.length) break;
      extra.push(String.fromCharCode(...bytes.subarray(r.pos, r.pos + len)));
      r.skip(len);
    }
    names = names.map((_, i) => {
      if (i >= n) return null;
      const k = idx[i];
      return k < 258 ? MAC_GLYPH_NAMES[k] : (extra[k - 258] ?? null);
    });
  } else if (header.version === 0x00010000) {
    names = names.map((_, i) => MAC_GLYPH_NAMES[i] ?? null);
  }
  return { header, names };
};

/** post format 2.0 with every glyph name. */
export const writePost = (header, names) => {
  const w = new Writer(64 + names.length * 12);
  w.u32(0x00020000).fixed(header.italicAngle || 0).i16(header.underlinePosition || 0).i16(header.underlineThickness || 0);
  w.u32(header.isFixedPitch ? 1 : 0).u32(0).u32(0).u32(0).u32(0);
  w.u16(names.length);
  const extra = [];
  const extraIndex = new Map();
  names.forEach(name => {
    if (MAC_INDEX.has(name)) { w.u16(MAC_INDEX.get(name)); return; }
    if (!extraIndex.has(name)) { extraIndex.set(name, extra.length); extra.push(name); }
    w.u16(258 + extraIndex.get(name));
  });
  extra.forEach(name => {
    const s = name.slice(0, 255);
    w.u8(s.length);
    for (let i = 0; i < s.length; i++) w.u8(s.charCodeAt(i) & 0x7F);
  });
  return w.toBytes();
};
