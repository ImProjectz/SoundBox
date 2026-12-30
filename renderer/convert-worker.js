// Turns a GIF, sticker or other moving picture into a clip every editing program opens: ProRes 4444 with
// its transparency kept (prores.js), at one steady frame rate. Runs in the background. The finished frames
// go to the window, which passes them on to be written to disk (src/mp4-writer.js).
//
//   in:  { cmd: 'convert', data, type, num, den }   the file's bytes, and the frame rate as a fraction
//   out: { info }, then { frame, at, copies }… and { done }; a picture that doesn't move gives { still }
//        (a PNG) instead. After { info } and every { frame } it waits for { cmd: 'next' }.
/* global importScripts, SBProRes, ImageDecoder */
'use strict';
importScripts('prores.js');

const MOST = 3840 * 2160; // larger moving pictures are made smaller
let next = null; const wait = () => new Promise((r) => { next = r; });
self.onmessage = ({ data: m }) => {
  if (m.cmd === 'convert') convert(m).then(() => postMessage({ done: true }), (e) => postMessage({ error: String((e && e.message) || e) }));
  else if (m.cmd === 'next') next();
};

async function convert({ data, type, num, den }) {
  if (!(await ImageDecoder.isTypeSupported(type))) throw new Error('this kind of picture can\'t be read');
  const dec = new ImageDecoder({ data, type }); await dec.tracks.ready; await dec.completed;
  const count = dec.tracks.selectedTrack.frameCount, at = async (i) => (await dec.decode({ frameIndex: i })).image;
  const first = await at(0), w0 = first.displayWidth, h0 = first.displayHeight, k = Math.min(1, Math.sqrt(MOST / (w0 * h0))); first.close();
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), W = w + (w & 1), H = h + (h & 1); // editors like even sizes
  const cv = new OffscreenCanvas(count > 1 ? W : w0, count > 1 ? H : h0), g = cv.getContext('2d', { willReadFrequently: true });

  // First look: how long each picture shows, and whether you can see through any of it.
  const ends = []; let total = 0, alpha = false;
  for (let i = 0; i < count; i++) {
    const p = await at(i), us = p.duration > 10000 ? p.duration : 100000; // no time given: a tenth of a second, as in browsers
    ends.push(total += us);
    if (!alpha) { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(p, 0, 0, count > 1 ? w : w0, count > 1 ? h : h0); const px = new Uint32Array(g.getImageData(0, 0, count > 1 ? w : w0, count > 1 ? h : h0).data.buffer); alpha = px.some((v) => v >>> 24 !== 255); }
    p.close();
  }
  if (count < 2) { const png = await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer(); postMessage({ still: png }, [png]); return; }

  // GIFs change picture whenever they like; video doesn't. The whole loop is fitted to a whole number of
  // frames, so it still repeats without a jump.
  const fps = num / den, frames = Math.max(2, Math.round(total / 1e6 * fps)), list = [];
  for (let i = 0, s = 0; i < frames; i++) {
    const t = (i + 0.5) * total / frames; while (ends[s] <= t && s < count - 1) s++;
    const l = list[list.length - 1]; if (l && l.s === s) l.copies++; else list.push({ s, at: i, copies: 1 });
  }
  postMessage({ info: { width: W, height: H, alpha, frames } });
  await wait();

  const enc = new SBProRes(W, H, { alpha });
  for (const [n, f] of list.entries()) {
    const p = await at(f.s);
    g.clearRect(0, 0, W, H); g.drawImage(p, 0, 0, w, h); p.close();
    if (!alpha && W > w) g.drawImage(cv, w - 1, 0, 1, H, w, 0, 1, H); // the extra row or column repeats the edge…
    if (!alpha && H > h) g.drawImage(cv, 0, h - 1, W, 1, 0, h, W, 1); // …or stays see-through
    const out = enc.encode(g.getImageData(0, 0, W, H).data);
    postMessage({ frame: out, at: f.at, copies: f.copies, progress: (n + 1) / list.length }, [out.buffer]);
    await wait(); // until it's on disk
  }
}
