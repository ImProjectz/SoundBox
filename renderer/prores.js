// Writes pictures as ProRes 4444: the video format with transparency that DaVinci Resolve, Premiere Pro
// and Final Cut Pro all open. Used for stickers and GIFs (convert-worker.js), so there is nothing extra
// to install. Follows the published description of the format (SMPTE RDD 36).
//
//   const enc = new SBProRes(width, height, { alpha: true });
//   const frame = enc.encode(rgba);   // one picture, 8 bits per colour, colours not multiplied by alpha
//
// Every picture stands on its own. It is cut into slices of up to eight 16×16 blocks next to each other;
// a slice holds Y, Cb and Cr (8×8 cosine transforms, rounded, then packed) and the transparency (lossless).
/* exported SBProRes */
'use strict';
const SBProRes = (() => {
  // The order of the 64 frequencies in a block, from coarse to fine.
  const SCAN = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31,
    32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
  // Which code a number is written with depends on the number before it.
  const DC_FIRST = 0xb8, DC = [0x04, 0x28, 0x28, 0x4d, 0x4d, 0x70, 0x70];
  const RUN = [0x06, 0x06, 0x05, 0x05, 0x04, 0x29, 0x29, 0x29, 0x29, 0x28, 0x28, 0x28, 0x28, 0x28, 0x28, 0x4c];
  const LEVEL = [0x04, 0x0a, 0x05, 0x06, 0x04, 0x28, 0x28, 0x28, 0x28, 0x4c];
  const WEIGHT = 4;                                 // the same for every frequency: drawings and lettering have hard edges
  const STEPS = [4, 6, 8, 12, 16, 24, 32, 48]; // how coarsely a slice is rounded; the first one that fits is used (4 can't be told from the original)
  const ROOM = 400;                                 // bytes per 16×16 block for the colours, on the generous side of what ProRes 4444 files use

  class Bits {
    constructor(size) { this.b = new Uint8Array(size); this.at = 0; this.acc = 0; this.n = 0; }
    put(v, len) { // up to 24 bits at once
      if (len > 16) { this.put(v >>> 16, len - 16); v &= 0xffff; len = 16; }
      this.acc = (this.acc << len) | v; this.n += len;
      while (this.n >= 8) { this.n -= 8; this.b[this.at++] = this.acc >>> this.n; }
      this.acc &= (1 << this.n) - 1;
    }
    align() { if (this.n) { this.b[this.at++] = this.acc << (8 - this.n); this.n = 0; this.acc = 0; } }
    // A number, short when it's small: first unary with a few plain bits, then exponential.
    code(v, book) {
      const sw = book & 3, exp = (book >> 2) & 7, rice = book >> 5, limit = (sw + 1) << rice;
      if (v < limit) { const q = v >> rice; this.put(1, q + 1); if (rice) this.put(v & ((1 << rice) - 1), rice); return; }
      const x = v - limit + (1 << exp), top = 31 - Math.clz32(x);
      const len = 2 * top + 2 + sw - exp;
      if (len > 24) { this.put(0, len - 24); this.put(x, 24); } else this.put(x, len);
    }
  }

  // 8×8 cosine transform, in place; rows then columns.
  const C = Array.from({ length: 8 }, (_, k) => Math.cos(k * Math.PI / 16) / 2), R = Math.SQRT1_2 / 2;
  function pass(d, o, s) {
    const a0 = d[o] + d[o + 7 * s], a1 = d[o + s] + d[o + 6 * s], a2 = d[o + 2 * s] + d[o + 5 * s], a3 = d[o + 3 * s] + d[o + 4 * s];
    const b0 = d[o] - d[o + 7 * s], b1 = d[o + s] - d[o + 6 * s], b2 = d[o + 2 * s] - d[o + 5 * s], b3 = d[o + 3 * s] - d[o + 4 * s];
    const e0 = a0 + a3, e1 = a1 + a2, e2 = a0 - a3, e3 = a1 - a2;
    d[o] = (e0 + e1) * R; d[o + 4 * s] = (e0 - e1) * R;
    d[o + 2 * s] = e2 * C[2] + e3 * C[6]; d[o + 6 * s] = e2 * C[6] - e3 * C[2];
    d[o + s] = b0 * C[1] + b1 * C[3] + b2 * C[5] + b3 * C[7];
    d[o + 3 * s] = b0 * C[3] - b1 * C[7] - b2 * C[1] - b3 * C[5];
    d[o + 5 * s] = b0 * C[5] - b1 * C[1] + b2 * C[7] + b3 * C[3];
    d[o + 7 * s] = b0 * C[7] - b1 * C[5] + b2 * C[3] - b3 * C[1];
  }

  return class {
    constructor(width, height, { alpha = true } = {}) {
      Object.assign(this, { width, height, alpha, mw: (width + 15) >> 4, mh: (height + 15) >> 4 });
      const W = this.mw * 16, H = this.mh * 16; this.stride = W;
      this.planes = [0, 1, 2].map(() => new Float32Array(W * H)); this.a = alpha ? new Uint8Array(W * H) : null;
      this.coef = [0, 1, 2].map(() => new Float32Array(32 * 64)); this.q = new Int32Array(32 * 64);
      this.slices = []; // [first block column, how many], the same in every row
      for (let x = 0, n = 8; x < this.mw; x += n) { while (this.mw - x < n) n >>= 1; this.slices.push([x, n]); }
      this.out = new Bits(4096 + this.mw * this.mh * 4096);
    }
    // RGB → Y, Cb, Cr for HD video (BT.709, video levels) in 12 bits. The edge is repeated to fill the last blocks.
    load(px) {
      const { width: w, height: h, stride: W, planes: [Y, U, V], a: A } = this, H = this.mh * 16;
      for (let y = 0; y < h; y++) {
        let p = y * w * 4, o = y * W;
        for (let x = 0; x < w; x++, p += 4, o++) {
          const r = px[p], g = px[p + 1], b = px[p + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          Y[o] = 256 + l * (3504 / 255); U[o] = 2048 + (b - l) * (3584 / 255 / 1.8556); V[o] = 2048 + (r - l) * (3584 / 255 / 1.5748);
          if (A) A[o] = px[p + 3];
        }
        for (const P of A ? [Y, U, V, A] : [Y, U, V]) for (let x = w; x < W; x++) P[y * W + x] = P[y * W + w - 1];
      }
      for (let y = h; y < H; y++) for (const P of A ? [Y, U, V, A] : [Y, U, V]) P.copyWithin(y * W, (h - 1) * W, h * W);
    }
    // A plane's part of a slice, as frequencies. Colour blocks run down first, brightness blocks across.
    transform(c, mx, my, n) {
      const P = this.planes[c], F = this.coef[c], W = this.stride; let o = 0;
      for (let m = 0; m < n; m++) for (let k = 0; k < 4; k++, o += 64) {
        const [bx, by] = c ? [k >> 1, k & 1] : [k & 1, k >> 1];
        let s = (my * 16 + by * 8) * W + (mx + m) * 16 + bx * 8, flat = true; const v0 = P[s];
        for (let y = 0; y < 8; y++, s += W) for (let x = 0; x < 8; x++) { const v = P[s + x]; F[o + y * 8 + x] = v; if (v !== v0) flat = false; }
        if (flat) { F.fill(0, o, o + 64); F[o] = v0 * 8 - 16384; continue; }
        for (let y = 0; y < 8; y++) pass(F, o + y * 8, 1);
        for (let x = 0; x < 8; x++) pass(F, o + x, 8);
        F[o] -= 16384;
      }
    }
    plane(c, n, step) {
      const F = this.coef[c], Q = this.q, out = this.out, blocks = n * 4, k = 1 / (WEIGHT * step), from = out.at;
      for (let i = 0; i < blocks * 64; i++) Q[i] = Math.round(F[i] * k);
      let prev = Q[0], code = 5, neg = false;
      out.code(prev < 0 ? -2 * prev - 1 : 2 * prev, DC_FIRST);
      for (let b = 1; b < blocks; b++) { // each block's average, as the step from the one before
        const d = Q[b * 64] - prev, s = d < 0; prev = Q[b * 64];
        const next = d ? 2 * Math.abs(d) - (s !== neg ? 1 : 0) : 0;
        out.code(next, DC[Math.min(code, 6)]); code = next; neg = d ? s : false;
      }
      let run = 0, lastRun = 4, lastLevel = 2;
      for (let i = 1; i < 64; i++) { // then the detail: how many zeros, and the value after them
        const at = SCAN[i];
        for (let b = 0; b < blocks; b++) {
          const v = Q[b * 64 + at]; if (!v) { run++; continue; }
          const l = Math.abs(v);
          out.code(run, RUN[Math.min(lastRun, 15)]); out.code(l - 1, LEVEL[Math.min(lastLevel, 9)]); out.put(v < 0 ? 1 : 0, 1);
          lastRun = run; lastLevel = l; run = 0;
        }
      }
      out.align();
      return out.at - from;
    }
    transparency(mx, my, n) { // steps between neighbours and how long each value lasts, row by row
      const A = this.a, W = this.stride, out = this.out; let prev = 255, run = -1;
      const lasts = () => { if (run > 0) { out.put(0, 1); if (run < 16) out.put(run, 4); else out.put(run, 15); } else out.put(1, 1); };
      for (let y = 0; y < 16; y++) for (let x = 0, s = (my * 16 + y) * W + mx * 16; x < n * 16; x++) {
        const v = A[s + x]; if (run >= 0 && v === prev) { run++; continue; }
        if (run >= 0) lasts();
        out.put(1, 1); out.put(((v - prev) * 257) & 0xffff, 16); prev = v; run = 0; // 8 bits spread over 16
      }
      if (run > 0) lasts();
      out.align();
    }
    encode(px) {
      const { width, height, alpha, out, slices, mh } = this, b = out.b;
      const u16 = (at, v) => { b[at] = v >> 8; b[at + 1] = v; }, u32 = (at, v) => { u16(at, v >>> 16); u16(at + 2, v & 0xffff); };
      this.load(px);
      out.at = 0; out.n = 0; out.acc = 0;
      b.fill(0, 0, 184); // the frame's header: 8 + 148, then the picture's: 8
      b.set([0x69, 0x63, 0x70, 0x66], 4); u16(8, 148); u16(10, 1); b.set([0x73, 0x62, 0x6f, 0x78], 12); // 'icpf', version, 'sbox'
      u16(16, width); u16(18, height); b[20] = 0xc0; b[22] = 1; b[23] = 1; b[24] = 1; b[25] = alpha ? 0x42 : 0x40; b[27] = 3; // 4:4:4, progressive, BT.709, 16-bit transparency
      b.fill(WEIGHT, 28, 156);
      const count = slices.length * mh, pic = 156, index = pic + 8;
      b[pic] = 0x40; u16(pic + 5, count); b[pic + 7] = 0x30; // slices of eight blocks
      out.at = index + count * 2;
      let i = 0, k = 0;
      for (let my = 0; my < mh; my++) for (const [mx, n] of slices) {
        const at = out.at; let sizes;
        for (let c = 0; c < 3; c++) this.transform(c, mx, my, n);
        const pack = () => { out.at = at + 8; sizes = [0, 1, 2].map((c) => this.plane(c, n, STEPS[k])); return sizes[0] + sizes[1] + sizes[2] <= n * ROOM; };
        // The finest rounding that fits. Neighbours are alike, so the search starts at the last one's.
        if (pack()) { while (k > 0) { k--; if (!pack()) { k++; pack(); break; } } } else while (k < STEPS.length - 1) { k++; if (pack()) break; }
        b[at] = 0x40; b[at + 1] = STEPS[k]; sizes.forEach((s, c) => u16(at + 2 + c * 2, s));
        if (alpha) this.transparency(mx, my, n);
        u16(index + i++ * 2, out.at - at);
      }
      u32(pic + 1, out.at - pic); u32(0, out.at);
      return b.slice(0, out.at);
    }
  };
})();
if (typeof module !== 'undefined') module.exports = SBProRes;
