// Makes an overlay into video, in the background: draws every frame (overlays.js), turns it into the
// colours of HD video, and hands it to the encoder that's built into the app. The encoded frames go to
// the window, which passes them on to be written to disk (src/mp4-writer.js).
/* global importScripts, SBOverlays, VideoEncoder, VideoFrame */
'use strict';
importScripts('overlays.js');

const acks = []; let written = 0, stop = false, attempt = 0;
self.onmessage = (e) => {
  const m = e.data;
  if (m.cmd === 'make') make(m.opts).then(() => postMessage({ done: true }), (err) => postMessage({ error: String((err && err.message) || err), stopped: stop }));
  else if (m.cmd === 'ack') { if (m.attempt !== attempt) return; written = m.n; while (acks.length && acks[0].until <= written) acks.shift().go(); }
  else if (m.cmd === 'stop') { stop = true; acks.forEach((a) => a.go()); }
};

// RGB → YUV 4:2:0, BT.709 at video levels: what editing programs expect of HD and 4K. The browser's own
// conversion uses the old standard-definition colours, which shifts oranges and reds.
function toYuv(px, w, h, out) {
  const cw = w >> 1, U = w * h, V = U + cw * (h >> 1);
  for (let y = 0; y < h; y += 2) {
    let p = y * w * 4, q = p + w * 4, a = y * w, b = a + w, c = (y >> 1) * cw;
    for (let x = 0; x < w; x += 2) {
      const r0 = px[p], g0 = px[p + 1], b0 = px[p + 2], r1 = px[p + 4], g1 = px[p + 5], b1 = px[p + 6], r2 = px[q], g2 = px[q + 1], b2 = px[q + 2], r3 = px[q + 4], g3 = px[q + 5], b3 = px[q + 6];
      // ×65536: 0.2126, 0.7152, 0.0722 scaled to 16…235
      out[a++] = (11966 * r0 + 40254 * g0 + 4064 * b0 + 1081344) >> 16; out[a++] = (11966 * r1 + 40254 * g1 + 4064 * b1 + 1081344) >> 16;
      out[b++] = (11966 * r2 + 40254 * g2 + 4064 * b2 + 1081344) >> 16; out[b++] = (11966 * r3 + 40254 * g3 + 4064 * b3 + 1081344) >> 16;
      const R = r0 + r1 + r2 + r3, G = g0 + g1 + g2 + g3, B = b0 + b1 + b2 + b3;
      out[U + c] = (-6596 * R - 22189 * G + 28784 * B + 33685504) >> 18; out[V + c] = (28784 * R - 26145 * G - 2639 * B + 33685504) >> 18; c++;
      p += 8; q += 8;
    }
  }
}

// H.264 levels: [name, blocks per picture, blocks per second, megabits per second]. Players look at this to
// see whether they can keep up, so it has to cover the size, the frame rate and the bitrate.
const LEVELS = [['28', 8192, 245760, 20], ['29', 8192, 245760, 50], ['2a', 8704, 522240, 50], ['32', 22080, 589824, 135], ['33', 36864, 983040, 240], ['34', 36864, 2073600, 240]];
function levelFor(o, fps, bitrate) {
  const blocks = Math.ceil(o.w / 16) * Math.ceil(o.h / 16), l = LEVELS.find((x) => blocks <= x[1] && blocks * fps <= x[2] && bitrate <= x[3] * 1e6);
  return (l || LEVELS[LEVELS.length - 1])[0];
}
// The encoder's options for this size, best first; the first one that really works is used.
async function configs(o, fps) {
  const level = levelFor(o, fps, SBOverlays.bitrate(o)), out = [];
  for (const hardwareAcceleration of ['no-preference', 'prefer-software']) for (const profile of ['6400', '4d00', '42e0']) {
    const c = { codec: `avc1.${profile}${level}`, width: o.w, height: o.h, bitrate: SBOverlays.bitrate(o), bitrateMode: 'variable', framerate: fps, latencyMode: 'quality', hardwareAcceleration, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) out.push(c); } catch {}
  }
  return out;
}

async function make(opts) {
  const o = SBOverlays.clean(opts), m = SBOverlays.make(o), list = await configs(o, m.fps);
  if (!list.length) throw new Error('this computer can\'t encode video at this size');
  let last = null;
  for (const c of list) {
    try { await encode(o, m, c); return; } catch (e) { if (stop) throw e; last = e; attempt++; written = 0; acks.length = 0; postMessage({ restart: true, attempt }); } // e.g. a graphics card that says yes and then can't
  }
  throw last;
}
async function encode(o, m, config) {
  const cv = new OffscreenCanvas(o.w, o.h), g = cv.getContext('2d', { alpha: false, willReadFrequently: true });
  const yuv = new Uint8Array(o.w * o.h * 1.5), every = Math.max(1, Math.round(m.fps)), us = 1e6 * m.den / m.num;
  let failed = null, n = 0, told = false;
  const enc = new VideoEncoder({
    error: (e) => { failed = e; },
    output: (chunk, meta) => {
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); n++;
      const msg = { chunk: data, key: chunk.type === 'key', frame: Math.round(chunk.timestamp / us) };
      if (d && !told) { told = true; msg.avcC = new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer, d.byteOffset || 0, d.byteLength).slice(); }
      postMessage(msg, [data.buffer]);
    },
  });
  try {
    enc.configure(config);
    for (let i = 0; i < m.frames; i++) {
      if (stop) throw new Error('stopped');
      if (failed) throw failed;
      m.draw(g, i);
      toYuv(g.getImageData(0, 0, o.w, o.h).data, o.w, o.h, yuv);
      const f = new VideoFrame(yuv, { format: 'I420', codedWidth: o.w, codedHeight: o.h, timestamp: Math.round(i * us), duration: Math.round(us), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
      enc.encode(f, { keyFrame: i % every === 0 }); f.close();
      while (enc.encodeQueueSize > 4 && !failed && !stop) await new Promise((r) => setTimeout(r, 2));
      if (n - written > 30) await new Promise((go) => acks.push({ until: n - 15, go })); // don't outrun the disk
      if (i % 3 === 0) { postMessage({ progress: (i + 1) / m.frames }); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush();
    if (failed) throw failed;
    if (n !== m.frames) throw new Error(`the encoder skipped frames (${n} of ${m.frames})`);
    if (!told) throw new Error('the encoder gave no settings');
  } finally { if (enc.state !== 'closed') enc.close(); }
}
