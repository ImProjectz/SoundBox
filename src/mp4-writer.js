// Writes an MP4 with one H.264 video track, frame by frame, straight to disk (overlays Soundbox makes
// itself, see renderer/overlays.js). The frames come encoded from the window's own encoder; this adds
// the file around them: length, frame rate, key frames, colours (BT.709) and the settings the overlay
// was made with, in a box of our own ("sbox") that other programs skip.
const fs = require('fs');
const fsp = fs.promises;

const u8 = (...v) => Buffer.from(v);
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; };
const u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); };
const full = (type, version, flags, ...parts) => box(type, u8(version, flags >> 16 & 255, flags >> 8 & 255, flags & 255), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

class Mp4Writer {
  // num/den: frames per second as a fraction (24000/1001)
  static async open(file, { width, height, num, den, info }) {
    const w = new Mp4Writer();
    Object.assign(w, { file, width, height, num, den, info, samples: [], pos: 0 });
    w.fh = await fsp.open(file, 'w');
    const head = Buffer.concat([box('ftyp', Buffer.from('isom'), u32(0x200), Buffer.from('isomiso2avc1mp41')), u32(1), Buffer.from('mdat'), u64(0)]);
    w.mdat = head.length - 16; // its size is filled in at the end
    await w.write(head);
    return w;
  }
  async write(b) { await this.fh.write(b, 0, b.length, this.pos); this.pos += b.length; }
  // frame: its place on the timeline; frames may come out of order (the encoder decides)
  async add(data, { frame, key }) { this.samples.push({ size: data.length, frame, key: !!key, at: this.pos }); await this.write(data); }
  async finish(avcC) {
    const S = this.samples, n = S.length;
    if (!n) throw new Error('no frames were made');
    const size = Buffer.alloc(8); size.writeBigUInt64BE(BigInt(this.pos - this.mdat)); await this.fh.write(size, 0, 8, this.mdat + 8);
    await this.write(this.moov(Buffer.from(avcC)));
    await this.fh.sync().catch(() => {}); await this.fh.close(); this.fh = null;
    return n;
  }
  async abort() { if (this.fh) await this.fh.close().catch(() => {}); this.fh = null; await fsp.rm(this.file, { force: true }).catch(() => {}); }

  moov(avcC) {
    const { samples: S, num, den, width, height } = this, n = S.length, length = n * den; // timescale num, one frame lasts den
    const shift = Math.max(0, ...S.map((s, i) => i - s.frame)), late = S.map((s, i) => (s.frame - i + shift) * den), reordered = late.some((x) => x !== late[0]);
    const runs = []; for (const x of late) { const l = runs[runs.length - 1]; if (l && l[1] === x) l[0]++; else runs.push([1, x]); }
    const keys = S.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
    const avc1 = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width), u16(height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff),
      box('avcC', avcC), box('colr', Buffer.from('nclx'), u16(1), u16(1), u16(1), u8(0)), box('pasp', u32(1, 1)));
    const stbl = box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1, n, den)),
      ...(reordered ? [full('ctts', 0, 0, u32(runs.length), ...runs.map((r) => u32(...r)))] : []),
      full('stss', 0, 0, u32(keys.length), u32(...keys)), full('stsc', 0, 0, u32(1, 1, n, 1)), full('stsz', 0, 0, u32(0, n), u32(...S.map((s) => s.size))), full('co64', 0, 0, u32(1), u64(S[0].at)));
    const mdia = box('mdia', full('mdhd', 0, 0, u32(0, 0, num, length), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), Buffer.from('vide'), Buffer.alloc(12), Buffer.from('Video\0')),
      box('minf', full('vmhd', 0, 1, Buffer.alloc(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl));
    const trak = box('trak', full('tkhd', 0, 3, u32(0, 0, 1, 0, length, 0, 0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width * 65536, height * 65536)),
      ...(reordered && shift ? [box('edts', full('elst', 0, 0, u32(1, length, shift * den, 0x10000)))] : []), mdia);
    const mvhd = full('mvhd', 0, 0, u32(0, 0, num, length, 0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(2));
    return box('moov', mvhd, trak, box('udta', box('sbox', Buffer.from(JSON.stringify(this.info || {}), 'utf8'))));
  }
}
module.exports = { Mp4Writer };
