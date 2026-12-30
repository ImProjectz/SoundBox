// Your own overlays, clips and images for the visuals browser: finds them in your folders and reads what
// an editor wants to know (length, size, codec, transparency) from the file headers, without decoding.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { guess, backgroundWords } = require('./visual-categories');
const { SOURCE } = require('./mp4-writer');
const fsp = fs.promises;

const VIDEO = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.mpg', '.mpeg', '.mxf', '.mts', '.m2ts', '.wmv', '.flv', '.ogv']);
const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
const isVisual = (ext) => VIDEO.has(ext) || IMAGE.has(ext);

// Codecs by the four letters an MP4 or MOV uses for them; true: it can hold transparency.
const CODECS = {
  avc1: ['H.264'], avc3: ['H.264'], hvc1: ['HEVC'], hev1: ['HEVC'], av01: ['AV1'], vp09: ['VP9'], mp4v: ['MPEG-4'], jpeg: ['MJPEG'], mjpa: ['MJPEG'],
  ap4h: ['ProRes 4444', true], ap4x: ['ProRes 4444 XQ', true], apch: ['ProRes 422 HQ'], apcn: ['ProRes 422'], apcs: ['ProRes 422 LT'], apco: ['ProRes Proxy'],
  AVdn: ['DNxHD'], AVdh: ['DNxHR'], CFHD: ['CineForm'], 'rle ': ['Animation', true], 'png ': ['PNG video', true], 'Hap5': ['HAP Alpha', true], Hap1: ['HAP'],
};

// ---------- MP4 / MOV ----------
async function readAt(fh, pos, len) { const b = Buffer.alloc(len), { bytesRead } = await fh.read(b, 0, len, pos); return bytesRead === len ? b : b.subarray(0, bytesRead); }
function* boxes(b, from, to) {
  for (let o = from; o + 8 <= to;) {
    let size = b.readUInt32BE(o), head = 8;
    const type = b.toString('latin1', o + 4, o + 8);
    if (size === 1 && o + 16 <= to) { size = Number(b.readBigUInt64BE(o + 8)); head = 16; } else if (size === 0) size = to - o;
    if (size < head || o + size > to) return;
    yield { type, start: o + head, end: o + size };
    o += size;
  }
}
async function probeMp4(fh, fileSize) {
  let src = null;
  for (let pos = 0, n = 0; pos + 8 <= fileSize && n < 200; n++) { // the index ('moov') can be at the start or the very end
    const h = await readAt(fh, pos, 16); if (h.length < 8) return null;
    let size = h.readUInt32BE(0); const type = h.toString('latin1', 4, 8);
    if (size === 1 && h.length === 16) size = Number(h.readBigUInt64BE(8)); else if (size === 0) size = fileSize - pos;
    if (size < 8) return null;
    if (type === 'free' && size > 24 && !src) { // made from a GIF by Soundbox: the GIF is still in there (mp4-writer.js)
      const x = await readAt(fh, pos + 8, 40), n = x[SOURCE.length], at = SOURCE.length + 1 + n;
      if (x.toString('latin1', 0, SOURCE.length) === SOURCE && n < 32 && size - 8 >= at) src = { type: x.toString('latin1', SOURCE.length + 1, at), at: pos + 8 + at, size: size - 8 - at };
    }
    if (type !== 'moov') { pos += size; continue; }
    if (size > 64e6) return null;
    const b = await readAt(fh, pos, size), out = { hasAudio: false, src };
    const sub = (box, t) => { for (const x of boxes(b, box.start, box.end)) if (x.type === t) return x; return null; };
    const time = (x) => { const v1 = b[x.start] === 1, scale = b.readUInt32BE(x.start + (v1 ? 20 : 12)), len = v1 ? Number(b.readBigUInt64BE(x.start + 24)) : b.readUInt32BE(x.start + 16); return scale ? len / scale : null; };
    for (const t of boxes(b, 8, b.length)) {
      if (t.type === 'mvhd') out.duration = time(t);
      if (t.type === 'udta') { const x = sub(t, 'sbox'); if (x && x.end - x.start < 4000) try { out.made = JSON.parse(b.toString('utf8', x.start, x.end)); } catch {} } // made by Soundbox: its settings (mp4-writer.js)
      if (t.type !== 'trak') continue;
      const mdia = sub(t, 'mdia'), hdlr = mdia && sub(mdia, 'hdlr'), kind = hdlr ? b.toString('latin1', hdlr.start + 8, hdlr.start + 12) : '';
      if (kind === 'soun') out.hasAudio = true;
      if (kind !== 'vide' || out.width) continue;
      const tkhd = sub(t, 'tkhd');
      if (tkhd) {
        let w = b.readUInt32BE(tkhd.end - 8) / 65536, hh = b.readUInt32BE(tkhd.end - 4) / 65536;
        if (b.readInt32BE(tkhd.end - 44) === 0) [w, hh] = [hh, w]; // filmed sideways (a phone held upright)
        out.width = Math.round(w); out.height = Math.round(hh);
      }
      const minf = sub(mdia, 'minf'), stbl = minf && sub(minf, 'stbl'), stsd = stbl && sub(stbl, 'stsd'), stts = stbl && sub(stbl, 'stts'), mdhd = sub(mdia, 'mdhd');
      if (stsd && stsd.end - stsd.start >= 16) {
        const cc = b.toString('latin1', stsd.start + 12, stsd.start + 16), c = CODECS[cc];
        out.codec = c ? c[0] : cc.trim();
        // 24 bits is plain colour, 32 has a transparency channel: only for codecs that can carry one
        const depth = stsd.start + 8 + 82 + 2 <= stsd.end ? b.readUInt16BE(stsd.start + 8 + 82) : 0;
        out.alpha = !!(c && c[1]) && (depth === 32 || depth === 0);
      }
      if (stts && mdhd) { // frames ÷ seconds
        let frames = 0; const cnt = b.readUInt32BE(stts.start + 4);
        for (let i = 0; i < cnt && stts.start + 8 + i * 8 + 8 <= stts.end; i++) frames += b.readUInt32BE(stts.start + 8 + i * 8);
        const sec = time(mdhd); if (sec > 0 && frames > 1) out.fps = Math.round(frames / sec * 100) / 100;
      }
    }
    return out;
  }
  return null;
}

// ---------- pictures ----------
// Moving pictures: how many there are and how long they last together. b: the whole file. As in browsers,
// one without a time shows for a tenth of a second.
const showFor = (ms) => (ms > 10 ? ms : 100) / 1000;
function moving(b, ext) {
  let n = 0, sec = 0, alpha = false;
  try {
    if (ext === '.gif') {
      const skip = (o) => { while (b[o]) o += b[o] + 1; return o + 1; };
      let o = 13 + (b[10] & 128 ? 3 << ((b[10] & 7) + 1) : 0), ms = 0, clear = false;
      while (o < b.length && b[o] !== 0x3b) {
        if (b[o] === 0x21) { if (b[o + 1] === 0xf9) { ms = b.readUInt16LE(o + 4) * 10; clear = !!(b[o + 3] & 1); } o = skip(o + 2); }
        else if (b[o] === 0x2c) {
          if (!n) alpha = clear || b.readUInt16LE(o + 5) < b.readUInt16LE(6) || b.readUInt16LE(o + 7) < b.readUInt16LE(8);
          n++; sec += showFor(ms); o = skip(o + 11 + (b[o + 9] & 128 ? 3 << ((b[o + 9] & 7) + 1) : 0));
        } else break;
      }
    } else if (ext === '.webp') {
      for (let o = 12; o + 8 <= b.length;) { const size = b.readUInt32LE(o + 4); if (b.toString('latin1', o, o + 4) === 'ANMF') { n++; sec += showFor(b.readUIntLE(o + 20, 3)); } o += 8 + size + (size & 1); }
    } else {
      for (let o = 8; o + 12 <= b.length;) { const size = b.readUInt32BE(o); if (b.toString('latin1', o + 4, o + 8) === 'fcTL') { n++; sec += showFor(b.readUInt16BE(o + 28) / (b.readUInt16BE(o + 30) || 100) * 1000); } o += 12 + size; }
    }
  } catch { /* cut off: what there is counts */ }
  return { frames: n, ...(n > 1 ? { duration: sec } : {}), ...(ext === '.gif' ? { alpha } : {}) };
}
function probeImage(b, ext) {
  if (ext === '.png' && b.length > 33 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), codec: 'PNG', alpha: b[25] === 4 || b[25] === 6 || b.includes('tRNS') };
  if (ext === '.gif' && b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8), codec: 'GIF' };
  if (ext === '.webp' && b.length > 30 && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), codec: 'WebP', alpha: !!(b[20] & 16) };
    if (t === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, codec: 'WebP' };
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff), codec: 'WebP', alpha: !!((v >> 28) & 1) }; }
  }
  if ((ext === '.jpg' || ext === '.jpeg') && b.length > 4 && b.readUInt16BE(0) === 0xffd8) {
    for (let o = 2; o + 9 < b.length;) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xff) { o++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: b.readUInt16BE(o + 7), height: b.readUInt16BE(o + 5), codec: 'JPEG' };
      o += 2 + b.readUInt16BE(o + 2);
    }
    return { codec: 'JPEG' };
  }
  return null;
}

async function probe(file, ext, size) {
  let fh = null;
  try {
    if (['.mp4', '.m4v', '.mov'].includes(ext)) { fh = await fsp.open(file, 'r'); return await probeMp4(fh, size); }
    if (IMAGE.has(ext)) {
      fh = await fsp.open(file, 'r');
      const head = await readAt(fh, 0, Math.min(size, 512 * 1024)), out = probeImage(head, ext);
      const moves = out && (ext === '.gif' || (ext === '.webp' && head.toString('latin1', 12, 16) === 'VP8X' && head[20] & 2) || (ext === '.png' && head.includes('acTL')));
      if (moves && size < 100e6) Object.assign(out, moving(size > head.length ? await readAt(fh, 0, size) : head, ext));
      // Editors read PNG and JPEG; the rest, and anything that moves, is turned into something they open (convert-worker.js)
      if (out && (ext === '.gif' || ext === '.webp' || out.duration)) out.anim = ext === '.png' ? 'image/png' : `image/${ext.slice(1)}`;
      return out;
    }
    if (ext === '.webm' || ext === '.mkv') { const m = await require('music-metadata').parseFile(file, { skipCovers: true }); return { duration: m.format.duration || null }; }
  } catch { /* a damaged or unusual file is still listed, without its details */ }
  finally { if (fh) await fh.close().catch(() => {}); }
  return null;
}

// ---------- folders ----------
async function walk(root, dir, out) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name), ext = path.extname(e.name).toLowerCase();
    if (e.isDirectory()) await walk(root, full, out);
    else if (e.isFile() && isVisual(ext)) out.push({ root, dir, full, ext });
  }
}
const V = 2; // goes up when more is read from the files: the lists kept from before are then read again
// Everything in the folders. Files that haven't changed since the last scan aren't read again.
async function scan(roots, indexFile) {
  let old = new Map();
  try { old = new Map(JSON.parse(await fsp.readFile(indexFile, 'utf8')).map((e) => [e.path, e])); } catch {}
  const found = [], seen = new Set();
  for (const root of roots) await walk(root, root, found);
  const files = found.filter((f) => { const k = process.platform === 'linux' ? f.full : f.full.toLowerCase(); return seen.has(k) ? false : seen.add(k); });
  const list = new Array(files.length); let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < files.length) {
      const k = i++, f = files[k];
      let st; try { st = await fsp.stat(f.full); } catch { continue; }
      const prev = old.get(f.full), same = prev && prev.v === V && prev.size === st.size && prev.mtime === st.mtimeMs;
      const p = same ? prev : (await probe(f.full, f.ext, st.size)) || {};
      const name = path.basename(f.full, path.extname(f.full)), rel = path.relative(f.root, f.dir);
      list[k] = {
        v: V, id: f.full, kind: 'local', media: IMAGE.has(f.ext) && !p.duration ? 'image' : 'video', path: f.full, url: pathToFileURL(f.full).href, title: name, ext: f.ext.slice(1),
        root: f.root, rel, size: st.size, mtime: st.mtimeMs, duration: p.duration || null, width: p.width || null, height: p.height || null,
        codec: p.codec || null, fps: p.fps || null, alpha: !!p.alpha, made: p.made && p.made.opts ? p.made : null, anim: p.anim || null, src: p.src || null,
        cats: guess(name, rel.split(path.sep).reverse().join(' '), path.basename(f.root), f.ext === '.gif' || p.src ? 'gif' : ''), bg: p.alpha ? 'alpha' : p.made && p.made.opts ? (['black', 'grey'].includes(p.made.bg) ? p.made.bg : null) : backgroundWords(`${name} ${rel}`, f.ext.slice(1)),
      };
    }
  }));
  const out = list.filter(Boolean);
  try { const tmp = indexFile + '.tmp'; await fsp.writeFile(tmp, JSON.stringify(out)); await fsp.rename(tmp, indexFile); } catch {}
  return out;
}

module.exports = { scan, probe, isVisual, VIDEO, IMAGE };
