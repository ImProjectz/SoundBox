/* Soundbox website demo: stands in for the desktop app's main process (src/preload.js → window.api),
   so the real interface (renderer/, loaded from the latest release by demo.js) runs in the page.
   Your own folders hold sounds generated here, in the browser. The online search is the real thing: the
   app's own search (src/online.js, SB_DEMO.online) asks the libraries straight from the browser,
   and previews play from the libraries themselves. Without it, made-up results stand in.
   Keep the method list in step with src/preload.js. Anything missing answers null. */
(function () {
  'use strict';
  const CFG = window.SB_DEMO || {};
  const SR = 32000;

  // ---------- tiny synth ----------
  function rand(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const buf = (sec, sr = SR) => new Float32Array(Math.max(1, Math.round(sec * sr)));
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const TAU = Math.PI * 2;
  // State-variable filter (stays stable at any cutoff); fc may change per sample.
  function svf() {
    let ic1 = 0, ic2 = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0, lastF = -1, lastQ = -1;
    return (v0, fc, q, sr = SR) => {
      if (fc !== lastF || q !== lastQ) {
        lastF = fc; lastQ = q;
        g = Math.tan(Math.PI * Math.min(fc, sr * 0.45) / sr); k = 1 / q;
        a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
      }
      const v3 = v0 - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      return { lp: v2, bp: v1, hp: v0 - k * v1 - v2 };
    };
  }
  const onePole = (fc, sr = SR) => { const a = 1 - Math.exp(-TAU * fc / sr); let y = 0; return (x) => (y += a * (x - y)); };
  function finish(x, peak = 0.9, fadeOut = 0.01, sr = SR) {
    let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
    const g = m ? peak / m : 0, fi = Math.round(0.004 * sr), fo = Math.round(fadeOut * sr);
    for (let i = 0; i < x.length; i++) {
      let e = g;
      if (i < fi) e *= i / fi;
      if (i > x.length - fo) e *= (x.length - i) / fo;
      x[i] *= e;
    }
    return x;
  }
  const mix = (into, from, at, gain = 1, sr = SR) => { const o = Math.round(at * sr); for (let i = 0; i < from.length && o + i < into.length; i++) if (o + i >= 0) into[o + i] += from[i] * gain; return into; };

  // ---------- sound effects ----------
  function whoosh(r, o = {}) {
    const { dur = 1.2, lo = 300, hi = 2500, peak = 0.55, q = 1.2, grit = 0, sub = 0 } = o;
    const x = buf(dur), f = svf(), n = x.length;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const p = i / n, e = p < peak ? Math.pow(p / peak, 2) : Math.pow(1 - (p - peak) / (1 - peak), 2.4);
      let s = f(r() * 2 - 1, lo + (hi - lo) * e, q).bp * e;
      if (grit && r() < 0.02 * grit) s += (r() * 2 - 1) * e * 0.6;
      if (sub) { ph += TAU * (55 + 20 * e) / SR; s += Math.sin(ph) * e * e * sub * 0.5; }
      x[i] = s;
    }
    return finish(x, 0.85);
  }
  function boom(r, o = {}) {
    const { dur = 2.5, f0 = 110, f1 = 38, decay = 0.8, noise = 0.5, nDecay = 0.12, drive = 1.6 } = o;
    const x = buf(dur), lp = onePole(2500);
    let ph = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      ph += TAU * (f1 + (f0 - f1) * Math.exp(-t * 9)) / SR;
      x[i] = Math.tanh(drive * (Math.sin(ph) * Math.exp(-t / decay) + lp(r() * 2 - 1) * noise * Math.exp(-t / nDecay)));
    }
    return finish(x, 0.95, 0.2);
  }
  function metal(r, o = {}) {
    const { dur = 3.2, base = 523, ring = 1 } = o;
    const parts = [[1, 1, 1.3], [2.27, 0.7, 0.95], [3.31, 0.5, 0.7], [4.76, 0.4, 0.5], [6.33, 0.3, 0.36], [8.45, 0.2, 0.25]];
    const x = buf(dur), hp = svf();
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      let s = 0;
      for (const [m, a, d] of parts) s += Math.sin(TAU * base * m * t) * a * Math.exp(-t / (d * ring));
      s += hp(r() * 2 - 1, 3000, 0.7).hp * Math.exp(-t / 0.012) * 1.5;
      x[i] = s;
    }
    return finish(x, 0.9, 0.3);
  }
  function punch(r) {
    const x = boom(r, { dur: 0.45, f0: 170, f1: 60, decay: 0.08, noise: 0.9, nDecay: 0.02, drive: 2.4 });
    const f = svf();
    for (let i = 0; i < x.length; i++) x[i] += f(r() * 2 - 1, 1300, 1.4).bp * Math.exp(-(i / SR) / 0.03) * 0.8;
    return finish(x, 0.95, 0.05);
  }
  function footsteps(r, o = {}) {
    const { steps = 6, gap = 0.52 } = o;
    const x = buf(steps * gap + 0.5), f = svf();
    for (let s = 0; s < steps; s++) {
      const t0 = 0.15 + s * gap + (r() - 0.5) * 0.05, loud = 0.7 + r() * 0.3;
      for (const [dt, a] of [[0, 1], [0.07, 0.7]]) {
        const o0 = Math.round((t0 + dt) * SR), len = Math.round(0.2 * SR);
        for (let i = 0; i < len && o0 + i < x.length; i++) {
          const t = i / SR, e = Math.exp(-t / 0.05) * a * loud;
          x[o0 + i] += (r() < 0.25 ? (r() * 2 - 1) : (r() * 2 - 1) * 0.2) * e + Math.sin(TAU * 110 * t) * Math.exp(-t / 0.03) * 0.4 * a;
        }
      }
    }
    for (let i = 0; i < x.length; i++) x[i] = f(x[i], 2600, 0.6).bp * 1.6 + x[i] * 0.25;
    return finish(x, 0.85);
  }
  function creak(r, o = {}) {
    const { dur = 2.8 } = o;
    const x = buf(dur), a = svf(), b = svf(), c = svf();
    let ph = 0, drift = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, p = t / dur;
      drift += (r() - 0.5) * 0.02; drift *= 0.999;
      const fr = 38 + 30 * Math.sin(TAU * 0.55 * t) + 18 * Math.sin(TAU * 1.7 * t) + 40 * drift;
      ph += Math.max(8, fr) / SR;
      let imp = 0;
      if (ph >= 1) { ph -= 1; imp = 1 + r() * 0.4; }
      const e = Math.sin(Math.PI * Math.min(1, p * 1.1)) ** 0.6;
      x[i] = (a(imp, 620, 9).bp + b(imp, 1450, 7).bp * 0.7 + c(imp, 2900, 5).bp * 0.4) * e;
    }
    return finish(x, 0.8, 0.15);
  }
  function slam(r) {
    const x = boom(r, { dur: 1.5, f0: 95, f1: 48, decay: 0.22, noise: 0.8, nDecay: 0.04, drive: 2 }), f = svf();
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      x[i] += (Math.sin(TAU * 190 * t) * 0.6 + Math.sin(TAU * 417 * t) * 0.4) * Math.exp(-t / 0.11);
      if (t > 0.05 && t < 0.5 && r() < 0.01) x[i] += (r() - 0.5) * 2 * (0.5 - t);
      x[i] += f(x[i], 3000, 0.8).bp * 0.15;
    }
    return finish(x, 0.95, 0.2);
  }
  function brown(r) { let b = 0; return () => (b = (b + (r() * 2 - 1) * 0.06) * 0.995); }
  function traffic(r, o = {}) {
    const { dur = 12 } = o;
    const x = buf(dur), bn = brown(r), lp = onePole(380), f = svf();
    const cars = Array.from({ length: 4 }, (_, k) => ({ at: 1 + k * (dur / 4) + r() * 1.5, w: 1.6 + r() * 1.4, fc: 400 + r() * 500, a: 0.5 + r() * 0.5 }));
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, n = r() * 2 - 1;
      let s = lp(bn()) * 2.2, pass = 0, fc = 500;
      for (const c of cars) { const d = (t - c.at) / c.w, e = Math.exp(-d * d * 3) * c.a; if (e > pass) { pass = e; fc = c.fc * (d < 0 ? 1.15 : 0.85); } }
      s += f(n, fc, 0.9).bp * pass * 0.9;
      x[i] = s;
    }
    return finish(x, 0.6, 0.5);
  }
  function rain(r, o = {}) {
    const { dur = 12, drops = 30, heavy = 1 } = o;
    const x = buf(dur), f = svf(), lp = onePole(5000);
    let drop = null;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      let s = f(lp(r() * 2 - 1), 1800, 0.5).bp * 0.35 * heavy * (0.9 + 0.1 * Math.sin(TAU * 0.13 * t));
      if (r() < drops / SR) drop = { t, f: 1800 + r() * 3200, a: 0.2 + r() * 0.6 };
      if (drop) { const dt = t - drop.t; s += Math.sin(TAU * drop.f * dt) * Math.exp(-dt / 0.006) * drop.a; }
      x[i] = s;
    }
    return finish(x, 0.55, 0.5);
  }
  function roomTone(r, o = {}) {
    const { dur = 12 } = o;
    const x = buf(dur), bn = brown(r), lp = onePole(240);
    for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = lp(bn()) + Math.sin(TAU * 50 * t) * 0.004 + Math.sin(TAU * 100 * t) * 0.002; }
    return finish(x, 0.18, 0.5);
  }
  function wind(r, o = {}) {
    const { dur = 10 } = o;
    const x = buf(dur), f = svf();
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, gust = 0.55 + 0.3 * Math.sin(TAU * 0.11 * t) + 0.15 * Math.sin(TAU * 0.37 * t + 1);
      x[i] = f(r() * 2 - 1, 250 + 700 * gust, 2.2).bp * gust;
    }
    return finish(x, 0.6, 0.5);
  }
  function riser(r, o = {}) {
    const { dur = 8 } = o;
    const x = buf(dur), f = svf(), n = x.length;
    for (let i = 0; i < n; i++) { const p = i / n; x[i] = f(r() * 2 - 1, 180 * Math.pow(45, Math.pow(p, 1.4)), 2.5).bp * Math.pow(p, 1.8); }
    return finish(x, 0.85, 0.03);
  }
  function tension(r, o = {}) {
    const { dur = 6, base = 55 } = o;
    const x = buf(dur), f = svf(), n = x.length, ph = [0, 0, 0], det = [1, 1.006, 0.994];
    for (let i = 0; i < n; i++) {
      const p = i / n, t = i / SR, fr = base * Math.pow(2, 2 * p);
      let s = 0;
      for (let k = 0; k < 3; k++) { ph[k] = (ph[k] + fr * det[k] / SR) % 1; s += ph[k] * 2 - 1; }
      const trem = 1 - 0.45 * (0.5 + 0.5 * Math.sin(TAU * (4 + 14 * p * p) * t));
      x[i] = f(s, 300 + 5500 * p * p, 1.6).lp * trem * Math.pow(p, 1.3);
    }
    return finish(x, 0.85, 0.02);
  }
  function click(r, o = {}) {
    const { f0 = 2200, dur = 0.12 } = o;
    const x = buf(dur);
    for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = Math.sin(TAU * f0 * t) * Math.exp(-t / 0.006) + (r() * 2 - 1) * Math.exp(-t / 0.0015) * 0.3; }
    return finish(x, 0.7, 0.02);
  }
  function chime(r, o = {}) {
    const { notes = [84, 91], dur = 1.9, gap = 0.14 } = o;
    const x = buf(dur);
    notes.forEach((m, k) => {
      const f = mtof(m), o0 = Math.round(k * gap * SR);
      for (let i = 0; o0 + i < x.length; i++) {
        const t = i / SR;
        x[o0 + i] += Math.sin(TAU * f * t) * Math.exp(-t / 0.55) + 0.3 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / 0.2) + 0.12 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t / 0.08);
      }
    });
    return finish(x, 0.75, 0.2);
  }
  function pop(r, o = {}) {
    const { f0 = 950, f1 = 320, dur = 0.2 } = o;
    const x = buf(dur);
    let ph = 0;
    for (let i = 0; i < x.length; i++) { const t = i / SR; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / 0.018)) / SR; x[i] = Math.sin(ph) * Math.exp(-t / 0.035) + (r() * 2 - 1) * Math.exp(-t / 0.002) * 0.2; }
    return finish(x, 0.8, 0.03);
  }
  function reverseHit(r) {
    const sw = whoosh(r, { dur: 2.2, lo: 300, hi: 6000, peak: 0.98, q: 0.9 });
    const x = buf(3.4);
    mix(x, sw, 0); mix(x, boom(r, { dur: 1.2, f0: 120, f1: 45, decay: 0.3, noise: 0.7, nDecay: 0.05 }), 2.15, 1.1);
    return finish(x, 0.95, 0.3);
  }
  function birds(r, o = {}) {
    const { dur = 8 } = o;
    const x = buf(dur);
    for (let k = 0; k < dur * 2.2; k++) {
      const at = r() * (dur - 0.4), f = 2500 + r() * 2500, len = 0.06 + r() * 0.12, up = r() < 0.5;
      const o0 = Math.round(at * SR); let ph = 0;
      for (let i = 0; i < len * SR && o0 + i < x.length; i++) {
        const p = i / (len * SR); ph += TAU * f * (up ? 0.8 + 0.4 * p : 1.2 - 0.4 * p) * (1 + 0.04 * Math.sin(TAU * 60 * i / SR)) / SR;
        x[o0 + i] += Math.sin(ph) * Math.sin(Math.PI * p) * (0.4 + r() * 0.05);
      }
    }
    const bed = wind(r, { dur }); for (let i = 0; i < x.length; i++) x[i] += bed[i] * 0.12;
    return finish(x, 0.7, 0.4);
  }
  function glitch(r, o = {}) {
    const { dur = 1.4 } = o;
    const x = buf(dur);
    let seg = 0, val = 0, f = 800, ph = 0, mode = 0;
    for (let i = 0; i < x.length; i++) {
      if (--seg <= 0) { seg = Math.round((0.015 + r() * 0.08) * SR); mode = Math.floor(r() * 4); f = 120 + r() * 3000; val = r() * 2 - 1; }
      ph += f / SR;
      x[i] = mode === 0 ? Math.sign(Math.sin(TAU * ph)) * 0.5 : mode === 1 ? (r() * 2 - 1) * 0.6 : mode === 2 ? val * 0.4 : 0;
    }
    return finish(x, 0.7, 0.03);
  }

  // ---------- music ----------
  const PROG = { major: [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 7]], minor: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 3], [-5, -2, 2, 5]] };
  function drumKit(r) {
    const kick = boom(r, { dur: 0.35, f0: 130, f1: 45, decay: 0.16, noise: 0.15, nDecay: 0.01, drive: 1.4 });
    const snare = buf(0.25), hat = buf(0.08), clap = buf(0.2), f = svf(), g = svf(), h = svf();
    for (let i = 0; i < snare.length; i++) { const t = i / SR; snare[i] = f(r() * 2 - 1, 1900, 0.8).bp * Math.exp(-t / 0.09) * 1.4 + Math.sin(TAU * 185 * t) * Math.exp(-t / 0.04) * 0.6; }
    for (let i = 0; i < hat.length; i++) { const t = i / SR; hat[i] = g(r() * 2 - 1, 8000, 0.7).hp * Math.exp(-t / 0.018); }
    for (let i = 0; i < clap.length; i++) { const t = i / SR, burst = t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.4 : 1) : 1; clap[i] = h(r() * 2 - 1, 1400, 1.1).bp * Math.exp(-(t % 0.01 + (t > 0.03 ? t - 0.03 : 0)) / 0.05) * burst * 1.5; }
    return { kick: finish(kick, 1), snare: finish(snare, 0.8), hat: finish(hat, 0.5), clap: finish(clap, 0.8), taiko: boom(r, { dur: 1.4, f0: 95, f1: 55, decay: 0.35, noise: 0.5, nDecay: 0.05 }) };
  }
  function pluckNote(r, f, dur) { // Karplus-Strong string
    const x = buf(dur), n = Math.max(2, Math.round(SR / f)), d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    for (let i = 0, j = 0; i < x.length; i++, j = (j + 1) % n) { const nx = (j + 1) % n; d[j] = 0.996 * 0.5 * (d[j] + d[nx]); x[i] = d[j]; }
    return x;
  }
  function song(r, o = {}) {
    const { dur = 12, bpm = 90, root = 53, minor = false, inst = 'pad', drums = 'lofi', bright = 1800, crackle = 0, grow = 0, swing = 0 } = o;
    const x = buf(dur), beat = 60 / bpm, bar = beat * 4, prog = PROG[minor ? 'minor' : 'major'], kit = drumKit(r);
    const bars = Math.ceil(dur / bar);
    for (let b = 0; b < bars; b++) {
      const chord = prog[b % 4], t0 = b * bar;
      // chords
      if (inst === 'pad' || inst === 'keys' || inst === 'strings') {
        for (const s of chord) {
          const f = mtof(root + s), len = Math.min(bar + 0.5, dur - t0 + 0.5), o0 = Math.round(t0 * SR);
          for (let i = 0; i < len * SR && o0 + i < x.length; i++) {
            const t = i / SR, wob = 1 + 0.003 * Math.sin(TAU * 0.5 * (t0 + t));
            let env, v;
            if (inst === 'keys') { env = Math.exp(-t / 1.1) * Math.min(1, t / 0.004); v = Math.sin(TAU * f * wob * t) + 0.35 * Math.sin(TAU * 2 * f * t) * Math.exp(-t / 0.3) + 0.15 * Math.sin(TAU * 3 * f * t) * Math.exp(-t / 0.12); }
            else { env = Math.min(1, t / (inst === 'strings' ? 0.35 : 0.15)) * Math.min(1, (len - t) / 0.3); const p = (f * wob * t) % 1; v = inst === 'strings' ? (p * 2 - 1) * 0.5 + Math.sin(TAU * f * 1.003 * t) * 0.5 : Math.sin(TAU * f * wob * t) + 0.22 * Math.sin(TAU * 2 * f * t) + 0.08 * Math.sin(TAU * 3 * f * t); }
            x[o0 + i] += v * env * 0.16;
          }
        }
      } else if (inst === 'pluck') {
        const notes = [...chord, chord[1] + 12, chord[2] + 12, chord[3], chord[1]];
        notes.forEach((s, k) => { const at = t0 + k * beat / 2; if (at < dur) mix(x, pluckNote(r, mtof(root + 12 + s), 1.4), at, 0.35); });
      } else if (inst === 'saw' || inst === 'dist') {
        for (let k = 0; k < 8; k++) {
          const at = t0 + k * beat / 2, len = inst === 'dist' && k % 4 === 3 ? beat : beat / 2 * 0.9, o0 = Math.round(at * SR), f = svf();
          const ns = inst === 'dist' ? [chord[0] - 12, chord[0] - 5, chord[0]] : chord;
          for (let i = 0; i < len * SR && o0 + i < x.length; i++) {
            const t = i / SR; let v = 0;
            for (const s of ns) v += ((mtof(root + s) * t) % 1) * 2 - 1;
            if (inst === 'dist') v = Math.tanh(v * 3);
            x[o0 + i] += f(v, 400 + 2600 * Math.exp(-t / 0.12), 1.2).lp * Math.min(1, (len - t) / 0.02) * 0.12;
          }
        }
      }
      // bass
      if (drums !== 'none' || inst === 'saw') {
        for (const at of [0, 2.5]) {
          const f = mtof(root - 12 + chord[0]), start = t0 + at * beat, len = beat * 1.4, o0 = Math.round(start * SR);
          for (let i = 0; i < len * SR && o0 + i < x.length; i++) { const t = i / SR; x[o0 + i] += (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t)) * Math.min(1, t / 0.01) * Math.exp(-t / 0.6) * 0.22; }
        }
      }
      // drums
      const hit = (s, at, g) => { const tt = t0 + at * beat; if (tt < dur) mix(x, s, tt, g); };
      const swung = (k) => k + (k % 1 ? swing : 0);
      if (drums === 'lofi') { hit(kit.kick, 0, 0.8); hit(kit.kick, 2.5, 0.6); hit(kit.snare, 1, 0.45); hit(kit.snare, 3, 0.45); for (let k = 0; k < 4; k += 0.5) hit(kit.hat, swung(k), 0.25); }
      if (drums === 'four') { for (let k = 0; k < 4; k++) { hit(kit.kick, k, 0.85); hit(kit.hat, k + 0.5, 0.35); } hit(kit.clap, 1, 0.5); hit(kit.clap, 3, 0.5); }
      if (drums === 'rock') { hit(kit.kick, 0, 0.9); hit(kit.kick, 2, 0.8); hit(kit.kick, 2.5, 0.7); hit(kit.snare, 1, 0.7); hit(kit.snare, 3, 0.7); for (let k = 0; k < 4; k += 0.5) hit(kit.hat, k, 0.3); }
      if (drums === 'taiko') { hit(kit.taiko, 0, 0.9); hit(kit.taiko, 2.5, 0.6); if (b % 2) { hit(kit.taiko, 3, 0.5); hit(kit.taiko, 3.5, 0.6); } }
    }
    const lp1 = onePole(bright), lp2 = onePole(bright);
    for (let i = 0; i < x.length; i++) {
      const p = i / x.length;
      let v = lp2(lp1(x[i]));
      if (crackle && r() < crackle / SR) v += (r() - 0.5) * 0.25;
      if (grow) v *= 1 - grow + grow * p;
      x[i] = v;
    }
    return finish(x, 0.85, 0.6);
  }
  function trailerBed(r) {
    const x = song(r, { dur: 20, bpm: 110, root: 50, minor: true, inst: 'strings', drums: 'taiko', bright: 3200, grow: 0.7 });
    mix(x, riser(r, { dur: 6 }), 13.2, 0.35);
    mix(x, boom(r, { dur: 3, f0: 90, f1: 32, decay: 1, noise: 0.6, nDecay: 0.15 }), 19.15, 0.9);
    return finish(x, 0.9, 0.3);
  }

  // ---------- WAV ----------
  function wav(x, sr = SR) {
    const n = x.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), pcm = new Int16Array(b, 44, n);
    const s = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    s(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const c = Math.max(-1, Math.min(1, x[i])); pcm[i] = c < 0 ? c * 0x8000 : c * 0x7fff; }
    return b;
  }
  const bytes = new Map(); // path or blob URL → WAV bytes
  const remote = new Map(); // a saved online sound's path → where it plays from

  // ---------- the app's own online search, run in the browser ----------
  const ON = CFG.online && typeof CFG.online.search === 'function' ? CFG.online : null;
  // Browsers send their own User-Agent: leave the app's out (it would only make requests slower).
  if (ON && ON.setFetch) ON.setFetch((url, o = {}) => { const h = { ...(o.headers || {}) }; delete h['User-Agent']; delete h['user-agent']; return fetch(url, { ...o, headers: h }); });
  // Sound files from the libraries, for waveforms, meters and scrubbing, as the app's audio:bytes does.
  // A library that doesn't allow it from a web page: no file (the sound still plays, with the row's waveform).
  let playerDownload = null;
  async function fetchBytes(url, max, player) {
    const ctrl = new AbortController();
    if (player) { if (playerDownload) playerDownload.abort(); playerDownload = ctrl; }
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) return null;
      const len = +(r.headers.get('content-length') || 0);
      if (len > max) { ctrl.abort(); return null; }
      if (!r.body || !r.body.getReader) { const b = await r.arrayBuffer(); return b.byteLength > max ? null : b; }
      const reader = r.body.getReader(), parts = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.byteLength;
        if (got > max) { ctrl.abort(); return null; }
        parts.push(value);
      }
      const out = new Uint8Array(got); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.byteLength; }
      return out.buffer;
    } catch (e) { return null; } finally { if (playerDownload === ctrl) playerDownload = null; }
  }
  function store(x) { const b = wav(x), url = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); bytes.set(url, b); return { url, b, duration: x.length / SR }; }
  const tick = () => new Promise((res) => setTimeout(res, 0));

  // ---------- the library ----------
  const ROOTS = ['/Sounds/Pro SFX Library', '/Sounds/Music Beds'];
  const LIB = [
    [0, 'Ambience', 'AMB_City_Traffic_Distant_Loop', (r) => traffic(r)],
    [0, 'Ambience', 'AMB_Rain_On_Window_Medium', (r) => rain(r)],
    [0, 'Ambience', 'AMB_Room_Tone_Office_Quiet', (r) => roomTone(r)],
    [0, 'Foley/Doors', 'FOL_Door_Creak_Slow_Open', (r) => creak(r)],
    [0, 'Foley/Doors', 'FOL_Door_Slam_Heavy_Wood', (r) => slam(r)],
    [0, 'Foley/Footsteps', 'FOL_Footsteps_Gravel_Walk_01', (r) => footsteps(r, { steps: 6 })],
    [0, 'Foley/Footsteps', 'FOL_Footsteps_Gravel_Walk_02', (r) => footsteps(r, { steps: 8, gap: 0.46 })],
    [0, 'Foley/Footsteps', 'FOL_Footsteps_Gravel_Walk_03', (r) => footsteps(r, { steps: 5, gap: 0.6 })],
    [0, 'Impacts', 'IMPT_Cinematic_Boom_Sub_01', (r) => boom(r, { dur: 3.5, f0: 100, f1: 30, decay: 1.1, noise: 0.6, nDecay: 0.18 })],
    [0, 'Impacts', 'IMPT_Metal_Hit_Reverb_Tail', (r) => metal(r)],
    [0, 'Impacts', 'IMPT_Punch_Body_Close', (r) => punch(r)],
    [0, 'Risers', 'RISR_Noise_Sweep_Up_8s', (r) => riser(r)],
    [0, 'Risers', 'RISR_Tension_Synth_6s', (r) => tension(r)],
    [0, 'UI', 'UI_Click_Soft_01', (r) => click(r)],
    [0, 'UI', 'UI_Notification_Chime', (r) => chime(r)],
    [0, 'UI', 'UI_Pop_Bright', (r) => pop(r)],
    [0, 'Whooshes', 'WHSH_Air_Fast_Pass_01', (r) => whoosh(r, { dur: 0.9, lo: 600, hi: 5000, peak: 0.5, q: 0.9 })],
    [0, 'Whooshes', 'WHSH_Cloth_Swish_Short', (r) => whoosh(r, { dur: 0.5, lo: 900, hi: 3500, peak: 0.35, q: 1.6, grit: 0.6 })],
    [0, 'Whooshes', 'WHSH_Heavy_Low_Swipe_02', (r) => whoosh(r, { dur: 1.6, lo: 120, hi: 900, peak: 0.55, q: 1, sub: 0.7 })],
    [0, 'Whooshes', 'WHSH_Reverse_Rise_Into_Hit', (r) => reverseHit(r)],
    [1, '', 'Cinematic_Build_Trailer_Bed', (r) => trailerBed(r)],
    [1, '', 'Lofi_Bed_Rainy_Afternoon_90bpm', (r) => song(r, { dur: 21.3, bpm: 90, root: 53, inst: 'keys', drums: 'lofi', bright: 1700, crackle: 30, swing: 0.08 })],
  ];
  const T0 = Date.now() - 86400e3 * 30;
  let library = null;
  async function buildLibrary() {
    const out = [];
    for (const [ri, rel, name, make] of LIB) {
      const root = ROOTS[ri], dir = rel ? `${root}/${rel}` : root, path = `${dir}/${name}.wav`;
      const s = store(make(rand(hash(name))));
      bytes.set(path, s.b);
      out.push({ path, url: s.url, name, ext: 'wav', dir, root, rel, size: s.b.byteLength, mtime: T0 + out.length * 3600e3, duration: s.duration, channels: 1, sampleRate: SR, bits: 16 });
      await tick(); // let the page breathe while the sounds are made
    }
    return out;
  }
  const libraryReady = buildLibrary().then((l) => (library = l));

  // ---------- simulated online search ----------
  // Each family: how it sounds, and titles for its results.
  const FAM = {
    whoosh: { make: (r, v) => whoosh(r, { dur: 0.5 + v * 1.4, lo: 150 + r() * 700, hi: 1500 + r() * 4000, peak: 0.35 + r() * 0.3, q: 0.8 + r(), sub: r() < 0.3 ? 0.6 : 0 }), names: ['Fast pass', 'Air swoosh', 'Low swipe', 'Sword swish', 'Cloth flap', 'Fly-by', 'Transition whoosh', 'Soft swish'] },
    impact: { make: (r, v) => (r() < 0.3 ? metal(r, { base: 300 + r() * 500, ring: 0.6 + v }) : boom(r, { dur: 1.2 + v * 2.5, f0: 90 + r() * 80, f1: 30 + r() * 20, decay: 0.3 + v, noise: 0.3 + r() * 0.6 })), names: ['Cinematic hit', 'Sub boom', 'Metal clang', 'Heavy thud', 'Trailer impact', 'Punch', 'Body fall', 'Deep slam'] },
    riser: { make: (r, v) => (r() < 0.5 ? riser(r, { dur: 3 + v * 6 }) : tension(r, { dur: 3 + v * 5, base: 40 + r() * 40 })), names: ['Tension riser', 'Noise sweep up', 'Build-up', 'Synth rise', 'Suspense swell', 'Uplifter'] },
    rain: { make: (r, v) => rain(r, { dur: 6 + v * 8, drops: 10 + r() * 50, heavy: 0.5 + r() }), names: ['Rain on roof', 'Light rain', 'Rain on window', 'Downpour', 'Drizzle on leaves', 'Rain in the city'] },
    wind: { make: (r, v) => wind(r, { dur: 6 + v * 8 }), names: ['Wind gusts', 'Mountain wind', 'Wind through trees', 'Howling wind', 'Breeze'] },
    city: { make: (r, v) => traffic(r, { dur: 6 + v * 8 }), names: ['City street', 'Distant traffic', 'Cars passing', 'Busy road', 'Night city'] },
    room: { make: (r, v) => roomTone(r, { dur: 6 + v * 8 }), names: ['Room tone', 'Office hum', 'Empty hall', 'Quiet apartment', 'Studio air'] },
    ui: { make: (r) => [click, pop, chime][Math.floor(r() * 3)](r, { f0: 600 + r() * 2400, notes: [79 + Math.floor(r() * 8), 86 + Math.floor(r() * 6)] }), names: ['Button click', 'Soft pop', 'Notification', 'Tap', 'Toggle', 'Success chime', 'Bubble pop'] },
    foley: { make: (r, v) => [footsteps, creak, slam][Math.floor(r() * 3)](r, { steps: 4 + Math.floor(v * 6), gap: 0.4 + r() * 0.3 }), names: ['Footsteps on gravel', 'Door creak', 'Door slam', 'Steps on wood', 'Cupboard close', 'Old hinge'] },
    birds: { make: (r, v) => birds(r, { dur: 5 + v * 8 }), names: ['Morning birds', 'Songbirds in a park', 'Forest dawn chorus', 'Garden birds', 'Sparrows'] },
    glitch: { make: (r, v) => glitch(r, { dur: 0.6 + v * 2 }), names: ['Data glitch', 'Digital stutter', 'Signal error', 'Bit crush burst', 'Interference'] },
    texture: { make: (r, v) => (r() < 0.5 ? whoosh(r, { dur: 1 + v * 4, lo: 80 + r() * 300, hi: 600 + r() * 3000, peak: 0.3 + r() * 0.4, q: 1.5 + r() * 3 }) : wind(r, { dur: 4 + v * 6 })), names: ['Texture', 'Close recording', 'Field recording', 'Distant', 'Layer', 'Variation'] },
  };
  const MUSIC = {
    'm-chill': { o: { bpm: 84, inst: 'keys', drums: 'lofi', bright: 1600, crackle: 25, swing: 0.08 }, names: ['Late night study', 'Rainy window', 'Coffee break', 'Slow Sunday', 'Tape memories'] },
    'm-cinematic': { o: { bpm: 110, minor: true, inst: 'strings', drums: 'taiko', bright: 3200, grow: 0.6 }, names: ['Rise of the hero', 'Epic horizon', 'Final stand', 'Trailer build', 'Into the storm'] },
    'm-dark': { o: { bpm: 70, minor: true, inst: 'pad', drums: 'taiko', bright: 900 }, names: ['Shadows', 'Under the floor', 'Cold case', 'Night watch', 'The basement'] },
    'm-emotional': { o: { bpm: 72, inst: 'keys', drums: 'none', bright: 2400 }, names: ['First light', 'Letters home', 'Quiet piano', 'Remember', 'Slow goodbye'] },
    'm-upbeat': { o: { bpm: 120, inst: 'pluck', drums: 'four', bright: 4000 }, names: ['Bright idea', 'Good morning', 'Startup', 'Sunny side', 'On the move'] },
    'm-ambient': { o: { bpm: 60, inst: 'pad', drums: 'none', bright: 1400 }, names: ['Floating', 'Still water', 'Open sky', 'Drift', 'Slow air'] },
    'm-electronic': { o: { bpm: 124, minor: true, inst: 'saw', drums: 'four', bright: 3500 }, names: ['Neon drive', 'Pulse', 'Afterhours', 'Synth city', 'Grid'] },
    'm-acoustic': { o: { bpm: 96, inst: 'pluck', drums: 'none', bright: 3800 }, names: ['Back porch', 'Open road', 'Campfire', 'Wooden house', 'Wanderer'] },
    'm-rock': { o: { bpm: 132, inst: 'dist', drums: 'rock', bright: 3600 }, names: ['Loud and proud', 'Garage days', 'Full throttle', 'Highway', 'Riot'] },
  };
  const CAT_FAM = { whoosh: 'whoosh', transition: 'whoosh', impact: 'impact', braam: 'impact', explosion: 'impact', weapons: 'impact', drop: 'impact', riser: 'riser', pad: 'riser', sting: 'ui', ui: 'ui', tech: 'ui', meme: 'ui', glitch: 'glitch', scifi: 'glitch', ambience: 'room', nature: 'rain', animals: 'birds', foley: 'foley', human: 'foley', crowd: 'city', vehicles: 'city' };
  const WORDS = [[/whoosh|swoosh|swish|swipe|woosh|fly ?by|pass/, 'whoosh'], [/hit|impact|boom|punch|slam|thud|crash|explo|clang|kick/, 'impact'], [/rise|riser|build|swell|tension|sweep/, 'riser'],
    [/rain|storm|drizzle|water|thunder/, 'rain'], [/wind|breeze|gust|air/, 'wind'], [/city|traffic|street|car|road|urban/, 'city'], [/room ?tone|ambien|hum|office|hall/, 'room'],
    [/click|button|ui|pop|tap|notif|chime|ding|bell|beep/, 'ui'], [/foot|step|walk|door|creak|hinge|foley/, 'foley'], [/bird|forest|park|dawn|chirp/, 'birds'], [/glitch|digital|error|static|data/, 'glitch']];
  const MUSIC_WORDS = [[/lo-?fi|chill|study|jazz|hip ?hop/, 'm-chill'], [/epic|cinematic|trailer|orchestr|hero/, 'm-cinematic'], [/dark|horror|suspense|creepy|tense/, 'm-dark'],
    [/piano|sad|emotional|calm piano/, 'm-emotional'], [/happy|upbeat|corporate|bright|fun/, 'm-upbeat'], [/ambient|calm|relax|meditat|drone/, 'm-ambient'],
    [/electro|edm|house|techno|synth|beat/, 'm-electronic'], [/acoustic|guitar|folk/, 'm-acoustic'], [/rock|punk|metal|guitar riff/, 'm-rock']];
  const LIC = [['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'], ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'], ['CC BY-NC 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/'], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/']];
  const LABEL = { freesound: 'Freesound', jamendo: 'Jamendo', wikimedia: 'Wikimedia Commons', internetarchive: 'Internet Archive', nasa: 'NASA', europeana: 'Europeana', xenocanto: 'xeno-canto' };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const made = new Map(); // id → result, so a repeated search plays the same sounds

  function planFor(q) {
    const chosen = q.sources === 'all' || !Array.isArray(q.sources) ? Object.keys(LABEL) : q.sources;
    const music = q.cat ? /^m-/.test(q.cat) || q.cat === 'all-music' : q.category === 'music';
    const want = music ? ['jamendo', 'internetarchive'] : ['freesound', 'wikimedia', 'internetarchive'];
    const plan = want.filter((id) => chosen.includes(id));
    return plan.length ? plan : [chosen[0] || 'freesound'];
  }
  async function search(q) {
    const id = q.sources[0], page = q.page || 1;
    const query = String(q.query || '').trim().toLowerCase();
    const music = q.cat ? /^m-/.test(q.cat) || q.cat === 'all-music' : q.category === 'music' || (q.category === 'all' && MUSIC_WORDS.some(([rx]) => rx.test(query)));
    const r = rand(hash(JSON.stringify([id, query, q.cat, q.category, q.filters, page])));
    const n = page > 1 ? 4 : id === 'freesound' || id === 'jamendo' ? 9 : 4;
    const items = [], order = new Map();
    const pick = (names, k) => { // each name once per page, in a shuffled order
      if (!order.has(names)) order.set(names, names.map((nm) => [r(), nm]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
      const o = order.get(names); return o[k % o.length];
    };
    for (let k = 0; k < n; k++) {
      let fam, title;
      const v = r();
      const lic = LIC[Math.floor(r() * LIC.length)];
      if (music) {
        const key = (q.cat && MUSIC[q.cat] && q.cat) || (MUSIC_WORDS.find(([rx]) => rx.test(query)) || [])[1] || Object.keys(MUSIC)[Math.floor(r() * 9)];
        fam = MUSIC[key];
        title = pick(fam.names, k) + (k >= fam.names.length ? ` (${['30s edit', 'loop', 'alt mix', 'short'][k % 4]})` : '');
        items.push({ fam, music: true, title, lic, v, key, seed: Math.floor(r() * 1e9) });
      } else {
        const key = (q.cat && CAT_FAM[q.cat]) || (WORDS.find(([rx]) => rx.test(query)) || [])[1] || (q.cat === 'all-sfx' ? Object.keys(FAM)[Math.floor(r() * 11)] : 'texture');
        fam = FAM[key];
        const word = query && key === 'texture' ? cap(query) + ' ' : '';
        title = word + pick(fam.names, k).replace(/^./, (c) => (word ? c.toLowerCase() : c)) + (k >= fam.names.length || r() < 0.4 ? ` ${String(1 + k).padStart(2, '0')}` : '');
        items.push({ fam, music: false, title, lic, v, key, seed: Math.floor(r() * 1e9) });
      }
    }
    const out = [];
    for (const it of items) {
      if (q.commercial && /NC/.test(it.lic[0])) continue;
      const rid = `${id}:demo-${it.seed}`;
      if (!made.has(rid)) {
        const rr = rand(it.seed);
        const x = it.music ? song(rr, { ...it.fam.o, dur: 12, root: 50 + Math.floor(rr() * 8) }) : it.fam.make(rr, it.v);
        const s = store(x);
        const peaks = []; const step = Math.max(1, Math.floor(x.length / 120));
        for (let i = 0; i < x.length; i += step) { let m = 0; for (let j = i; j < i + step && j < x.length; j++) m = Math.max(m, Math.abs(x[j])); peaks.push(m); }
        const lic = it.lic;
        made.set(rid, {
          id: rid, source: id, sourceLabel: LABEL[id] || id, title: it.title, creator: 'Soundbox demo', duration: s.duration,
          license: lic[0], licenseUrl: lic[1], previewUrl: s.url, downloadUrl: s.url, pageUrl: '', ext: 'wav',
          tags: [it.key.replace(/^m-/, ''), 'demo'], category: it.music ? 'music' : 'sound_effect', waveformPeaks: peaks,
          flags: { commercial: !/NC/.test(lic[0]), attribution: /BY/.test(lic[0]), noDerivs: false },
          attribution: `"${it.title}" by Soundbox demo ${lic[0] === 'CC0' ? 'is dedicated to the public domain (CC0)' : `is licensed under ${lic[0]} (${lic[1]})`}. (A sound made for the website demo.)`,
        });
        await tick();
      }
      out.push(made.get(rid));
    }
    await new Promise((res) => setTimeout(res, 180 + Math.random() * 320)); // a network-ish pause
    return { items: out, hasMore: page < 2, total: out.length * 2 };
  }

  // ---------- state ----------
  const settings = {
    freesoundKey: '', jamendoClientId: '', europeanaKey: '', xenocantoKey: '', pixabayKey: '', downloadDir: '/Sounds/Soundbox Downloads', visualDir: '/Clips/Soundbox Visuals', pythonPath: '', resolveBin: 'Soundbox',
    autoplay: true, volume: 0.8, alwaysOnTop: false, theme: 'system', hideEmptyCats: false, fps: '24', showTimecode: true, host: 'resolve', sources: 'all',
    startTab: 'library', uiScale: 1, commercialDefault: false, fileNaming: 'title-creator-library', fileTemplate: '', dlFolders: 'category', watchFolders: true,
  };
  let folders = ROOTS.slice();
  let favorites = ['/Sounds/Pro SFX Library/Whooshes/WHSH_Air_Fast_Pass_01.wav', '/Sounds/Music Beds/Lofi_Bed_Rainy_Afternoon_90bpm.wav', '/Sounds/Pro SFX Library/Impacts/IMPT_Cinematic_Boom_Sub_01.wav'];
  let onlineFavorites = [];
  let tags = { '/Sounds/Pro SFX Library/Impacts/IMPT_Cinematic_Boom_Sub_01.wav': ['trailer'], '/Sounds/Music Beds/Cinematic_Build_Trailer_Bed.wav': ['trailer'] };
  let catOverride = {};
  const downloadInfo = {};
  const downloads = {};
  const listeners = {};
  const say = (msg, kind = '') => { try { window.toast(msg, kind); } catch (e) {} };
  const appName = () => (CFG.platform === 'darwin' ? 'Finder' : 'Explorer');
  const HOSTS = [
    { id: 'resolve', name: 'DaVinci Resolve', short: 'Resolve', initials: 'DR', import: 'Import', playhead: true, installed: true, note: 'In the app, Import puts sounds in Resolve’s Media Pool and At Playhead on the timeline.' },
    { id: 'premiere', name: 'Adobe Premiere Pro', short: 'Premiere', initials: 'Pr', import: 'Import', playhead: true, installed: true, note: 'In the app, Import and At Playhead use the Soundbox panel inside Premiere.' },
    { id: 'fcp', name: 'Final Cut Pro', short: 'Final Cut', initials: 'FC', import: 'Import', playhead: false, installed: true, note: 'In the app, Import adds the sounds to an event in Final Cut.' },
  ];
  const keys = () => ({ freesound: settings.freesoundKey, jamendo: settings.jamendoClientId, europeana: settings.europeanaKey, xenocanto: settings.xenocantoKey });
  const onlineFavList = () => onlineFavorites.map((it) => (downloads[it.id] ? { ...it, localPath: downloads[it.id], localUrl: it.previewUrl } : it));
  const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Sound';

  // ---------- a context menu in the page (the app uses the system's) ----------
  let lastPoint = { x: 200, y: 200 };
  document.addEventListener('contextmenu', (e) => { lastPoint = { x: e.clientX, y: e.clientY }; }, true);
  function popup(items) {
    return new Promise((resolve) => {
      document.querySelectorAll('.demo-menu').forEach((m) => m.remove());
      let done = false;
      const finishWith = (v) => { if (done) return; done = true; document.querySelectorAll('.demo-menu').forEach((m) => m.remove()); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc, true); removeEventListener('blur', away); resolve(v); };
      const away = () => finishWith(null); // a click on the page around the demo
      const outside = (e) => { if (!e.target.closest('.demo-menu')) finishWith(null); };
      const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finishWith(null); } };
      const build = (list, x, y, depth) => {
        const m = document.createElement('div');
        m.className = 'demo-menu';
        m.setAttribute('role', 'menu');
        for (const it of list) {
          if (it.type === 'separator') { m.appendChild(Object.assign(document.createElement('hr'), {})); continue; }
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = it.label;
          b.disabled = it.enabled === false;
          if (it.checked) b.classList.add('checked');
          if (it.submenu) {
            b.classList.add('sub');
            b.addEventListener('pointerenter', () => { m.querySelectorAll(':scope ~ .demo-menu').forEach((s) => s.remove()); document.querySelectorAll('.demo-menu').forEach((s) => { if (+s.dataset.depth > depth) s.remove(); }); const rc = b.getBoundingClientRect(); build(it.submenu, rc.right - 4, rc.top - 5, depth + 1); });
          } else {
            b.addEventListener('pointerenter', () => document.querySelectorAll('.demo-menu').forEach((s) => { if (+s.dataset.depth > depth) s.remove(); }));
            b.addEventListener('click', () => finishWith(it.id));
          }
          m.appendChild(b);
        }
        m.dataset.depth = depth;
        document.body.appendChild(m);
        const w = m.offsetWidth, h = m.offsetHeight;
        m.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
        m.style.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + 'px';
      };
      build(items, lastPoint.x, lastPoint.y, 0);
      setTimeout(() => { addEventListener('pointerdown', outside, true); addEventListener('keydown', esc, true); addEventListener('blur', away); }, 0);
    });
  }

  const api = {
    getConfig: async () => ({ settings: { ...settings }, folders: folders.slice(), favorites: favorites.slice(), downloads: {}, downloadInfo, tags, catOverride, onlineFavorites: onlineFavList(), platform: CFG.platform || 'linux', categories: CFG.categories || [], donateUrl: '' }),
    setSettings: async (patch) => {
      Object.assign(settings, patch || {});
      if (patch && 'uiScale' in patch) api.setZoom(patch.uiScale);
      return { ...settings };
    },
    pickFolder: async () => { say('In the app, this opens a folder on your computer.'); return null; },
    addFolders: async () => { say('In the app, you pick a folder of sounds on your computer here.'); return folders.slice(); },
    removeFolder: async (dir) => { folders = folders.filter((f) => f !== dir); return folders.slice(); },
    getLibrary: async () => { await libraryReady; return library.filter((e) => folders.includes(e.root) || e.root === settings.downloadDir); },
    scan: async () => { await libraryReady; return library.filter((e) => folders.includes(e.root) || e.root === settings.downloadDir); },
    toggleFav: async (id) => { favorites = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]; return favorites.slice(); },
    audioBytes: async (src) => {
      if (!src) return null;
      const b = bytes.get(src.path || src.url);
      if (b) return b.slice(0);
      const url = src.url || remote.get(src.path);
      return url && /^https?:/.test(url) ? fetchBytes(url, src.max || (src.path ? 20e6 : 80e6), src.slot === 'player') : null;
    },
    cancelAudio: async () => { if (playerDownload) playerDownload.abort(); playerDownload = null; },
    getThumbs: async (paths) => ({ ready: {}, decode: paths }),
    putThumb: async () => {},
    imageBytes: async (url) => (/^https:\/\/([a-z0-9-]+\.)*(freesound|xeno-canto)\.org\//.test(url) ? fetchBytes(url, 4e6) : null),
    getOnlineThumbs: async () => ({}),
    putOnlineThumb: async () => {},
    openverseWaveform: async (id) => {
      if (!ON) return {};
      try { return { points: await ON.openverseWaveform(id) }; } catch (err) { return { error: err.message, limited: err.status === 429 }; }
    },
    startDrag: () => say(`In the app, you'd now drop it onto your ${HOSTS.find((h) => h.id === settings.host)?.short || 'editor'} timeline.`, 'ok'),
    reveal: async () => { say(`In the app, this shows the file in ${appName()}.`); return true; },
    openDownloads: async () => { say(`In the app, this opens the folder with your downloads in ${appName()}.`); return null; },
    popupMenu: (items) => popup(items),
    openUrl: async (u) => { if (/^https?:\/\//.test(u)) window.open(u, '_blank', 'noopener'); },
    checkUpdate: async () => null,
    toggleOnlineFav: async (item) => {
      onlineFavorites = onlineFavorites.some((x) => x.id === item.id) ? onlineFavorites.filter((x) => x.id !== item.id) : [item, ...onlineFavorites];
      return onlineFavList();
    },
    renameFile: async (p, name) => {
      const e = library.find((x) => x.path === p);
      const clean = String(name || '').trim();
      if (!e) return { error: 'This sound is no longer in your library.' };
      if (!clean) return { error: 'The name can\'t be empty.' };
      if (/[\\/:*?"<>|]/.test(clean)) return { error: 'A name can\'t contain any of these: / \\ : * ? " < > |' };
      const np = `${e.dir}/${clean}.${e.ext}`;
      const move = (o) => { if (o[p] !== undefined) { o[np] = o[p]; delete o[p]; } };
      move(tags); move(catOverride); move(downloadInfo);
      favorites = favorites.map((x) => (x === p ? np : x));
      if (bytes.has(p)) bytes.set(np, bytes.get(p));
      if (remote.has(p)) remote.set(np, remote.get(p));
      Object.assign(e, { path: np, name: clean });
      return { entry: { ...e }, favorites: favorites.slice(), tags, downloadInfo, catOverride };
    },
    setTags: async (changes) => { for (const [p, l] of Object.entries(changes || {})) { const c = [...new Set((l || []).map((x) => String(x).trim()).filter(Boolean))]; if (c.length) tags[p] = c; else delete tags[p]; } return tags; },
    setCats: async (changes) => { for (const [p, id] of Object.entries(changes || {})) { if (id) catOverride[p] = id; else delete catOverride[p]; } return catOverride; },
    searchOnline: async (q) => {
      if (!ON) return search(q);
      try {
        const res = await ON.search({ ...q, keys: keys() });
        for (const it of res.items) if (downloads[it.id]) { it.localPath = downloads[it.id]; it.localUrl = it.previewUrl; }
        return res;
      } catch (err) { return { items: [], hasMore: false, error: err.message || String(err) }; }
    },
    planSources: async (q) => (ON ? ON.plan({ ...q, keys: keys() }) : planFor(q)),
    checkSource: async (id, key) => (ON ? ON.checkSource(id, key)
      : ['openverse', 'internetarchive', 'nasa'].includes(id) ? { state: 'ok', message: 'Connected (demo)' } : key ? { state: 'ok', message: 'Keys aren’t checked in the demo.' } : { state: 'none', message: 'No key set' }),
    download: async (item) => {
      await libraryReady;
      const dir = settings.dlFolders === 'none' ? settings.downloadDir : `${settings.downloadDir}/${safe(settings.dlFolders === 'category' ? ((CFG.categories || []).find((c) => c.id === item.sbCat) || { name: 'Other' }).name : item.sourceLabel)}`;
      // A real result: "saved" in the demo's library, playing from the library it came from.
      const live = !bytes.has(item.previewUrl);
      const ext = live ? String(item.ext || '').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3' : 'wav';
      const name = safe(String(item.title).replace(/\.(wav|mp3|ogg|oga|flac|aiff?|m4a|opus)$/i, ''));
      const path = `${dir}/${name}.${ext}`;
      let b = bytes.get(item.previewUrl) || null;
      if (live) b = await fetchBytes(item.previewUrl, 20e6);
      else await new Promise((res) => setTimeout(res, 500));
      const e = { path, url: item.previewUrl, name, ext, dir, root: settings.downloadDir, rel: dir.slice(settings.downloadDir.length + 1), size: b ? b.byteLength : 0, mtime: Date.now(), duration: item.duration ?? null,
        channels: live ? null : 1, sampleRate: live ? null : SR, bits: live ? undefined : 16 };
      if (b) bytes.set(path, b); else remote.set(path, item.previewUrl);
      if (!library.some((x) => x.path === path)) library.push(e);
      downloads[item.id] = path;
      return e;
    },
    sendToResolve: async () => ({ ok: true, message: 'In the app, this sends the sounds to Resolve.' }),
    listHosts: async () => ({ hosts: HOSTS.filter((h) => h.id !== 'fcp' || CFG.platform === 'darwin'), premiereConnected: false }),
    sendToHost: async ({ host, action, files }) => {
      const h = HOSTS.find((x) => x.id === host) || HOSTS[0], n = (files || []).length;
      return { ok: true, message: `In the app, this ${action === 'playhead' ? 'places' : 'imports'} ${n !== 1 ? n + ' sounds' : files[0].kind ? 'the clip' : 'the sound'} ${action === 'playhead' ? 'at the playhead in' : 'into'} ${h.short}.` };
    },
    installPremierePanel: async () => ({ ok: false, error: 'In the app, this installs the Soundbox panel in Premiere.' }),
    premiereStatus: async () => false,
    setZoom: async (v) => { document.documentElement.style.zoom = String(+v || 1); },
    exportSettings: async () => { say('In the app, this saves your settings to a file.'); return null; },
    importSettings: async () => { say('In the app, this loads settings from a file.'); return null; },
    on: (channel, fn) => { (listeners[channel] = listeners[channel] || []).push(fn); },
  };
  // ---------- Visuals: the app's own search (Internet Archive and NASA; Pixabay with a visitor's key) ----------
  const VS = CFG.visuals || null, visSaved = new Map(), visCat = {};
  let visFavs = [];
  const visKeys = () => ({ pixabay: settings.pixabayKey });
  const visMark = (l) => { for (const it of l) { const e = visSaved.get(it.id); if (e) { it.localPath = e.path; it.localUrl = e.url; } } return l; };
  Object.assign(api, {
    getVisuals: async () => ({ folders: [], favorites: visFavs, categories: ((CFG.visCats || {}).VISUAL_CATEGORIES || []).map(({ id, name, hint, color }) => ({ id, name, hint, color })), dir: settings.visualDir }),
    scanVisuals: async () => [...visSaved.values()].map((f) => ({ ...f, utags: tags[f.path] || [], autoCats: f.cats, catSet: !!visCat[f.path], cats: visCat[f.path] ? [visCat[f.path]] : f.cats })),
    setVisualCats: async (changes) => { for (const [p, id] of Object.entries(changes || {})) { if (id) visCat[p] = id; else delete visCat[p]; } },
    renameVisual: async (p, name) => {
      const e = [...visSaved.values()].find((x) => x.path === p), clean = String(name || '').trim();
      if (!e || !clean || /[\\/:*?"<>|]/.test(clean)) return { error: !e ? 'This file is no longer in your folders.' : !clean ? 'The name can\'t be empty.' : 'A name can\'t contain any of these: / \\ : * ? " < > |' };
      const np = p.replace(/[^/]+$/, `${clean}.${e.ext}`); for (const o of [tags, visCat]) if (o[p]) { o[np] = o[p]; delete o[p]; }
      visFavs = visFavs.map((x) => (x.id === p ? { ...x, id: np, path: np, title: clean } : x)); Object.assign(e, { id: np, path: np, title: clean });
      return { path: np, favorites: visFavs.map((x) => ({ ...x })) };
    },
    addVisualFolder: async () => { say('In the app, you pick a folder with your own overlays here.'); return []; },
    removeVisualFolder: async () => [],
    planVisuals: async (q) => (VS ? VS.plan({ ...q, keys: visKeys() }) : []),
    searchVisuals: async (q) => { try { const r = await VS.search({ ...q, keys: visKeys() }); visMark(r.items); return r; } catch (e) { return { items: [], hasMore: false, error: e.message || String(e), needsKey: !!e.needsKey }; } },
    visualPack: async (id) => { try { const r = await VS.pack(id); visMark(r.items); return r; } catch (e) { return { items: [], error: e.message || String(e) }; } },
    overlayStart: async () => { say('In the app, this makes the video file on your computer.'); return null; },
    inDemo: 'In the app, your own GIFs become clips your editor opens.',
    gifRead: async ({ path: p }) => { const e = [...visSaved.values()].find((x) => x.path === p); return e && e.src ? { data: await (await fetch(e.url)).arrayBuffer(), type: e.src.type } : null; },
    visualBackground: async () => null, visualPoster: async () => null, // a web page can't read these pictures
    toggleVisualFav: async (it) => { visFavs = visFavs.some((x) => x.id === it.id) ? visFavs.filter((x) => x.id !== it.id) : [it, ...visFavs]; return visMark(visFavs.map((x) => ({ ...x }))); },
    downloadVisual: async (it) => { // "saved" in the demo's list, still playing from the library it came from
      for (let k = 1; k <= 5; k++) { await new Promise((r) => setTimeout(r, 160)); (listeners['visuals:progress'] || []).forEach((fn) => fn({ id: it.id, got: k, total: 5 })); }
      const path = `${settings.visualDir}/${safe(it.title)}.${it.ext || 'mp4'}`;
      visSaved.set(it.id, { ...it, id: path, kind: 'local', path, url: it.previewUrl, root: settings.visualDir, rel: '', mtime: Date.now(), codec: null, saved: true, anim: null, src: it.anim ? { type: it.anim } : null });
      return { path, url: it.previewUrl };
    },
  });
  const checkOther = api.checkSource;
  api.checkSource = async (id, key) => (id === 'pixabay' && VS ? VS.checkPixabay(key) : checkOther(id, key));
  window.api = new Proxy(api, { get: (t, k) => (k in t ? t[k] : async () => null) });
})();
