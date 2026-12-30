// Writes a video file with one picture track, frame by frame, straight to disk: an MP4 with H.264
// (overlays Soundbox makes itself, see renderer/overlays.js) or a MOV with ProRes 4444 (GIFs and
// stickers, see renderer/convert-worker.js). The frames come encoded from the window; this adds the file
// around them: length, frame rate, key frames, colours (BT.709), and what Soundbox wants to remember in
// boxes of its own that other programs skip: an overlay's settings ("sbox"), or the GIF it was made from.
const fs = require('fs');
const fsp = fs.promises;

const u8 = (...v) => Buffer.from(v);
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; };
const u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); };
const full = (type, version, flags, ...parts) => box(type, u8(version, flags >> 16 & 255, flags >> 8 & 255, flags & 255), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

const PRORES = 'Apple ProRes 4444', SOURCE = 'SBSRC1';

class Mp4Writer {
  // num/den: frames per second as a fraction (24000/1001)
  // codec: 'h264' (an MP4) or 'prores' (a MOV); alpha: the ProRes pictures have transparency
  // source: the file it is made from ({ type, data }), kept inside so the window can show it: browsers don't play ProRes
  static async open(file, { width, height, num, den, info, codec = 'h264', alpha = false, source = null }) {
    const w = new Mp4Writer();
    Object.assign(w, { file, width, height, num, den, info, codec, alpha, samples: [], pos: 0 });
    w.fh = await fsp.open(file, 'w+');
    const type = codec === 'prores' ? box('ftyp', Buffer.from('qt  '), u32(0x200), Buffer.from('qt  ')) : box('ftyp', Buffer.from('isom'), u32(0x200), Buffer.from('isomiso2avc1mp41'));
    const own = source ? box('free', Buffer.from(SOURCE), u8(source.type.length), Buffer.from(source.type, 'latin1'), source.data) : Buffer.alloc(0);
    const head = Buffer.concat([type, own, u32(1), Buffer.from('mdat'), u64(0)]);
    w.mdat = head.length - 16; // its size is filled in at the end
    await w.write(head);
    return w;
  }
  async write(b) { await this.fh.write(b, 0, b.length, this.pos); this.pos += b.length; }
  // frame: its place on the timeline; frames may come out of order (the encoder decides)
  async add(data, { frame, key }) { this.samples.push({ size: data.length, frame, key: !!key, at: this.pos }); await this.write(data); }
  // Everything so far, again: a loop played `times` times in all.
  async repeat(times) {
    const one = [...this.samples];
    for (let t = 1; t < times; t++) for (const s of one) { const b = Buffer.alloc(s.size); await this.fh.read(b, 0, s.size, s.at); await this.add(b, { frame: s.frame + t * one.length, key: s.key }); }
  }
  async finish(avcC) {
    const S = this.samples, n = S.length;
    if (!n) throw new Error('no frames were made');
    const size = Buffer.alloc(8); size.writeBigUInt64BE(BigInt(this.pos - this.mdat)); await this.fh.write(size, 0, 8, this.mdat + 8);
    await this.write(this.moov(avcC && Buffer.from(avcC)));
    await this.fh.sync().catch(() => {}); await this.fh.close(); this.fh = null;
    return n;
  }
  async abort() { if (this.fh) await this.fh.close().catch(() => {}); this.fh = null; await fsp.rm(this.file, { force: true }).catch(() => {}); }

  moov(avcC) {
    const { samples: S, num, den, width, height } = this, n = S.length, length = n * den; // timescale num, one frame lasts den
    const shift = Math.max(0, ...S.map((s, i) => i - s.frame)), late = S.map((s, i) => (s.frame - i + shift) * den), reordered = late.some((x) => x !== late[0]);
    const runs = []; for (const x of late) { const l = runs[runs.length - 1]; if (l && l[1] === x) l[0]++; else runs.push([1, x]); }
    const keys = S.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
    const avc1 = () => box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width), u16(height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff),
      box('avcC', avcC), box('colr', Buffer.from('nclx'), u16(1), u16(1), u16(1), u8(0)), box('pasp', u32(1, 1)));
    const name = Buffer.alloc(32); name[0] = PRORES.length; name.write(PRORES, 1, 'latin1');
    const ap4h = () => box('ap4h', Buffer.alloc(6), u16(1), u16(0), u16(0), Buffer.from('sbox'), u32(0x200, 0x200), u16(width), u16(height), u32(0x480000, 0x480000, 0), u16(1), name, u16(this.alpha ? 32 : 24), u16(0xffff),
      box('fiel', u8(1, 0)), box('colr', Buffer.from('nclc'), u16(1), u16(1), u16(1)), box('pasp', u32(1, 1)));
    const mov = this.codec === 'prores';
    // The frames lie one after another; the index points to every second of them.
    const per = Math.max(1, Math.round(num / den)), chunks = []; for (let i = 0; i < n; i += per) chunks.push(S[i].at);
    const last = n - (chunks.length - 1) * per, big = chunks[chunks.length - 1] >= 2 ** 32;
    const stbl = box('stbl', full('stsd', 0, 0, u32(1), mov ? ap4h() : avc1()), full('stts', 0, 0, u32(1, n, den)),
      ...(reordered ? [full('ctts', 0, 0, u32(runs.length), ...runs.map((r) => u32(...r)))] : []),
      ...(mov ? [] : [full('stss', 0, 0, u32(keys.length), u32(...keys))]), full('stsc', 0, 0, chunks.length > 1 && last !== per ? u32(2, 1, per, 1, chunks.length, last, 1) : u32(1, 1, Math.min(n, per), 1)), full('stsz', 0, 0, u32(0, n), u32(...S.map((s) => s.size))), big ? full('co64', 0, 0, u32(chunks.length), ...chunks.map(u64)) : full('stco', 0, 0, u32(chunks.length, ...chunks)));
    const mdia = box('mdia', full('mdhd', 0, 0, u32(0, 0, num, length), u16(0x55c4), u16(0)), mov ? full('hdlr', 0, 0, Buffer.from('mhlrvide'), Buffer.alloc(12), u8(5), Buffer.from('Video')) : full('hdlr', 0, 0, u32(0), Buffer.from('vide'), Buffer.alloc(12), Buffer.from('Video\0')),
      box('minf', full('vmhd', 0, 1, Buffer.alloc(8)), ...(mov ? [full('hdlr', 0, 0, Buffer.from('dhlrurl '), Buffer.alloc(12), u8(4), Buffer.from('Data'))] : []), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl));
    const trak = box('trak', full('tkhd', 0, 3, u32(0, 0, 1, 0, length, 0, 0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width * 65536, height * 65536)),
      ...(reordered && shift ? [box('edts', full('elst', 0, 0, u32(1, length, shift * den, 0x10000)))] : []), mdia);
    const mvhd = full('mvhd', 0, 0, u32(0, 0, num, length, 0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(2));
    return box('moov', mvhd, trak, box('udta', box('sbox', Buffer.from(JSON.stringify(this.info || {}), 'utf8'))));
  }
}
module.exports = { Mp4Writer, SOURCE };
