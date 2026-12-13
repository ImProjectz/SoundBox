// Illustrations behind the category tiles on the Online tab, drawn in code (no image files).
// One idea runs through all of them: the thing, and the sound it makes. Every tile shows its
// subject on the right and, along the bottom, a waveform shaped like that sound on a timeline
// (an impact's spike and decay, a riser's crescendo, footsteps' even ticks…).
// Style: the category colour (currentColor) at three depths, a soft glow behind the subject,
// small white highlights; the left side stays calm so the name reads. Canvas: 200 × 110.
(function (root) {
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; // seeded: tiles never change
  const n = (v) => +v.toFixed(1);
  const BACK = 0.16, MID = 0.36, FRONT = 0.72;

  // ----- drawing helpers -----
  const F = (d, o = MID, extra = '') => `<path d="${d}" fill="currentColor" opacity="${o}" ${extra}/>`;
  const W = (d, o = 0.6) => `<path d="${d}" fill="#fff" opacity="${o}"/>`; // highlight
  const S = (d, w = 2, o = MID, extra = '') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}" ${extra}/>`;
  const C = (x, y, r, o = MID) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="currentColor" opacity="${o}"/>`;
  const CW = (x, y, r, o = 0.6) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#fff" opacity="${o}"/>`;
  const CS = (x, y, r, w = 2, o = MID) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="currentColor" stroke-width="${w}" opacity="${o}"/>`;
  const R = (x, y, w, h, rx = 2, o = MID, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="currentColor" opacity="${o}" ${extra}/>`;
  const RW = (x, y, w, h, rx = 1, o = 0.5) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="#fff" opacity="${o}"/>`;
  const E = (x, y, rx, ry, o = MID, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="currentColor" opacity="${o}" ${extra}/>`;
  const ES = (x, y, rx, ry, w = 2, o = MID, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="none" stroke="currentColor" stroke-width="${w}" opacity="${o}" ${extra}/>`;
  const G = (t, body) => `<g transform="${t}">${body}</g>`;
  const star4 = (x, y, r, o = FRONT) => F(`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`, o);
  const dots = (k, seed, x0, x1, y0, y1, rmax = 1.4, o = 0.5) => { const r = rnd(seed); let s = ''; for (let i = 0; i < k; i++) s += C(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 0.5 + r() * rmax, n(o * (0.4 + r() * 0.6))); return s; };
  const poly = (pts) => 'M' + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z';
  const burst = (cx, cy, k, r0, r1, seed = 1, jitter = 0) => { const r = rnd(seed); const p = []; for (let i = 0; i < k * 2; i++) { const a = (i / (k * 2)) * Math.PI * 2 - Math.PI / 2, rr = (i % 2 ? r0 : r1) * (1 - jitter / 2 + r() * jitter); p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } return poly(p); };
  const waveLine = (y, amp, len, phase = 0, x0 = -10, x1 = 210) => { let d = ''; for (let x = x0; x <= x1; x += 3) d += `${x === x0 ? 'M' : 'L'}${x} ${n(y + Math.sin((x + phase) / len * Math.PI * 2) * amp)}`; return d; };
  const band = (yTop, yBot, amp, len, phase) => { let d = ''; for (let x = -10; x <= 210; x += 4) d += `${x === -10 ? 'M' : 'L'}${x} ${n(yTop + Math.sin((x + phase) / len * Math.PI * 2) * amp)}`; for (let x = 210; x >= -10; x -= 4) d += `L${x} ${n(yBot + Math.sin((x + phase + 30) / len * Math.PI * 2) * amp * 0.7)}`; return d + 'Z'; };

  // ----- the sound: an envelope (0…1 across the tile) drawn as a waveform along the bottom -----
  const bell = (c, w) => (t) => Math.exp(-(((t - c) / w) ** 2));
  const hit = (at, decay, pre = 0.04) => (t) => (t < at ? pre : Math.exp(-(t - at) * decay));
  const sum = (...fs) => (t) => Math.min(1, fs.reduce((a, f) => a + f(t), 0));
  const ticks = (ats, decay, h = 1) => (t) => Math.max(0.03, ...ats.map((a, i) => (t >= a ? (Array.isArray(h) ? h[i] : h) * Math.exp(-(t - a) * decay) : 0)));
  const ENV = {
    whoosh: bell(0.74, 0.13), impact: hit(0.6, 9), riser: (t) => 0.04 + 0.96 * t ** 2.6, drop: (t) => (t < 0.5 ? 0.05 + t * 0.2 : Math.max(0.04, 1 - (t - 0.5) * 1.9)),
    transition: bell(0.7, 0.2), braam: (t) => (t < 0.48 ? 0.05 : Math.min(1, (t - 0.48) * 9) * (0.85 + 0.15 * Math.sin(t * 60))), pad: (t) => 0.32 + 0.1 * Math.sin(t * 9),
    sting: (t) => (t < 0.55 ? 0.04 : 0.35 + 0.65 * Math.exp(-(t - 0.55) * 4) * (0.7 + 0.3 * Math.sin(t * 90))),
    glitch: (t) => { const k = Math.floor(t * 34); return [0, 1, 4, 7, 9, 13, 14, 18, 21, 22, 25, 27, 30, 31, 33].includes(k) ? 0.85 : 0.08; },
    ui: ticks([0.5, 0.6, 0.7, 0.8, 0.9], 40, 0.55), ambience: (t) => 0.4, nature: (t) => 0.5 + 0.08 * Math.sin(t * 14),
    animals: ticks([0.52, 0.57, 0.62, 0.78, 0.83], 30, [0.7, 0.9, 0.6, 0.8, 0.95]), foley: ticks([0.46, 0.57, 0.68, 0.79, 0.9], 22, 0.85),
    human: (t) => [[0.45, 0.58], [0.63, 0.72], [0.76, 0.93]].some(([a, b]) => t > a && t < b) ? 0.45 + 0.4 * Math.abs(Math.sin(t * 70)) : 0.05,
    crowd: (t) => 0.15 + 0.6 * Math.min(1, Math.max(0, (t - 0.4) * 2.2)), vehicles: bell(0.74, 0.16), weapons: ticks([0.58, 0.8], 14),
    explosion: hit(0.55, 4.5), scifi: (t) => 0.4 + 0.35 * Math.sin(t * 30) * Math.sin(t * 6), tech: ticks([0.62, 0.69], 26),
    cartoon: ticks([0.48, 0.64, 0.76, 0.85, 0.91, 0.95], 16, [1, 0.75, 0.55, 0.4, 0.28, 0.18]), meme: (t) => [[0.45, 0.55], [0.6, 0.7], [0.75, 0.97]].some(([a, b]) => t > a && t < b) ? 0.9 : 0.04,
    'm-cinematic': (t) => 0.08 + 0.92 * Math.max(0, Math.min(1, (t - 0.35) * 1.6)) ** 2, 'm-dark': (t) => 0.22 + 0.18 * Math.sin(t * 7) + (t > 0.7 ? 0.25 * Math.exp(-(t - 0.7) * 6) : 0),
    'm-emotional': ticks([0.48, 0.6, 0.7, 0.82, 0.9], 6, 0.5), 'm-upbeat': (t) => 0.25 + 0.6 * Math.exp(-((t * 16) % 1) * 5),
    'm-chill': (t) => 0.18 + 0.4 * Math.exp(-(((t + 0.03) * 11) % 1) * 6), 'm-ambient': (t) => 0.28 + 0.14 * Math.sin(t * 8),
    'm-electronic': (t) => 0.15 + 0.75 * (1 - Math.exp(-((t * 13) % 1) * 7)), 'm-acoustic': ticks([0.46, 0.56, 0.66, 0.76, 0.86], 7, 0.75), 'm-rock': (t) => 0.75 + 0.2 * Math.sin(t * 40),
  };
  function waveform(id) {
    const env = ENV[id] || ((t) => 0.4), r = rnd(id.length * 977 + id.charCodeAt(0) * 31);
    const mid = 94, amp = 11, top = [], bot = [];
    for (let x = 0; x <= 200; x += 2) { const a = Math.max(0.03, env(x / 200)) * (0.55 + 0.45 * r()); top.push(`${x} ${n(mid - a * amp)}`); bot.push(`${x} ${n(mid + a * amp)}`); }
    return `<path d="M${top.join('L')}L${bot.reverse().join('L')}Z" fill="currentColor" opacity=".55" mask="url(#fx-${id})"/>` + S(`M0 ${mid}H200`, 0.6, 0.35, `mask="url(#fx-${id})"`);
  }

  // ----- the subjects -----
  const ART = {
    whoosh: () => [
      F('M70 74C118 72 150 56 192 22C160 52 124 70 70 80Z', BACK), F('M86 64C126 62 156 46 190 16C164 44 132 62 86 70Z', MID),
      F('M96 54C132 52 160 38 186 12C166 36 138 52 96 58Z', FRONT), C(188, 14, 5, 0.9), CW(186.5, 12.5, 1.8, 0.8),
      S('M112 34H134M120 24H138M104 44H124', 1.6, 0.35)].join(''),
    impact: () => [
      ES(150, 80, 42, 6, 1.5, BACK), ES(150, 80, 26, 3.6, 1.5, MID),
      F(burst(150, 44, 12, 15, 38, 3, 0.5), BACK + 0.06), F(burst(150, 44, 9, 10, 24, 5, 0.35), MID + 0.06), F(burst(150, 44, 7, 6, 13), 0.9), CW(148, 42, 3, 0.7),
      R(108, 26, 4, 4, 1, MID, 'transform="rotate(30 110 28)"'), R(188, 58, 5, 5, 1, MID, 'transform="rotate(20 190 60)"'), R(186, 20, 3, 3, 1, FRONT), R(112, 62, 3, 3, 1, FRONT)].join(''),
    riser: () => { let s = ''; for (let i = 0; i < 10; i++) { const t = i / 9, x = 100 + t * 88, y = 80 - t ** 1.6 * 66; s += C(x, y, 1.6 + t * 4.2, n(0.18 + t * 0.7)); } return S('M96 84C140 80 170 52 192 10', 1.2, BACK) + s + F('M183 6L197 2L194 16Z', 0.9); },
    drop: () => { let s = ''; for (let i = 0; i < 8; i++) { const t = i / 7, x = 108 + t * 64, y = 8 + t ** 1.8 * 64; s += C(x, y, 5.5 - t * 3, n(0.85 - t * 0.55)); } return s + ES(176, 80, 24, 4, 1.5, MID) + ES(176, 80, 12, 2, 1.5, FRONT) + S('M164 74l-6-8M176 72v-9M188 74l6-8', 1.6, MID); },
    transition: () => [R(98, 14, 58, 40, 4, BACK), R(136, 30, 58, 40, 4, MID), F('M148 30L170 30L150 70L128 70Z', FRONT - 0.15),
      S('M178 50l8 0M182 44l6 6-6 6', 2.2, 0.85), RW(140, 34, 14, 3, 1.5, 0.35)].join(''),
    braam: () => [
      F('M92 44H138C158 44 174 26 196 6V86C174 68 158 50 138 50H92Z', MID), E(196, 46, 5, 40, FRONT),
      R(110, 32, 5, 12, 1.5, FRONT), R(119, 32, 5, 12, 1.5, FRONT), R(128, 32, 5, 12, 1.5, FRONT), R(84, 43, 10, 8, 2, FRONT),
      W('M140 45.5C158 45.5 172 30 190 14V20C174 34 160 47.5 140 47.5Z', 0.35)].join(''),
    pad: (id) => `<defs><linearGradient id="pd-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".7"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>` +
      `<path d="${band(22, 58, 9, 150, 0)}" fill="url(#pd-${id})" opacity=".5"/><path d="${band(34, 66, 7, 120, 70)}" fill="url(#pd-${id})" opacity=".65"/><path d="${band(46, 76, 6, 170, 130)}" fill="url(#pd-${id})" opacity=".8"/>` + dots(16, 41, 90, 200, 4, 40, 1.2, 0.8),
    sting: () => { let s = ''; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s += S(`M${n(150 + Math.cos(a) * 28)} ${n(42 + Math.sin(a) * 28)}L${n(150 + Math.cos(a) * (i % 2 ? 38 : 48))} ${n(42 + Math.sin(a) * (i % 2 ? 38 : 48))}`, 1.6, i % 2 ? BACK : MID); }
      return s + R(130, 22, 40, 40, 11, FRONT) + W('M144 33L160 42L144 51Z', 0.75) + star4(184, 16, 8, 0.85) + star4(118, 70, 5, 0.6) + star4(190, 64, 4, 0.5); },
    glitch: () => { const r = rnd(17); let s = R(106, 8, 90, 62, 6, BACK) + R(146, 70, 10, 8, 1, MID) + R(132, 77, 38, 3, 1.5, MID);
      for (let i = 0; i < 9; i++) { const y = 14 + i * 6, off = [0, 6, -8, 0, 12, -4, 0, 9, -6][i]; s += R(112 + off, y, 78 - Math.abs(off) * 0.6, 4.4, 0, n(0.3 + r() * 0.5)); }
      return s + RW(124, 26, 30, 2.4, 0, 0.6) + RW(150, 44, 22, 2.4, 0, 0.45) + R(170, 34, 20, 4, 0, 0.9); },
    ui: () => [R(102, 8, 92, 70, 9, BACK), C(112, 17, 2, MID), C(119, 17, 2, MID), C(126, 17, 2, MID),
      R(110, 28, 36, 14, 7, MID), R(152, 28, 34, 14, 7, FRONT), R(110, 50, 76, 8, 4, BACK + 0.06), R(110, 50, 44, 8, 4, MID),
      R(110, 64, 22, 8, 4, MID), C(127, 68, 3, 0.9), CS(170, 35, 9, 1.2, MID), CS(170, 35, 15, 1, BACK),
      F('M166 32V56L172 50L177 60L181 58L176 48H184Z', 0.95), W('M167.5 35.5V52L171 48.5', 0.5)].join(''),
    ambience: () => { const r = rnd(29); let s = F('M182 7A9 9 0 1 0 191 19A7 7 0 1 1 182 7Z', MID + 0.1);
      const back = [[94, 30], [108, 44], [124, 24], [140, 50], [158, 34], [176, 46], [190, 28]], front = [[100, 22], [116, 40], [132, 30], [150, 52], [168, 26], [184, 38]];
      back.forEach(([x, h]) => { s += R(x, 84 - h, 15, h, 1, BACK); });
      front.forEach(([x, h], i) => { const w = 14; s += R(x, 84 - h, w, h, 1, MID + 0.08); for (let yy = 84 - h + 4; yy < 80; yy += 6) for (let xx = x + 3; xx < x + w - 2; xx += 5) if (r() > 0.55) s += RW(xx, yy, 2.2, 2.6, 0.3, n(0.35 + r() * 0.45)); });
      return s; },
    nature: () => [F('M80 84L118 36L148 84Z', BACK), F('M120 84L160 28L200 84Z', BACK + 0.04), W('M160 28L152 39L157 37L160 41L163 37L168 39Z', 0.35),
      F('M70 84C110 70 150 76 210 66V90H70Z', MID),
      F('M134 72L146 52L158 72ZM137 60L146 42L155 60ZM140 49L146 34L152 49Z', FRONT), R(144, 72, 4, 8, 1, FRONT),
      E(182, 22, 16, 8, MID), E(172, 26, 10, 6, MID), E(192, 26, 10, 6, MID),
      S('M170 36l-3 8M180 36l-3 8M190 36l-3 8M175 48l-3 8M185 48l-3 8', 1.4, MID)].join(''),
    animals: () => [S('M100 70C130 66 160 70 200 64', 3, MID), F('M118 67c-2-8 6-12 10-8-4 0-6 4-10 8z', MID), F('M178 66c4-8 12-6 12-2-4-1-8 0-12 2z', MID),
      F('M136 52C136 38 150 31 163 37C171 41 174 51 168 58C160 66 142 64 136 52Z', FRONT), C(166, 35, 9, FRONT), F('M173 32L184 35L173 38Z', 0.9),
      F('M138 54L114 62L124 50Z', FRONT - 0.1), F('M142 46C150 40 160 44 162 52C154 56 146 54 142 46Z', 0.5), CW(168, 33, 1.6, 0.9),
      S('M150 62L148 70M158 62L158 70', 1.6, FRONT), S('M188 24q4 3 0 6M193 20q6 5 0 12', 1.5, MID), S('M112 18q4-4 8 0q4-4 8 0', 1.6, BACK + 0.1), S('M98 30q3-3 6 0q3-3 6 0', 1.3, BACK)].join(''),
    foley: () => { // shoe prints walking up the tile, left and right
      const print = (x, y, o, flip) => G(`translate(${n(x)} ${n(y)}) rotate(55) scale(${flip ? -0.82 : 0.82} 0.82)`,
        F('M0 -21C7 -21 9.5 -13 8.5 -5.5C7.6 1 4.6 4 3.4 8.5H-3.2C-4.2 4 -7 1 -7.2 -5.5C-7.8 -13 -6.6 -21 0 -21Z', o) +
        F('M-4 12.5H4C5.4 12.5 6.2 13.6 6.2 15.2V18C6.2 21.4 3.4 23.4 0 23.4C-3.4 23.4 -6.2 21.4 -6.2 18V15.2C-6.2 13.6 -5.4 12.5 -4 12.5Z', o) +
        RW(-5, -15, 10, 1.6, 0.8, 0.28) + RW(-5.5, -10, 11, 1.6, 0.8, 0.28) + RW(-5, -5, 10, 1.6, 0.8, 0.28));
      let s = ''; const dx = 0.838, dy = -0.546, px = 0.546, py = 0.838;
      for (let i = 0; i < 5; i++) { const t = i * 20, side = i % 2 ? 1 : -1; s += print(108 + dx * t + px * 7 * side, 84 + dy * t + py * 7 * side, n(0.2 + i * 0.16), side > 0); }
      return s; },
    human: () => [F('M118 110V92C107 88 103 77 105 66C106 55 111 45 119 39C127 31 141 27 153 31C165 35 171 45 171 55L177 64L171 67L173 74C173 79 169 81 164 80L161 92V110Z', MID + 0.06),
      W('M124 42C130 36 140 33 148 34', 0.2), S('M182 54a14 14 0 0 1 0 22', 2.6, FRONT), S('M190 46a26 26 0 0 1 0 38', 2.6, MID + 0.1), S('M198 38a38 38 0 0 1 0 54', 2.6, BACK + 0.1)].join(''),
    crowd: () => { // an audience: two rows of people, some clapping with their hands up
      const p = (x, y, k, o, arms) => G(`translate(${x} ${y}) scale(${k})`, C(0, -15, 7.5, o) + F('M-14 14C-14 -1 -8 -5 0 -5S14 -1 14 14Z', o) +
        (arms ? S('M-9 -3L-15 -24M9 -3L15 -24', 4.4, o) + C(-15.5, -26, 3.2, o) + C(15.5, -26, 3.2, o) : ''));
      let s = ''; [104, 128, 152, 176, 200].forEach((x, i) => { s += p(x, 56, 0.85, BACK + 0.08, i === 3); });
      [116, 142, 168, 194].forEach((x, i) => { s += p(x, 78, 1.1, MID + 0.18, i === 1); });
      return s + star4(120, 16, 4, 0.55) + star4(186, 12, 3, 0.45) + S('M134 30l-4-4M154 30l4-4M144 26v-5', 1.5, MID); },
    vehicles: () => [S('M60 82H200', 1.4, MID), S('M70 88H96M114 88H140M158 88H184', 2, BACK + 0.1), S('M78 50H100M70 58H96M84 66H104', 2, MID),
      F('M106 70C106 62 112 58 122 56L138 44C142 40 148 38 156 38H170C178 38 184 44 188 52L194 56C198 58 199 62 199 66V70Z', FRONT),
      W('M140 48C143 45 147 44 152 44H158V54H134Z', 0.4), W('M162 44H170C175 44 179 48 182 54H162Z', 0.4),
      C(126, 71, 9, 0.95), C(180, 71, 9, 0.95), CW(126, 71, 3.4, 0.5), CW(180, 71, 3.4, 0.5)].join(''),
    weapons: () => { const sword = (a, o) => G(`translate(150 46) rotate(${a})`, F('M-3 -44L0 -54L3 -44V12H-3Z', o) + W('M-1.2 -44L0 -49V10H-1.2Z', 0.4) + R(-15, 11, 30, 5, 2.5, o) + R(-2.5, 16, 5, 14, 1.5, o) + C(0, 33, 4, o));
      return CS(150, 46, 42, 1.2, BACK) + sword(-40, FRONT) + sword(40, FRONT - 0.15) + star4(150, 38, 6, 0.9); },
    explosion: () => [C(150, 16, 12, BACK), C(136, 20, 9, BACK), C(164, 22, 9, BACK),
      F(burst(150, 54, 13, 22, 44, 7, 0.45), MID - 0.04), F(burst(150, 54, 11, 14, 30, 8, 0.4), MID + 0.12), F(burst(150, 54, 8, 8, 17, 9, 0.3), 0.9), CW(150, 54, 5, 0.6),
      R(100, 30, 5, 4, 1, MID, 'transform="rotate(25 102 32)"'), R(196, 40, 4, 5, 1, MID), R(104, 76, 3, 3, 1, FRONT), R(190, 78, 4, 3, 1, FRONT), R(186, 14, 3, 3, 1, FRONT)].join(''),
    scifi: (id) => `<defs><clipPath id="pl-${id}"><circle cx="152" cy="46" r="24"/></clipPath></defs>` + dots(28, 53, 60, 200, 2, 82, 1.3, 0.9) +
      ES(152, 46, 50, 11, 3, MID, 'transform="rotate(-16 152 46)" stroke-dasharray="80 400" stroke-dashoffset="-210"') + C(152, 46, 24, MID + 0.1) +
      `<g clip-path="url(#pl-${id})">${R(120, 34, 70, 5, 0, FRONT - 0.2)}${R(120, 48, 70, 7, 0, FRONT - 0.1)}${R(120, 60, 70, 4, 0, FRONT - 0.25)}</g>` +
      W('M134 38a20 20 0 0 1 12-14', 0.35) + ES(152, 46, 50, 11, 3, FRONT, 'transform="rotate(-16 152 46)" stroke-dasharray="160 400" stroke-dashoffset="20"') +
      F('M100 22l12-4 4 4-12 4z', FRONT) + S('M100 22l-8 3', 1.2, MID),
    tech: () => { let blades = ''; for (let i = 0; i < 6; i++) blades += G(`rotate(${i * 60} 152 50)`, W('M152 50L152 34L165 42Z', i % 2 ? 0.3 : 0.45));
      return R(108, 26, 88, 52, 8, MID) + R(118, 18, 26, 10, 3, MID) + R(176, 20, 12, 6, 2, FRONT) + C(152, 50, 23, FRONT) + `<circle cx="152" cy="50" r="18" fill="#000" opacity=".35"/>` + blades + `<circle cx="152" cy="50" r="4.5" fill="#000" opacity=".5"/>` + CW(144, 42, 3, 0.55) + RW(112, 32, 10, 4, 1, 0.35); },
    cartoon: () => { const arcs = [[100, 118, 26], [118, 138, 18], [138, 154, 12], [154, 166, 7]]; let s = '';
      arcs.forEach(([a, b, h], i) => { s += S(`M${a} 80Q${(a + b) / 2} ${80 - h * 2} ${b} 80`, 1.5, BACK + 0.12, 'stroke-dasharray="2 4"'); });
      return s + E(170, 80, 12, 3, MID) + C(182, 30, 12, FRONT) + CW(178, 26, 3.4, 0.6) + S('M190 50l5 4M196 42l5 1', 2, MID) + star4(120, 22, 6, 0.7) + star4(196, 16, 4, 0.5) + star4(108, 46, 3, 0.45); },
    meme: () => [R(98, 10, 62, 38, 14, MID), F('M112 46L106 60L126 46Z', MID), C(116, 29, 3.4, 0.95), C(129, 29, 3.4, 0.95), C(142, 29, 3.4, 0.95),
      R(128, 52, 68, 44, 15, FRONT), F('M182 94L192 106L170 95Z', FRONT),
      S('M150 68q3-4 6 0M164 68q3-4 6 0', 2.4, 0.95, 'stroke="#fff"'), W('M149 76h24c0 8-5 12-12 12s-12-4-12-12z', 0.9), F('M152 79h18c0 5-4 7-9 7s-9-2-9-7z', 0.95)].join(''),

    'm-cinematic': () => { let s = F('M200 0L132 110H200Z', BACK - 0.06) + F('M200 0L166 110H200Z', BACK) + C(150, 40, 30, MID) + C(150, 40, 6, 0.9);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; s += C(150 + Math.cos(a) * 17, 40 + Math.sin(a) * 17, 6.5, FRONT); }
      s += F('M176 56C186 68 194 74 210 76V86C190 84 180 76 170 62Z', MID + 0.1); for (let i = 0; i < 4; i++) s += RW(180 + i * 7, 74 + i * 1.2, 3, 3, 0.5, 0.45);
      return s + CW(140, 30, 3, 0.4); },
    'm-dark': () => [F('M174 10A20 20 0 1 0 190 46A16 16 0 1 1 174 10Z', FRONT - 0.05), dots(12, 61, 70, 200, 2, 50, 1, 0.8),
      F('M60 84L98 42L124 70L150 34L186 76L210 54V90H60Z', BACK + 0.04), F('M70 86L110 60L140 80L170 56L210 82V92H70Z', MID),
      F('M118 84L126 66L134 84ZM121 74L126 60L131 74Z', FRONT), F('M186 84L194 62L202 84ZM189 72L194 56L199 72Z', FRONT),
      S(waveLine(70, 2.5, 60, 0, 60, 210), 5, BACK - 0.04)].join(''),
    'm-emotional': () => { let s = ''; for (let i = 0; i < 9; i++) s += G(`translate(${96 + i * 12} 50) skewX(-18)`, R(0, 0, 11, 34, 2, MID + 0.06)); for (const i of [0, 1, 3, 4, 5, 7]) s += G(`translate(${104 + i * 12} 50) skewX(-18)`, R(0, 0, 7, 20, 1.5, 0.9));
      return s + F('M168 30l-1.6-1.4c-6-5.4-10-9-10-13.4 0-3.6 2.8-6.4 6.4-6.4 2 0 4 1 5.2 2.4 1.2-1.4 3.2-2.4 5.2-2.4 3.6 0 6.4 2.8 6.4 6.4 0 4.4-4 8-10 13.4z', FRONT) + F('M184 38c4-2 8 0 8 4-4 0-6-2-8-4z', MID) + F('M140 20c3-3 7-2 8 1-3 1-6 0-8-1z', BACK + 0.1); },
    'm-upbeat': () => { let s = C(168, 32, 15, FRONT) + CW(163, 27, 4, 0.5); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s += S(`M${n(168 + Math.cos(a) * 21)} ${n(32 + Math.sin(a) * 21)}L${n(168 + Math.cos(a) * (i % 2 ? 27 : 32))} ${n(32 + Math.sin(a) * (i % 2 ? 27 : 32))}`, 2.4, MID + 0.1); }
      const r = rnd(23); for (let i = 0; i < 18; i++) { const x = 96 + r() * 100, y = 40 + r() * 42; s += i % 3 ? R(x, y, 4, 8, 1.5, n(0.3 + r() * 0.55), `transform="rotate(${Math.round(r() * 180)} ${n(x)} ${n(y)})"`) : C(x, y, 2.2, n(0.4 + r() * 0.5)); } return s; },
    'm-chill': () => { let s = C(148, 54, 40, FRONT - 0.1); for (let rr = 36; rr > 16; rr -= 4) s += CS(148, 54, rr, 0.8, 0.25);
      return s + C(148, 54, 13, 0.9) + CW(148, 54, 2.4, 0.9) + W('M124 34a32 32 0 0 1 18-10', 0.3) + C(194, 12, 5, MID) + S('M194 12L182 52L170 58', 3, FRONT) + R(166, 55, 8, 6, 1.5, 0.9, 'transform="rotate(-30 170 58)"'); },
    'm-ambient': (id) => `<defs><linearGradient id="sk-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset="1" stop-color="currentColor" stop-opacity=".45"/></linearGradient><clipPath id="hz-${id}"><rect x="0" y="0" width="200" height="58"/></clipPath></defs>` +
      `<rect x="0" y="10" width="200" height="48" fill="url(#sk-${id})"/>` + `<g clip-path="url(#hz-${id})">${C(152, 58, 22, FRONT)}</g>` + R(60, 58, 150, 30, 0, BACK) +
      [0, 1, 2, 3, 4].map((i) => R(152 - (16 - i * 3), 62 + i * 5, (16 - i * 3) * 2, 1.8, 1, n(0.75 - i * 0.12))).join('') + S(waveLine(64, 1.5, 40, 0, 60, 210), 1.2, MID) + S(waveLine(76, 1.5, 50, 20, 60, 210), 1.2, BACK + 0.1),
    'm-electronic': (id) => { let s = `<defs><mask id="sun-${id}"><rect x="0" y="0" width="200" height="110" fill="#fff"/>${[34, 40, 45, 49, 52].map((y, i) => `<rect x="0" y="${y}" width="200" height="${1.5 + i * 0.6}" fill="#000"/>`).join('')}</mask></defs>`;
      s += `<g mask="url(#sun-${id})">${C(152, 40, 24, FRONT)}</g>`; s += R(60, 56, 150, 30, 0, BACK);
      for (let i = -6; i <= 6; i++) s += S(`M${152 + i * 8} 56L${152 + i * 26} 90`, 1, MID); [58, 61, 66, 73, 82].forEach((y) => { s += S(`M60 ${y}H210`, 1, MID); }); return s; },
    'm-acoustic': () => G('rotate(-28 150 52)', F('M150 22C164 22 170 32 166 42C176 46 180 58 174 70C166 84 134 84 126 70C120 58 124 46 134 42C130 32 136 22 150 22Z', MID + 0.1) +
      C(150, 50, 8, 0.9) + R(146.5, -40, 7, 64, 1.5, FRONT) + R(144, -52, 12, 14, 3, FRONT) + R(140, 64, 20, 4, 1.5, FRONT) +
      [-2, 0, 2].map((dx) => `<path d="M${150 + dx} -38V66" stroke="#fff" stroke-width=".6" opacity=".6"/>`).join('')),
    'm-rock': () => { let s = R(100, 14, 66, 72, 6, MID) + R(104, 18, 58, 10, 3, FRONT) + C(110, 23, 2, 0.9) + C(117, 23, 2, 0.9) + C(124, 23, 2, 0.9);
      for (let y = 34; y < 82; y += 5) for (let x = 108; x < 160; x += 5) s += C(x, y, 1.1, BACK + 0.12);
      return s + C(133, 56, 17, BACK + 0.15) + C(133, 56, 7, FRONT) + F('M186 6L168 52H182L170 104L202 40H186L198 6Z', 0.9) + W('M186 8L172 46', 0.5); },
  };

  root.tileArt = (id) => {
    const draw = ART[id];
    if (!draw) return '';
    const defs = `<defs><radialGradient id="gl-${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="currentColor" stop-opacity=".38"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>` +
      `<linearGradient id="fxg-${id}" x1="0" y1="0" x2="1" y2="0"><stop offset=".22" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#fff" stop-opacity="1"/></linearGradient>` +
      `<mask id="fx-${id}"><rect x="0" y="0" width="200" height="110" fill="url(#fxg-${id})"/></mask></defs>`;
    return `<svg class="tile-art" viewBox="0 0 200 110" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${defs}` +
      `<circle cx="150" cy="46" r="62" fill="url(#gl-${id})"/>${draw(id)}${waveform(id)}</svg>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
