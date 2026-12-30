// Byte reading and writing for font tables (big-endian, as in every sfnt table).

export class Reader {
  /** @param {Uint8Array} bytes */
  constructor(bytes, offset = 0) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = offset;
  }
  get length() { return this.bytes.byteLength; }
  seek(pos) { this.pos = pos; return this; }
  skip(n) { this.pos += n; return this; }
  u8() { const v = this.view.getUint8(this.pos); this.pos += 1; return v; }
  i8() { const v = this.view.getInt8(this.pos); this.pos += 1; return v; }
  u16() { const v = this.view.getUint16(this.pos); this.pos += 2; return v; }
  i16() { const v = this.view.getInt16(this.pos); this.pos += 2; return v; }
  u24() { const v = (this.view.getUint16(this.pos) << 8) | this.view.getUint8(this.pos + 2); this.pos += 3; return v; }
  u32() { const v = this.view.getUint32(this.pos); this.pos += 4; return v; }
  i32() { const v = this.view.getInt32(this.pos); this.pos += 4; return v; }
  fixed() { return this.i32() / 65536; }
  f2dot14() { return this.i16() / 16384; }
  tag() { const s = String.fromCharCode(...this.bytes.subarray(this.pos, this.pos + 4)); this.pos += 4; return s; }
  /** Seconds since 1904 as a JS Date number (ms), from a 64-bit LONGDATETIME. */
  longDateTime() {
    const hi = this.u32(); const lo = this.u32();
    return (hi * 4294967296 + lo - 2082844800) * 1000;
  }
  bytesAt(offset, length) { return this.bytes.subarray(offset, offset + length); }
  u16At(o) { return this.view.getUint16(o); }
  i16At(o) { return this.view.getInt16(o); }
  u32At(o) { return this.view.getUint32(o); }
}

export class Writer {
  constructor(size = 1024) {
    this.buf = new Uint8Array(size);
    this.view = new DataView(this.buf.buffer);
    this.pos = 0;
  }
  ensure(n) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v) { this.ensure(1); this.view.setUint8(this.pos, v & 0xFF); this.pos += 1; return this; }
  i8(v) { this.ensure(1); this.view.setInt8(this.pos, v); this.pos += 1; return this; }
  u16(v) { this.ensure(2); this.view.setUint16(this.pos, v & 0xFFFF); this.pos += 2; return this; }
  i16(v) { this.ensure(2); this.view.setInt16(this.pos, clampInt16(v)); this.pos += 2; return this; }
  u24(v) { this.ensure(3); this.view.setUint16(this.pos, (v >>> 8) & 0xFFFF); this.view.setUint8(this.pos + 2, v & 0xFF); this.pos += 3; return this; }
  u32(v) { this.ensure(4); this.view.setUint32(this.pos, v >>> 0); this.pos += 4; return this; }
  i32(v) { this.ensure(4); this.view.setInt32(this.pos, v | 0); this.pos += 4; return this; }
  fixed(v) { return this.i32(Math.round(v * 65536)); }
  f2dot14(v) { return this.i16(Math.max(-32768, Math.min(32767, Math.round(v * 16384)))); }
  tag(s) { for (let i = 0; i < 4; i++) this.u8(i < s.length ? s.charCodeAt(i) : 0x20); return this; }
  longDateTime(ms) {
    const secs = Math.max(0, Math.floor(ms / 1000) + 2082844800);
    this.u32(Math.floor(secs / 4294967296)); this.u32(secs % 4294967296); return this;
  }
  bytes(arr) { this.ensure(arr.length); this.buf.set(arr, this.pos); this.pos += arr.length; return this; }
  pad(align = 4) { while (this.pos % align) this.u8(0); return this; }
  setU8(at, v) { this.view.setUint8(at, v & 0xFF); }
  setU16(at, v) { this.view.setUint16(at, v & 0xFFFF); }
  setU32(at, v) { this.view.setUint32(at, v >>> 0); }
  get length() { return this.pos; }
  toBytes() { return this.buf.slice(0, this.pos); }
}

export const clampInt16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

export const tagOf = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

/** Whether two buffers hold the same bytes (or neither is there). */
export const sameBytes = (a, b) => { if (!a || !b) return !a && !b; const [x, y] = [new Uint8Array(a), new Uint8Array(b)]; if (x.length !== y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };
