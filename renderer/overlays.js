// Overlays Soundbox makes itself: film grain, dust, light leaks, VHS… drawn in code, frame by frame, on
// a canvas. Used for the pictures and the live preview in the visuals browser (visuals.js), and for the
// finished file in a background worker (overlay-worker.js), so what you see is what you get.
//
// Everything is measured in u (1/1080 of the height), so an overlay looks the same at every size.
// Movement goes round in whole circles over the length of the clip: it loops without a jump. The same
// settings and seed always give the same overlay.
(function (root) {
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const mod = (a, b) => ((a % b) + b) % b;
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const mixSeed = (a, b) => (Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b + 0x7f4a7c15, 1597334677)) >>> 0;
  const canvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const gauss = (r) => (r() + r() + r() + r() - 2) * 1.73; // close enough to a bell curve, mean 0, spread 1

  // Smooth wandering between -1 and 1 that ends where it began. hz: about how often it goes up and down.
  function wave(r, hz, dur) {
    const p = [1, 0.6, 0.35].map((a, i) => ({ a, c: Math.max(1, Math.round(hz * dur * (i + 0.6 + r() * 0.8))), ph: r() }));
    return (t) => p.reduce((s, q) => s + q.a * Math.sin(TAU * (q.c * t + q.ph)), 0) / 1.5;
  }
  // Square pictures of noise, drawn in a new place on every frame.
  function noise(r, count, size, px) {
    return Array.from({ length: count }, () => {
      const c = canvas(size, size), g = c.getContext('2d'), d = g.createImageData(size, size), b = d.data;
      px(b, size); for (let i = 3; i < b.length; i += 4) b[i] = 255;
      g.putImageData(d, 0, 0); return c;
    });
  }
  function drawNoise(g, tiles, r, w, h, sx, sy = sx) {
    const t = tiles[Math.floor(r() * tiles.length)], fx = r() < 0.5 ? -1 : 1, fy = r() < 0.5 ? -1 : 1;
    g.save(); g.imageSmoothingEnabled = sx > 1.05 || sy > 1.05;
    g.setTransform(sx * fx, 0, 0, sy * fy, Math.floor(r() * t.width) * sx, Math.floor(r() * t.height) * sy);
    g.fillStyle = g.createPattern(t, 'repeat');
    const W = w / sx + t.width * 2, H = h / sy + t.height * 2; g.fillRect(-W, -H, W * 2, H * 2); g.restore();
  }
  // A soft spot of light, brightest in the middle.
  function spot(g, x, y, rx, ry, rgb, a) {
    if (a <= 0.002) return;
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [s, k] of [[0, 1], [0.15, 0.93], [0.3, 0.75], [0.45, 0.52], [0.6, 0.3], [0.75, 0.13], [0.88, 0.04], [1, 0]]) q.addColorStop(s, `rgba(${rgb},${(a * k).toFixed(4)})`);
    g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore();
  }
  // Wide soft light in 8 bits shows steps: a little noise that only darkens what's lit hides them.
  const dither = (r, small) => noise(r, 4, small ? 128 : 512, (b) => { for (let i = 0; i < b.length; i += 4) b[i] = b[i + 1] = b[i + 2] = 255 - Math.floor(r() * 16); });
  const multiplyNoise = (g, tiles, r, w, h) => { g.save(); g.globalCompositeOperation = 'multiply'; drawNoise(g, tiles, r, w, h, 1); g.restore(); };
  const black = (g, w, h) => { g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); };

  // ---------- film ----------
  function grain(o, { w, h, u, small }) {
    const r = rng(o.seed), sigma = 3 + o.amount * 0.27, size = small ? 256 : 1024, colour = o.color === 'colour';
    const tiles = noise(r, small ? 5 : 7, size, (b, n) => {
      const field = () => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = gauss(r); const s = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, l = y * n + ((x + n - 1) % n), t = ((y + n - 1) % n) * n + x; s[i] = a[i] * 0.72 + (a[l] + a[t] + a[((y + n - 1) % n) * n + ((x + n - 1) % n)]) * 0.42; } return s; }; // grains clump a little
      const l = field(), c = colour ? [field(), field()] : null;
      for (let i = 0, p = 0; i < l.length; i++, p += 4) { const v = 128 + l[i] * sigma; if (c) { b[p] = v + c[0][i] * sigma * 0.5; b[p + 1] = v - (c[0][i] + c[1][i]) * sigma * 0.2; b[p + 2] = v + c[1][i] * sigma * 0.55; } else b[p] = b[p + 1] = b[p + 2] = v; }
    });
    const s = Math.max(1, u * { fine: 0.85, mid: 1.6, big: 2.7 }[o.look]);
    return (g, i) => { g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h); drawNoise(g, tiles, rng(mixSeed(o.seed, i)), w, h, s); };
  }
  function dust(o, { w, h, u, fps, dur, frames }) {
    const r = rng(o.seed), k = o.amount / 100, tone = { warm: '255,244,224', white: '255,255,255' }[o.color];
    const lines = Array.from({ length: Math.round(1 + k * 5) }, () => ({ x: r(), w: wave(r, 0.5, dur), on: wave(r, 0.35, dur), a: 0.25 + r() * 0.5, t: 0.6 + r() * 1.1, cut: r() * 0.4 }));
    const film = Math.max(1, Math.round(fps / 24)); // dirt sits on one film frame
    return (g, i) => {
      black(g, w, h); const f = Math.floor(i / film), q = rng(mixSeed(o.seed, f)), t = i / frames;
      g.fillStyle = `rgba(${tone},${(q() * 0.02 * k).toFixed(4)})`; g.fillRect(0, 0, w, h);
      for (let n = Math.round((2 + k * 46) * (0.3 + q() * 1.1)); n--;) { // specks
        const x = q() * w, y = q() * h, s = u * (1.1 + Math.pow(q(), 4) * 15), a = 0.45 + q() * 0.55, c = 5 + Math.floor(q() * 4);
        for (const [m, al] of [[1.45, 0.3], [1, 1]]) { g.fillStyle = `rgba(${tone},${(a * al).toFixed(3)})`; g.beginPath(); const v = rng(mixSeed(o.seed + n, f)); for (let j = 0; j < c; j++) { const an = j / c * TAU, d = s * m * (0.55 + v() * 0.75); g.lineTo(x + Math.cos(an) * d * (1 + v() * 0.5), y + Math.sin(an) * d); } g.closePath(); g.fill(); }
      }
      const slow = rng(mixSeed(o.seed ^ 77, Math.floor(f / 2))); // hairs stay a moment longer
      if (slow() < 0.15 + k * 0.5) for (let n = 1 + Math.floor(slow() * 2 * k); n--;) {
        const x = slow() * w, y = slow() * h, L = u * (50 + slow() * 190), an = slow() * TAU, p = (d, off) => [x + Math.cos(an) * L * d - Math.sin(an) * L * off, y + Math.sin(an) * L * d + Math.cos(an) * L * off];
        g.strokeStyle = `rgba(${tone},${(0.45 + slow() * 0.45).toFixed(3)})`; g.lineWidth = Math.max(0.8, u * (1 + slow() * 1.4)); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(...p(0.3, slow() - 0.5), ...p(0.7, slow() - 0.5), ...p(1, (slow() - 0.5) * 0.5)); g.stroke();
      }
      for (const l of lines) { // scratches from the projector gate
        const a = clamp(l.on(t) + 0.15) * l.a * (0.5 + q() * 0.5); if (a < 0.03) continue;
        const x = mod(l.x + l.w(t) * 0.02, 1) * w + (q() - 0.5) * u * 2, y0 = q() < l.cut ? q() * h * 0.7 : 0, y1 = q() < l.cut ? h * (0.4 + q() * 0.6) : h;
        g.fillStyle = `rgba(${tone},${a.toFixed(3)})`; g.fillRect(x, y0, Math.max(0.7, l.t * u), y1 - y0);
      }
    };
  }

  // ---------- light ----------
  const LIGHT = { warm: ['255,92,20', '255,44,40', '255,176,60', '255,226,160'], gold: ['255,170,40', '255,205,96', '255,120,24', '255,240,190'], pink: ['255,40,130', '120,60,255', '255,120,90', '255,190,230'], cool: ['30,120,255', '40,220,230', '110,80,255', '200,235,255'], white: ['255,250,240', '235,240,255', '255,236,214', '255,255,255'] };
  const HEX = { warm: '#ff6a20', gold: '#ffbe45', pink: '#ff3c94', cool: '#2f86ff', white: '#f4f1ea' };
  function leaks(o, { w, h, dur, frames, small }) {
    const r = rng(o.seed), k = o.amount / 100, pal = LIGHT[o.color], hz = 0.05 + o.speed / 100 * 0.35, div = small ? 2 : Math.max(2, Math.round(h / 360)), c = canvas(w / div, h / div), q = c.getContext('2d'), W = c.width, H = c.height;
    const side = r() < 0.5 ? 0 : 1; // light comes in mostly from one side, like a badly closed camera back
    const L = Array.from({ length: 6 }, (_, i) => { const edge = i < 4 ? side : 1 - side, tall = i % 3 === 1; return { x: edge ? 1 + r() * 0.1 : -r() * 0.1, y: r(), rx: tall ? 0.12 + r() * 0.1 : 0.26 + r() * 0.34, ry: tall ? 0.8 + r() * 0.5 : 0.4 + r() * 0.5, c: pal[i % 4], wx: wave(r, hz, dur), wy: wave(r, hz, dur), on: wave(r, hz * 1.3, dur), a: i < 4 ? 1 : 0.55 }; });
    const flick = wave(r, 3, dur), d = dither(r, small);
    return (g, i) => {
      const t = i / frames; black(q, W, H); q.globalCompositeOperation = 'screen';
      for (const l of L) { const a = clamp(l.on(t) * 0.55 + 0.5) * l.a * (0.3 + k * 1.1) * (0.94 + 0.06 * flick(t)); spot(q, (l.x + l.wx(t) * 0.12) * W, (l.y + l.wy(t) * 0.25) * H, l.rx * W, l.ry * H, l.c, clamp(a)); }
      black(g, w, h); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); multiplyNoise(g, d, rng(mixSeed(o.seed, i)), w, h);
    };
  }
  function burn(o, { w, h, frames, small }) {
    const r = rng(o.seed), pal = LIGHT[o.color], div = small ? 2 : Math.max(2, Math.round(h / 360)), c = canvas(w / div, h / div), q = c.getContext('2d'), W = c.width, H = c.height, from = r() < 0.5 ? 0 : 1, d = dither(r, small);
    const B = Array.from({ length: 22 }, () => { const x = r(); return { x: from ? 1 - x : x, y: r(), at: 0.06 + x * 0.36 + r() * 0.1, s: 0.22 + r() * 0.42, sq: 0.6 + r() * 0.9, dx: (r() - 0.3) * 0.25 * (from ? -1 : 1), c: pal[Math.floor(r() * 3)] }; });
    const soft = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
    return (g, i) => {
      const p = frames > 1 ? i / (frames - 1) : 0, k = 0.55 + o.amount / 100 * 0.45; black(q, W, H); q.globalCompositeOperation = 'screen'; // adding up would clip to a hard yellow
      const fade = soft(p / 0.08) * soft((1 - p) / 0.14); // starts and ends on black, so it can sit over a cut
      for (const b of B) {
        const a = soft((p - b.at) / 0.2) * soft((0.98 - b.at * 0.35 - p) / 0.3) * fade * k; if (a <= 0) continue;
        const s = b.s * (0.5 + soft((p - b.at) / 0.45)), x = (b.x + b.dx * p) * W, y = b.y * H;
        spot(q, x, y, s * W, s * W * b.sq, b.c, a * 0.85); spot(q, x, y, s * W * 0.5, s * W * 0.46 * b.sq, pal[2], a * 0.62); spot(q, x, y, s * W * 0.24, s * W * 0.22 * b.sq, pal[3], a * 0.75);
      }
      const flash = Math.pow(soft(1 - Math.abs(p - 0.5) / 0.17), 1.4) * k * 1.05; // the middle is all light: put the cut there
      if (flash > 0) { q.fillStyle = `rgba(${pal[3]},${clamp(flash).toFixed(3)})`; q.fillRect(0, 0, W, H); }
      black(g, w, h); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); multiplyNoise(g, d, rng(mixSeed(o.seed, i)), w, h);
    };
  }
  // Round lights and specks that drift by.
  function floating(o, { w, h, u, dur, frames }, tiny) {
    const r = rng(o.seed), k = o.amount / 100, pal = LIGHT[o.color], v = 0.012 + o.speed / 100 * 0.09;
    const sprite = (rgb) => { const c = canvas(160, 160), g = c.getContext('2d'); if (tiny) spot(g, 80, 80, 80, 80, rgb, 1); else { const q = g.createRadialGradient(80, 80, 0, 80, 80, 78); q.addColorStop(0, `rgba(${rgb},.56)`); q.addColorStop(0.7, `rgba(${rgb},.62)`); q.addColorStop(0.87, `rgba(${rgb},.8)`); q.addColorStop(0.95, `rgba(${rgb},.42)`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(0, 0, 160, 160); } return c; };
    const S = pal.map(sprite), aspect = w / h;
    const P = Array.from({ length: Math.round((tiny ? 60 + k * 420 : 12 + k * 56) * Math.sqrt(aspect / 1.78)) }, () => {
      const z = tiny ? Math.pow(r(), 3) : r(), s = tiny ? 3.4 + z * 26 : (24 + Math.pow(z, 1.6) * 150) * (0.5 + o.size / 100);
      return { x: r(), y: r(), s: s * u, a: tiny ? (z > 0.35 ? 0.3 : 0.55 + r() * 0.45) : 0.14 + Math.pow(r(), 1.6) * 0.6, c: S[Math.floor(r() * 4)], ky: -Math.round(v * dur * (0.4 + r() * 1.3)), kx: Math.round((r() - 0.5) * v * dur * 1.4), wx: wave(r, 0.07 + v, dur), wy: wave(r, 0.07 + v, dur), tw: wave(r, tiny ? 0.35 : 0.14, dur) };
    });
    return (g, i) => {
      const t = i / frames; black(g, w, h); g.globalCompositeOperation = 'lighter';
      for (const p of P) { const m = p.s, x = mod(p.x + p.kx * t + p.wx(t) * 0.05, 1) * (w + m * 2) - m, y = mod(p.y + p.ky * t + p.wy(t) * 0.05, 1) * (h + m * 2) - m; g.globalAlpha = clamp(p.a * (0.62 + 0.45 * p.tw(t))); g.drawImage(p.c, x - p.s, y - p.s, p.s * 2, p.s * 2); }
      g.globalAlpha = 1;
    };
  }

  // ---------- weather ----------
  function snow(o, { w, h, u, dur, frames }) {
    const r = rng(o.seed), k = o.amount / 100, sp = 0.35 + o.speed / 100 * 1.3, c = canvas(96, 96); spot(c.getContext('2d'), 48, 48, 48, 48, '255,255,255', 1);
    const F = Array.from({ length: Math.round((90 + k * 1000) * Math.sqrt(w / h / 1.78)) }, () => { const z = Math.pow(r(), 2.4), near = z > 0.72; return { x: r(), y: r(), s: (3 + z * (near ? 34 : 13)) * u, a: near ? 0.38 : 0.6 + r() * 0.4, k: Math.max(1, Math.round((0.07 + z * 0.24) * sp * dur)), wx: wave(r, 0.22, dur), sway: 0.008 + r() * 0.02 }; });
    return (g, i) => { const t = i / frames; black(g, w, h); g.globalCompositeOperation = 'lighter'; for (const f of F) { const y = mod(f.y + f.k * t, 1) * (h + f.s * 2) - f.s, x = mod(f.x + f.wx(t) * f.sway, 1) * (w + f.s * 2) - f.s; g.globalAlpha = f.a; g.drawImage(c, x - f.s, y - f.s, f.s * 2, f.s * 2); } g.globalAlpha = 1; };
  }
  function rain(o, { w, h, u, dur, frames }) {
    const r = rng(o.seed), k = o.amount / 100, sp = 0.6 + o.speed / 100 * 0.9, tilt = { straight: 0.02, slanted: 0.16, storm: 0.38 }[o.look];
    const D = Array.from({ length: Math.round((90 + k * 640) * Math.sqrt(w / h / 1.78)) }, () => { const z = Math.pow(r(), 1.7), v = (1.3 + z * 1.7) * sp; return { x: r(), y: r(), v, len: v * h * 0.036 * (0.7 + r() * 0.6), t: (0.9 + z * 1.9) * u, a: 0.13 + z * 0.42, k: Math.max(1, Math.round(v * dur)) }; });
    return (g, i) => {
      const t = i / frames; black(g, w, h); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      const span = w + h * tilt;
      for (const d of D) { const y = mod(d.y + d.k * t, 1) * (h + d.len * 2) - d.len, px = mod(d.x * span - y * tilt, span + 40) - 20; g.strokeStyle = `rgba(214,228,244,${(d.a).toFixed(3)})`; g.lineWidth = Math.max(0.7, d.t); g.beginPath(); g.moveTo(px, y); g.lineTo(px - d.len * tilt, y + d.len); g.stroke(); }
    };
  }

  // ---------- screens ----------
  // A 5 × 7 dot font for the video recorder's own lettering.
  const GLYPH = { P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'], ' ': Array(7).fill('00000'),
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], 2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], 4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'], 6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], 8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'] };
  function letters(g, s, x, y, d) { for (const ch of s) { const G = GLYPH[ch] || GLYPH[' ']; G.forEach((row, j) => { for (let i = 0; i < 5; i++) if (row[i] === '1') g.fillRect(x + i * d, y + j * d, d + 0.5, d + 0.5); }); x += d * 6; } return x; }
  const lettersWidth = (s, d) => s.length * d * 6 - d;

  function vhs(o, { w, h, u, dur, frames, fps, small }) {
    const r = rng(o.seed), k = o.amount / 100, line = Math.max(1, h / 480);
    // tape hiss: long thin flecks, most of the picture stays black
    const tiles = noise(r, 6, small ? 128 : 512, (b, n) => { for (let y = 0; y < n; y++) { const row = Math.pow(r(), 3); for (let x = 0; x < n; x++) { const v = Math.max(0, gauss(r) - 1.15 + row * 0.55) * 105, p = (y * n + x) * 4; b[p] = v; b[p + 1] = v; b[p + 2] = v; } } });
    const passes = Math.max(1, Math.round(dur * 0.16)), start = r(), wob = wave(r, 0.7, dur), chroma = Array.from({ length: 4 }, (_, i) => ({ y: wave(r, 0.25, dur), x: wave(r, 0.2, dur), c: i % 2 ? '40,70,255' : '255,30,60' }));
    const dash = (g, q, x, y, len, t, a) => { const G = g.createLinearGradient(x, 0, x + len, 0); G.addColorStop(0, `rgba(255,255,255,${a})`); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(x, y, len, t); };
    return (g, i) => {
      const q = rng(mixSeed(o.seed, i)), t = i / frames; black(g, w, h); g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.25 + k * 0.75; drawNoise(g, tiles, q, w, h, line * 5, line); g.globalAlpha = 1;
      for (const c of chroma) spot(g, w * (0.5 + c.x(t) * 0.4), h * (0.5 + c.y(t) * 0.5), w * 0.5, h * 0.09, c.c, 0.05 + k * 0.1);
      const by = (mod(start + passes * t, 1) * 1.3 - 0.15) * h + wob(t) * h * 0.01, bh = h * (0.035 + k * 0.06); // the tracking band
      for (let n = Math.round((small ? 50 : 130) * (0.4 + k)); n--;) { const y = by + (q() + q() - 1) * bh; dash(g, q, q() * w * 1.1 - w * 0.1, Math.round(y / line) * line, w * (0.03 + q() * q() * 0.4), line, (0.12 + q() * 0.7).toFixed(2)); }
      const foot = h * 0.022; for (let n = Math.round(30 * (0.4 + k)); n--;) dash(g, q, q() * w, h - q() * foot, w * (0.05 + q() * 0.5), line, (0.2 + q() * 0.6).toFixed(2)); // where the heads switch
      for (let n = Math.floor(q() * (1 + k * 7)); n--;) dash(g, q, q() * w, Math.round(q() * h / line) * line, w * (0.02 + q() * 0.12), line, (0.4 + q() * 0.6).toFixed(2)); // drop-outs
      g.fillStyle = `rgba(255,255,255,${(0.012 + k * 0.018).toFixed(3)})`; for (let y = 0; y < h; y += line * 2) g.fillRect(0, y, w, line);
      if (o.look !== 'none') {
        const d = 5.2 * u * (w < h ? 0.75 : 1), jx = (q() - 0.5) * u * 1.6, m = 74 * u, secs = Math.floor(i / fps), clock = `SP 0:${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
        const put = (dx, c) => { // colours of a tape don't quite line up
          g.fillStyle = c;
          if (o.look === 'play') { const x = letters(g, 'PLAY', m + dx + jx, m, d) + d; g.beginPath(); g.moveTo(x, m); g.lineTo(x + d * 6, m + d * 3.5); g.lineTo(x, m + d * 7); g.fill(); }
          else letters(g, 'REC', m + d * 9 + dx + jx, m, d);
          letters(g, clock, w - m - lettersWidth(clock, d) + dx + jx, h - m - d * 7, d);
        };
        put(-u * 2.4, 'rgba(255,40,60,.6)'); put(u * 2.4, 'rgba(40,120,255,.6)'); put(0, 'rgba(235,240,235,.95)');
        if (o.look === 'rec' && Math.floor(i / fps * 1.25) % 2 === 0) { g.fillStyle = '#ff2030'; g.beginPath(); g.arc(m + d * 3.4 + jx, m + d * 3.5, d * 3.3, 0, TAU); g.fill(); }
      }
    };
  }
  function glitch(o, { w, h, u, dur, fps, small }) {
    const r = rng(o.seed), k = o.amount / 100, pal = { rgb: ['#ff1f55', '#12e6ff', '#ffffff', '#4a3bff', '#ffffff'], white: ['#ffffff', '#cfd4da', '#8d949c'], green: ['#2dff7a', '#0fa84a', '#c9ffdc'] }[o.color];
    const n = Math.max(1, Math.round(dur * (0.45 + k * 1.7))), hits = Array.from({ length: n }, (_, i) => { const len = 0.07 + r() * (0.12 + k * 0.32); return { at: Math.min(dur - len, (i + 0.15 + r() * 0.7) / n * dur), len, hard: 0.35 + r() * 0.65 }; });
    const tiles = noise(r, 3, small ? 64 : 256, (b) => { for (let i = 0; i < b.length; i += 4) b[i] = b[i + 1] = b[i + 2] = r() < 0.5 ? 0 : r() * 255; });
    const hold = Math.max(1, Math.round(fps / 20));
    return (g, i) => {
      black(g, w, h); const s = i / fps, e = hits.find((x) => s >= x.at && s < x.at + x.len); if (!e) return;
      const q = rng(mixSeed(o.seed, Math.floor(i / hold))), hard = e.hard * (0.5 + k * 0.6), pick = () => pal[Math.floor(q() * pal.length)];
      g.globalCompositeOperation = 'lighter';
      for (let c = Math.round(3 + hard * 15); c--;) { // torn strips, their colours pulled apart
        const y = q() * h, bh = u * (2 + Math.pow(q(), 2.5) * 74), x = q() * w * 1.2 - w * 0.2, bw = w * (0.05 + q() * 0.75), off = u * (4 + q() * 34) * (q() < 0.5 ? -1 : 1), a = 0.35 + q() * 0.6;
        if (o.color === 'rgb') { g.globalAlpha = a; g.fillStyle = '#ff0038'; g.fillRect(x - off, y, bw, bh); g.fillStyle = '#00d5ff'; g.fillRect(x + off, y, bw, bh); } else { g.globalAlpha = a * 0.7; g.fillStyle = pick(); g.fillRect(x, y, bw, bh); }
        if (q() < 0.3) { g.globalAlpha = 0.8; g.save(); g.beginPath(); g.rect(x, y, bw * 0.6, bh); g.clip(); drawNoise(g, tiles, q, w, h, 9 * u, 3 * u); g.restore(); }
      }
      for (let c = Math.round(hard * 7); c--;) { // blocks of a broken picture
        const s0 = u * (14 + Math.floor(q() * 3) * 14), x0 = Math.floor(q() * w / s0) * s0, y0 = Math.floor(q() * h / s0) * s0, cols = 2 + Math.floor(q() * 12), rows = 1 + Math.floor(q() * 4);
        for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) if (q() < 0.55) { g.globalAlpha = 0.25 + q() * 0.7; g.fillStyle = pick(); g.fillRect(x0 + a * s0, y0 + b * s0, s0, s0); }
      }
      g.globalAlpha = 0.9; g.fillStyle = pick(); for (let c = Math.round(hard * 9); c--;) g.fillRect(q() * w, q() * h, w * (0.02 + q() * 0.3), Math.max(1, u * 2)); g.globalAlpha = 1;
    };
  }
  function tv(o, { w, h, u, dur, frames, small }) {
    const r = rng(o.seed), k = o.amount / 100, tint = o.color === 'colour', tiles = noise(r, 6, small ? 192 : 768, (b) => { for (let i = 0; i < b.length; i += 4) { const v = clamp(0.42 + (r() - 0.5) * (0.7 + k * 0.9)) * 235; b[i] = tint ? v * (0.7 + r() * 0.6) : v; b[i + 1] = tint ? v * (0.7 + r() * 0.5) : v; b[i + 2] = tint ? v * (0.7 + r() * 0.7) : v; } });
    const s = Math.max(1, u * 2.1), passes = Math.max(1, Math.round(dur * 0.4)), wob = wave(r, 1.5, dur);
    return (g, i) => {
      const q = rng(mixSeed(o.seed, i)), t = i / frames; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; drawNoise(g, tiles, q, w, h, s * 1.5, s);
      const y = (mod(passes * t, 1) * 1.5 - 0.25) * h, G = g.createLinearGradient(0, y - h * 0.16, 0, y + h * 0.16); G.addColorStop(0, 'rgba(0,0,0,0)'); G.addColorStop(0.5, `rgba(0,0,0,${(0.45 + wob(t) * 0.12).toFixed(3)})`); G.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = G; g.fillRect(0, 0, w, h);
      for (let n = 3 + Math.floor(q() * 6); n--;) { g.fillStyle = `rgba(255,255,255,${(q() * 0.5).toFixed(2)})`; g.fillRect(q() * w - w * 0.2, q() * h, w * (0.1 + q() * 0.6), s); }
    };
  }

  // ---------- the list ----------
  // bg: what it's on, so what it's blended with ('black' → Screen, 'grey' → Overlay, null: covers the picture).
  // rate: bits per pixel for the file: noise needs many; soft light needs enough to keep the fine noise that hides its steps. at: a good moment for its picture.
  const amount = (def, name = 'Amount') => ({ id: 'amount', name, kind: 'range', def }), speed = (def) => ({ id: 'speed', name: 'Speed', kind: 'range', def });
  const lights = (def) => ({ id: 'color', name: 'Colour', kind: 'color', def, opts: [['warm', 'Warm'], ['gold', 'Gold'], ['pink', 'Pink & violet'], ['cool', 'Cool'], ['white', 'White']].map(([v, n]) => [v, n, HEX[v]]) });
  const LIST = [
    { id: 'grain', name: 'Film grain', hint: 'the texture of real film', cats: ['grain'], bg: 'grey', rate: 0.95, at: 0, detail: true, draw: grain, controls: [amount(45, 'Strength'), { id: 'look', name: 'Film', kind: 'pick', def: 'mid', opts: [['fine', '35 mm'], ['mid', '16 mm'], ['big', '8 mm']] }, { id: 'color', name: 'Grain', kind: 'pick', def: 'mono', opts: [['mono', 'Grey'], ['colour', 'Colour']] }] },
    { id: 'dust', name: 'Dust & scratches', hint: 'dirt, hairs and lines of an old print', cats: ['grain'], bg: 'black', rate: 0.3, at: 0.31, draw: dust, controls: [amount(50), { id: 'color', name: 'Tone', kind: 'pick', def: 'warm', opts: [['warm', 'Warm'], ['white', 'White']] }] },
    { id: 'leaks', name: 'Light leaks', hint: 'light creeping in at the edges', cats: ['leaks'], bg: 'black', rate: 0.45, at: -2, draw: leaks, controls: [lights('warm'), amount(70), speed(35)] },
    { id: 'burn', name: 'Film burn', hint: 'a flare to hide a cut', cats: ['leaks', 'transition'], bg: 'black', rate: 0.7, at: 0.36, draw: burn, lengths: [1, 1.5, 2, 3], loops: false, controls: [lights('warm'), amount(80, 'Strength')] },
    { id: 'vhs', name: 'VHS tape', hint: 'tracking noise and drop-outs', cats: ['glitch'], bg: 'black', rate: 0.6, at: 0.4, draw: vhs, controls: [amount(50, 'Wear'), { id: 'look', name: 'On screen', kind: 'pick', def: 'play', opts: [['none', 'Nothing'], ['play', 'PLAY'], ['rec', 'REC']] }] },
    { id: 'glitch', name: 'Glitch', hint: 'short digital hiccups', cats: ['glitch', 'transition'], bg: 'black', rate: 0.4, at: -1, draw: glitch, controls: [amount(50), { id: 'color', name: 'Colour', kind: 'color', def: 'rgb', opts: [['rgb', 'Red & cyan', '#ff2b62'], ['white', 'White', '#f1f3f5'], ['green', 'Green', '#2dff7a']] }] },
    { id: 'tv', name: 'TV static', hint: 'no signal, fills the picture', cats: ['glitch', 'transition'], bg: null, rate: 0.95, at: 0.1, draw: tv, controls: [amount(55, 'Contrast'), { id: 'color', name: 'Noise', kind: 'pick', def: 'mono', opts: [['mono', 'Grey'], ['colour', 'Colour']] }] },
    { id: 'bokeh', name: 'Bokeh lights', hint: 'soft round lights out of focus', cats: ['leaks', 'particles', 'loops'], bg: 'black', rate: 0.35, at: 0.2, draw: (o, c) => floating(o, c, false), controls: [lights('gold'), amount(45), { id: 'size', name: 'Size', kind: 'range', def: 50 }, speed(30)] },
    { id: 'motes', name: 'Floating dust', hint: 'specks drifting through light', cats: ['particles', 'grain'], bg: 'black', rate: 0.2, at: 0.2, draw: (o, c) => floating(o, c, true), controls: [lights('white'), amount(50), speed(35)] },
    { id: 'snow', name: 'Snow', hint: 'from a few flakes to a blizzard', cats: ['weather'], bg: 'black', rate: 0.3, at: 0.2, draw: snow, controls: [amount(50), speed(35)] },
    { id: 'rain', name: 'Rain', hint: 'straight down or driven by wind', cats: ['weather'], bg: 'black', rate: 0.45, at: 0.2, draw: rain, controls: [amount(50), { id: 'look', name: 'Wind', kind: 'pick', def: 'slanted', opts: [['straight', 'None'], ['slanted', 'Some'], ['storm', 'Storm']] }, speed(45)] },
  ];
  const byId = Object.fromEntries(LIST.map((x) => [x.id, x]));
  const SIZES = [[1920, 1080, 'Full HD'], [3840, 2160, '4K'], [1080, 1920, 'Vertical HD'], [2160, 3840, 'Vertical 4K'], [1080, 1080, 'Square']];
  const RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60], LENGTHS = [5, 10, 15, 30];
  const nums = (f) => ({ 23.976: [24000, 1001], 29.97: [30000, 1001], 59.94: [60000, 1001] }[f] || [f * 1000, 1000]); // frame rate as a fraction

  // Settings made whole and safe: unknown or missing ones get their default.
  function clean(o) {
    const T = byId[o && o.type]; if (!T) return null;
    const out = { type: T.id, seed: (Math.abs(Math.floor(+o.seed)) || 1) % 1000000 };
    for (const c of T.controls) { const v = o[c.id]; out[c.id] = c.kind === 'range' ? Math.round(clamp(Number.isFinite(+v) && v !== null && v !== '' && v !== undefined ? +v : c.def, 0, 100)) : c.opts.some((x) => x[0] === v) ? v : c.def; }
    const s = SIZES.find((x) => x[0] === +o.w && x[1] === +o.h) || SIZES[0]; out.w = s[0]; out.h = s[1];
    out.fps = RATES.includes(+o.fps) ? +o.fps : 25;
    const L = T.lengths || LENGTHS; out.dur = L.includes(+o.dur) ? +o.dur : L[1];
    return out;
  }
  // Ready to draw. w, h: another size for previews; small: lighter noise, also for previews. An overlay with
  // detail (film grain) is previewed at its actual size, a part of the frame: scaled down, all grain looks the same.
  function make(opts, { w, h, small = false } = {}) {
    const o = clean(opts), T = byId[o.type], [num, den] = nums(o.fps), fps = num / den;
    const c = { w: w || o.w, h: h || o.h, fps, dur: o.dur, frames: Math.round(o.dur * fps), small }; c.u = small && T.detail ? 1 : Math.min(c.w, c.h) / 1080;
    const draw = T.draw(o, c);
    return { ...c, num, den, draw: (g, i) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; draw(g, i % c.frames); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; } };
  }
  // The frame for a tile's picture. A glitch is mostly black: find a moment when something happens.
  function posterFrame(m, T, g, w, h) {
    if (T.at >= 0) return Math.floor(m.frames * T.at);
    let best = 0, most = -1; // -1: look at every frame, -2: at a dozen
    for (let i = 0; i < m.frames; i += Math.max(1, Math.round(T.at === -2 ? m.frames / 12 : m.fps / 25))) { m.draw(g, i); const d = g.getImageData(0, 0, w, h).data; let s = 0; for (let p = 0; p < d.length; p += 388) s += d[p] + d[p + 1] + d[p + 2] > 90 ? 1 : 0; if (s > most) { most = s; best = i; } }
    return best;
  }
  function bitrate(o) { const T = byId[o.type], [n, d] = nums(o.fps), px = o.w * o.h, k = px > 4e6 ? 0.62 : 1; return Math.round(clamp(px * n / d * T.rate * k, 8e6, 170e6)); }
  function title(o) { const T = byId[o.type], extra = T.controls.filter((c) => c.opts).map((c) => c.opts.find((x) => x[0] === o[c.id])[1]).filter((x) => x !== 'Nothing' && x !== 'None'); return `${T.name} ${extra.join(' ')} ${SIZES.find((s) => s[0] === o.w && s[1] === o.h)[2]} ${o.fps}p ${o.dur}s #${o.seed}`.replace(/\s+/g, ' ').replace(/[\\/:*?"<>|]/g, ''); }
  const key = (o) => { const c = clean(o); return c ? JSON.stringify(c) : ''; };

  root.SBOverlays = { LIST, byId, SIZES, RATES, LENGTHS, clean, make, posterFrame, bitrate, title, key, nums };
})(typeof self !== 'undefined' ? self : globalThis);
