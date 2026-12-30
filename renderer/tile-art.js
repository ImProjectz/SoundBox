// Category tiles on the start page of Browse: each category drawn as its sound looks in a spectrogram,
// the view sound editors know from repair and analysis tools. Time runs left to right, pitch goes
// up, brighter means louder. Pitched sounds are drawn with real overtones (at 2×, 3×… the pitch),
// noise as grain, hits as bright vertical lines that ring out to the right. Drawn in code (no image
// files) in the category colour (currentColor), white for the loudest parts, on a 200 × 110 canvas.
// The left side fades out so the name stays readable.
(function (root) {
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const n = (v) => +(+v).toFixed(1);
  const LOW = 104; // y of the lowest pitch; pitch "height" h is measured up from here
  const HOT = 'var(--sp-hot, #fff)'; // the loudest parts: white on the dark tiles, a deep shade of the colour on light ones
  const AREA = 'x="-20" y="-20" width="260" height="160"'; // filters and masks cover the whole canvas, so straight lines don't vanish

  function draw(id) {
    const u = id.replace(/[^a-z]/g, '');
    const B = (k) => `url(#b${k}-${u})`, NZ = `url(#nz-${u})`, FINE = `url(#fn-${u})`, FADE = `url(#dk-${u})`;
    const stroke = (d, w, color, o, blur) => `<path d="${d}" fill="none" style="stroke:${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round" opacity="${n(o)}"${blur ? ` filter="${B(blur)}"` : ''}/>`;
    const curve = (f, x0, x1, step = 2) => { let d = ''; for (let x = x0; x <= x1 + 0.01; x += step) d += `${d ? 'L' : 'M'}${n(x)} ${n(f(x))}`; return d; };

    // ----- the brushes -----
    // a tone or sweep: coloured glow, coloured line and a white-hot core
    const line = (d, w = 3, o = 1) => stroke(d, w * 2.6, 'currentColor', 0.45 * o, 6) + stroke(d, w, 'currentColor', 0.9 * o, 1) + (o > 0.55 ? stroke(d, Math.max(0.7, w * 0.3), HOT, 0.8 * o, 0) : '');
    // a pitched sound: the pitch and its overtones. h(x) is the pitch height, amp(j) how loud overtone j is
    const partials = (h, x0, x1, k, w = 2.6, o = 1, amp = (j) => 1 - (j - 1) * (0.75 / k)) =>
      Array.from({ length: k }, (_, i) => line(curve((x) => LOW - (i + 1) * h(x), x0, x1), w * (1 - i * 0.06), o * amp(i + 1))).join('');
    // a struck note that rings out: tapered, fading to the right
    const tone = (x, y, len, w = 3, o = 1) => {
      const shape = (ww) => `M${x} ${n(y - ww / 2)}L${x + len} ${n(y - ww * 0.1)}L${x + len} ${n(y + ww * 0.1)}L${x} ${n(y + ww / 2)}Z`;
      return `<path d="${shape(w * 3)}" fill="${FADE}" opacity="${n(0.5 * o)}" filter="${B(4)}"/><path d="${shape(w)}" fill="${FADE}" opacity="${n(o)}" filter="${B(1)}"/>` +
        (o > 0.5 ? `<path d="M${x} ${n(y - w * 0.2)}L${n(x + len * 0.45)} ${y}L${x} ${n(y + w * 0.2)}Z" style="fill:${HOT}" opacity="${n(0.85 * o)}"/>` : '');
    };
    const note = (x, h, len, k = 4, o = 1) => Array.from({ length: k }, (_, i) => tone(x, LOW - (i + 1) * h, len * (1 - i * 0.14), 3.2 - i * 0.35, o * (1 - i * 0.16))).join('') +
      stroke(`M${x} ${n(LOW - k * h * 0.6)}V${LOW}`, 4, 'currentColor', 0.3 * o, 4);
    // noise (air, rain, rooms, crowds): grain inside a soft shape
    const noise = (d, o = 0.8, w = 0, fill = 'currentColor', soft = 2) => `<g mask="${NZ}">${w ? stroke(d, w, 'currentColor', o, 4) : `<path d="${d}" fill="${fill}" opacity="${o}" filter="${B(soft)}"/>`}</g>`;
    const band = (x0, x1, y0, y1, o = 0.8) => noise(`M${x0} ${y0}H${x1}V${y1}H${x0}Z`, o);
    // a hit: bright vertical line, then a grainy tail; low pitches ring longer than high ones
    const hit = (x, top = 6, bot = LOW, tailTop = 12, tailBot = 40, o = 1) =>
      noise(`M${x} ${top}C${x + tailTop * 0.6} ${top} ${x + tailTop} ${top + 4} ${x + tailTop} ${top + 10}C${x + tailTop} ${n((top + bot) / 2)} ${x + tailBot * 0.7} ${bot - 10} ${x + tailBot} ${bot}H${x}Z`, o, 0, `url(#tl-${u})`, 4) +
      `<path d="M${x} ${top}H${x + tailTop * 0.5}L${x + tailBot * 0.45} ${bot}H${x}Z" fill="${FADE}" opacity="${n(0.6 * o)}" filter="${B(2)}"/>` +
      stroke(`M${x} ${top}V${bot}`, 7, 'currentColor', 0.7 * o, 4) + stroke(`M${x} ${top}V${bot}`, 2, HOT, 0.95 * o, 1);
    // short bright marks (clicks, sparkle, crackle)
    const specks = (k, seed, x0, x1, y0, y1, r = 1.2, o = 0.9, white = 0.35) => { const g = rnd(seed); let s = ''; for (let i = 0; i < k; i++) s += `<circle cx="${n(x0 + g() * (x1 - x0))}" cy="${n(y0 + g() * (y1 - y0))}" r="${n(r * (0.5 + g()))}" fill="${g() < white ? HOT : 'currentColor'}" opacity="${n(o * (0.45 + g() * 0.55))}"/>`; return s; };
    const bell = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));

    const ART = {
      // ---------- sound effects ----------
      whoosh: () => noise(curve((x) => 96 - 80 * bell(x, 150, 32), 56, 206), 0.95, 20) + line(curve((x) => 96 - 80 * bell(x, 150, 32), 104, 200), 1.4, 0.7),
      impact: () => hit(126, 6, LOW, 16, 80) + `<ellipse cx="146" cy="98" rx="30" ry="9" fill="currentColor" opacity=".55" filter="${B(6)}"/>` + specks(12, 3, 130, 166, 10, 70, 1, 0.7),
      riser: () => noise(curve((x) => LOW - 2 - ((x - 60) / 146) ** 2.2 * 92, 60, 206), 0.95, 18) + partials((x) => 8 + ((x - 84) / 120) ** 2 * 18, 84, 204, 3, 2.2, 0.9),
      drop: () => partials((x) => 6 + 36 * (1 - (x - 100) / 104) ** 1.7, 100, 204, 3, 3, 1) + band(150, 210, 90, LOW, 0.85),
      transition: () => noise(curve((x) => 94 - ((x - 70) / 130) * 80, 70, 200), 0.9, 13) + noise(curve((x) => 16 + ((x - 70) / 130) * 80, 70, 200), 0.65, 13) + `<circle cx="142" cy="53" r="7" style="fill:${HOT}" opacity=".55" filter="${B(4)}"/>`,
      braam: () => partials((x) => 9 + Math.sin(x / 5) * 0.25, 116, 212, 9, 2.6, 1, (j) => 1 - j * 0.07) + hit(116, 16, LOW, 4, 10, 0.7),
      pad: () => `<g filter="${B(2)}">${partials((x) => 17 + Math.sin(x / 26) * 1.6, 40, 212, 5, 3.2, 0.85)}</g>` + band(40, 210, 18, 100, 0.16),
      sting: () => hit(126, 6, LOW, 8, 22) + [1, 2, 3, 4, 5, 6].map((j) => tone(127, LOW - j * 14, 86 - j * 8, 3, 1 - j * 0.1)).join('') + specks(16, 5, 124, 200, 6, 40, 1.1, 0.85, 0.55),
      glitch: () => { const g = rnd(17); let s = ''; for (let i = 0; i < 18; i++) { const x = 98 + Math.floor(g() * 9) * 12, y = 6 + Math.floor(g() * 11) * 9; s += `<rect x="${x}" y="${y}" width="${n(5 + g() * 15)}" height="${n(3 + g() * 6)}" fill="${g() < 0.28 ? HOT : 'currentColor'}" opacity="${n(0.5 + g() * 0.5)}"/>`; } return `<g filter="${B(1)}">${s}</g>` + band(96, 208, 42, 49, 0.6) + stroke('M150 6V104', 1.4, HOT, 0.6, 1); },
      ui: () => [[116, 30], [136, 40], [156, 26], [176, 44], [196, 34]].map(([x, h]) => stroke(`M${x} 18V${LOW}`, 3, 'currentColor', 0.35, 4) + stroke(`M${x} 18V${LOW}`, 0.8, HOT, 0.45, 1) + line(`M${x + 2} ${LOW - h}h7`, 4.2, 1) + line(`M${x + 2} ${LOW - 2 * h}h5`, 3, 0.75)).join(''),
      ambience: () => band(40, 210, 48, LOW, 0.75) + band(40, 210, 26, 62, 0.3) + line(curve(() => 92, 40, 210), 1.8, 0.7) + line(curve(() => 80, 40, 210), 1.2, 0.4),
      nature: () => band(40, 210, 66, LOW, 0.6) + `<g mask="${FINE}"><rect x="40" y="6" width="170" height="92" fill="currentColor" opacity=".95"/></g>` + specks(44, 9, 70, 205, 8, 96, 0.9, 0.9, 0.45),
      animals: () => [[108, 30], [124, 24], [148, 34], [170, 22], [188, 30]].map(([x, y]) => line(`M${x} ${y + 14}Q${x + 4} ${y - 6} ${x + 10} ${y + 6}`, 2.4, 1) + line(`M${x} ${y + 44}Q${x + 4} ${y + 34} ${x + 10} ${y + 40}`, 1.8, 0.55)).join('') + band(40, 210, 88, LOW, 0.3),
      foley: () => [114, 136, 158, 180, 202].map((x, i) => hit(x, 30 + (i % 2) * 10, LOW, 3, 12, 0.8 + (i % 2) * 0.2)).join(''),
      human: () => [[96, 126, 6.5, 2.5, 6], [134, 160, 7.5, 3.5, 8], [168, 204, 7, 2, 5]].map(([a, b, p, f1, f2]) => partials((x) => p + Math.sin(((x - a) / (b - a)) * Math.PI) * 0.8, a, b, 12, 1.8, 1, (j) => 0.15 + 0.85 * Math.max(bell(j, f1, 1.3), 0.75 * bell(j, f2, 1.6)))).join(''),
      crowd: () => band(40, 210, 14, LOW, 0.85) + `<g mask="${FINE}"><rect x="100" y="6" width="110" height="98" fill="currentColor"/></g>` + specks(50, 13, 90, 205, 8, 100, 1, 0.9, 0.5),
      vehicles: () => partials((x) => 9 + 4 / (1 + Math.exp((x - 150) / 9)), 60, 212, 6, 2.6, 1) + band(40, 210, 90, LOW, 0.6),
      weapons: () => hit(128, 6, LOW, 10, 46) + hit(172, 6, LOW, 9, 36, 0.85) + band(128, 210, 76, LOW, 0.35),
      explosion: () => hit(118, 6, LOW, 30, 100) + `<ellipse cx="168" cy="96" rx="56" ry="12" fill="currentColor" opacity=".6" filter="${B(6)}"/>` + specks(22, 21, 122, 190, 10, 70, 1.2, 0.75),
      scifi: () => [100, 138, 172].map((x, i) => partials((xx) => 46 - ((xx - x) / 24) ** 1.3 * 40, x, x + 24, 2, 2.4, 1 - i * 0.1)).join('') + line(curve((x) => 94 + Math.sin(x / 2.6) * 4, 90, 210, 1), 1.8, 0.75),
      tech: () => [[102, 64, 30], [126, 70, 40], [150, 64, 46], [174, 58, 34]].map(([x, y1, y2]) => line(`M${x} ${y1}h14`, 3.6, 1) + line(`M${x} ${y2}h14`, 3, 0.85)).join('') + hit(198, 74, LOW, 3, 8, 0.7),
      meme: () => [[96, 118, 30], [122, 144, 28], [148, 170, 26]].map(([a, b, h]) => partials(() => h, a, b, 3, 2.8, 1)).join('') + partials((x) => 24 - (x - 174) * 0.06 + Math.sin((x - 174) / 2.2) * 1.4, 174, 210, 3, 2.8, 1),

      // ---------- music ----------
      'm-cinematic': () => `<g mask="url(#sw-${u})">${partials(() => 10, 56, 184, 7, 2.6, 1)}${band(56, 184, 10, LOW, 0.45)}</g>` + hit(184, 6, LOW, 12, 30),
      'm-dark': () => partials((x) => 8 + Math.sin(x / 18) * 0.4, 40, 212, 4, 3.4, 1) + line(curve((x) => 30 + Math.sin(x / 1.6) * 1.2, 96, 210, 1), 1.4, 0.8) + [126, 134, 174, 182].map((x, i) => `<ellipse cx="${x}" cy="94" rx="4" ry="10" fill="${i % 2 ? 'currentColor' : HOT}" opacity="${i % 2 ? 0.6 : 0.75}" filter="${B(2)}"/>`).join(''),
      'm-emotional': () => [[98, 26, 80], [124, 21, 66], [150, 29, 56], [176, 23, 40]].map(([x, h, len]) => note(x, h, len, 3)).join('') + note(98, 9, 110, 2, 0.6),
      'm-upbeat': () => [100, 124, 148, 172, 196].map((x) => hit(x, 84, LOW, 4, 10, 0.95) + stroke(`M${x + 12} 12v12`, 6, 'currentColor', 0.5, 4) + stroke(`M${x + 12} 12v12`, 1.6, HOT, 0.85, 1)).join('') + line('M100 60H122L126 50H146L150 56H170L174 46H206', 2.6, 1),
      'm-chill': () => `<g filter="${B(2)}">${partials((x) => 11 + Math.sin(x / 9) * 0.35, 40, 212, 4, 3.4, 0.9)}</g>` + [108, 148, 188].map((x) => `<ellipse cx="${x + 3}" cy="98" rx="5" ry="8" style="fill:${HOT}" opacity=".7" filter="${B(2)}"/>`).join('') + [128, 168].map((x) => noise(`M${x} 46H${x + 14}L${x + 20} ${LOW}H${x}Z`, 0.75, 0, FADE)).join('') + specks(34, 41, 60, 205, 6, 100, 0.8, 0.75, 0.6),
      'm-ambient': () => `<g filter="${B(4)}">${partials((x) => 16 + Math.sin(x / 30) * 2, 40, 212, 5, 4, 0.9)}</g>` + band(40, 210, 26, 96, 0.18),
      'm-electronic': () => [96, 124, 152, 180].map((x) => hit(x, 82, LOW, 6, 14) + `<path d="M${x + 2} 68L${x + 26} 50" stroke="currentColor" stroke-width="10" opacity=".5" filter="${B(4)}"/>`).join('') + partials((x) => 14 + ((x - 96) % 28) * 0.35, 96, 206, 3, 2.2, 0.9),
      'm-acoustic': () => [[104, 11], [132, 12], [160, 10], [188, 11]].map(([x, h]) => note(x, h, 34, 6, 1) + stroke(`M${x - 2} ${LOW}L${x + 3} ${LOW - 6 * h - 4}`, 1.2, HOT, 0.4, 1)).join(''),
      'm-rock': () => band(40, 210, 18, LOW, 0.7) + partials((x) => 12 + Math.sin(x / 4) * 0.3, 40, 212, 7, 2.4, 0.85) + [120, 148, 176, 204].map((x) => hit(x, 6, LOW, 4, 10, 0.8)).join(''),
    };

    const blur = (k, s) => `<filter id="b${k}-${u}" filterUnits="userSpaceOnUse" ${AREA}><feGaussianBlur stdDeviation="${s}"/></filter>`;
    const mask = (name, fill) => `<mask id="${name}-${u}" maskUnits="userSpaceOnUse" ${AREA}><rect ${AREA} fill="${fill}"/></mask>`;
    const defs = `<defs>${blur(1, 0.6)}${blur(2, 1.4)}${blur(4, 3)}${blur(6, 5)}
      <filter id="tx-${u}" filterUnits="userSpaceOnUse" ${AREA}><feTurbulence type="fractalNoise" baseFrequency=".42 .95" numOctaves="2" seed="${id.length * 7}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -.2"/></filter>
      <filter id="tf-${u}" filterUnits="userSpaceOnUse" ${AREA}><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="${id.length * 3}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 3.2 -1.85"/></filter>
      <mask id="nz-${u}" maskUnits="userSpaceOnUse" ${AREA}><rect ${AREA} fill="#fff" filter="url(#tx-${u})"/></mask>
      <mask id="fn-${u}" maskUnits="userSpaceOnUse" ${AREA}><rect ${AREA} fill="#fff" filter="url(#tf-${u})"/></mask>
      <linearGradient id="dk-${u}"><stop offset="0" stop-color="currentColor"/><stop offset=".3" stop-color="currentColor" stop-opacity=".55"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
      <linearGradient id="tl-${u}"><stop offset="0" stop-color="currentColor"/><stop offset=".12" stop-color="currentColor" stop-opacity=".75"/><stop offset=".55" stop-color="currentColor" stop-opacity=".18"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
      <linearGradient id="fd-${u}" gradientUnits="userSpaceOnUse" x1="40" x2="112"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <linearGradient id="sg-${u}" gradientUnits="userSpaceOnUse" x1="60" x2="182"><stop offset="0" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff"/></linearGradient>
      ${mask('fx', `url(#fd-${u})`)}${mask('sw', `url(#sg-${u})`)}</defs>`;
    let grid = ''; for (let y = 20; y < 110; y += 21) grid += `<path d="M0 ${y}H220" stroke="currentColor" stroke-opacity=".1" stroke-width=".5"/>`;
    return defs + grid + `<g mask="url(#fx-${u})">${(ART[id] || (() => ''))()}</g>`;
  }

  root.tileArt = (id) => `<svg class="tile-art" viewBox="0 0 200 110" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${draw(id)}</svg>`;
})(typeof window !== 'undefined' ? window : globalThis);
