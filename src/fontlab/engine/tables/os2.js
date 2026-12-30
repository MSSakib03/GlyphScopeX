// OS/2 table, versions 0 to 5.

import { Reader, Writer } from '../binary';

/** A vendor ID as the table holds it: four signs of plain Latin, filled up with spaces. Null when what was typed has none. */
export const vendorTag = (text) => { const s = String(text ?? '').replace(/[^\x20-\x7E]/g, '').trim().slice(0, 4); return s ? s.padEnd(4, ' ') : null; };

export const readOS2 = (bytes) => {
  const r = new Reader(bytes);
  const o = {
    version: r.u16(), xAvgCharWidth: r.i16(), usWeightClass: r.u16(), usWidthClass: r.u16(), fsType: r.u16(),
    ySubscriptXSize: r.i16(), ySubscriptYSize: r.i16(), ySubscriptXOffset: r.i16(), ySubscriptYOffset: r.i16(),
    ySuperscriptXSize: r.i16(), ySuperscriptYSize: r.i16(), ySuperscriptXOffset: r.i16(), ySuperscriptYOffset: r.i16(),
    yStrikeoutSize: r.i16(), yStrikeoutPosition: r.i16(), sFamilyClass: r.i16(),
    panose: Array.from(r.bytesAt(r.pos, 10)),
  };
  r.skip(10);
  o.ulUnicodeRange = [r.u32(), r.u32(), r.u32(), r.u32()];
  o.achVendID = r.tag();
  o.fsSelection = r.u16(); o.usFirstCharIndex = r.u16(); o.usLastCharIndex = r.u16();
  if (bytes.length >= 78) {
    o.sTypoAscender = r.i16(); o.sTypoDescender = r.i16(); o.sTypoLineGap = r.i16();
    o.usWinAscent = r.u16(); o.usWinDescent = r.u16();
  }
  if (o.version >= 1 && bytes.length >= 86) o.ulCodePageRange = [r.u32(), r.u32()];
  if (o.version >= 2 && bytes.length >= 96) {
    o.sxHeight = r.i16(); o.sCapHeight = r.i16(); o.usDefaultChar = r.u16(); o.usBreakChar = r.u16(); o.usMaxContext = r.u16();
  }
  if (o.version >= 5 && bytes.length >= 100) { o.usLowerOpticalPointSize = r.u16(); o.usUpperOpticalPointSize = r.u16(); }
  return o;
};

export const writeOS2 = (o) => {
  // Version 0 and 1 tables get the fields of version 4 so x-height and cap height can be stored;
  // fsSelection bits 7–9 (USE_TYPO_METRICS, WWS, OBLIQUE) need version 4.
  let version = (o.version || 0) < 2 ? 4 : o.version;
  if (o.fsSelection & 0x380) version = Math.max(version, 4);
  const w = new Writer(100);
  w.u16(version).i16(o.xAvgCharWidth).u16(o.usWeightClass).u16(o.usWidthClass).u16(o.fsType);
  w.i16(o.ySubscriptXSize).i16(o.ySubscriptYSize).i16(o.ySubscriptXOffset).i16(o.ySubscriptYOffset);
  w.i16(o.ySuperscriptXSize).i16(o.ySuperscriptYSize).i16(o.ySuperscriptXOffset).i16(o.ySuperscriptYOffset);
  w.i16(o.yStrikeoutSize).i16(o.yStrikeoutPosition).i16(o.sFamilyClass);
  for (let i = 0; i < 10; i++) w.u8(o.panose?.[i] || 0);
  (o.ulUnicodeRange || [0, 0, 0, 0]).forEach(v => w.u32(v));
  w.tag(o.achVendID || 'NONE');
  w.u16(o.fsSelection).u16(o.usFirstCharIndex).u16(o.usLastCharIndex);
  w.i16(o.sTypoAscender ?? 0).i16(o.sTypoDescender ?? 0).i16(o.sTypoLineGap ?? 0);
  w.u16(Math.max(0, o.usWinAscent ?? 0)).u16(Math.max(0, o.usWinDescent ?? 0));
  (o.ulCodePageRange || [0, 0]).forEach(v => w.u32(v));
  w.i16(o.sxHeight ?? 0).i16(o.sCapHeight ?? 0).u16(o.usDefaultChar ?? 0).u16(o.usBreakChar ?? 32).u16(o.usMaxContext ?? 0);
  if (version >= 5) w.u16(o.usLowerOpticalPointSize ?? 0).u16(o.usUpperOpticalPointSize ?? 0xFFFF);
  return w.toBytes();
};

// fsSelection bits
export const FS = { ITALIC: 1, UNDERSCORE: 2, NEGATIVE: 4, OUTLINED: 8, STRIKEOUT: 16, BOLD: 32, REGULAR: 64, USE_TYPO_METRICS: 128, WWS: 256, OBLIQUE: 512 };
