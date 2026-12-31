/* Soundbox — the visuals browser: overlays, effects and footage, online and in your own folders.
   It has the same pages as the audio browser: Browse, Favorites, Downloaded, My folders.
   Uses the helpers of app.js ($, esc, toast, S, KEYS…); app.js calls it through window.Visuals. */
'use strict';
(function () {
  const V = {
    ready: null, cats: [], dir: '', folders: [], files: [], byId: new Map(), scanned: false, scanning: false,
    favs: new Map(), expanded: new Set(),
    view: { type: 'home' },       // Browse: home, results (a search or category), pack. Then fav, saved, make, and My folders: mine (with cat or tag), folder
    left: null,                   // the search you left on Browse, for when you come back
    cat: null, query: '', filters: {}, commercial: false,
    on: { items: [], plan: [], src: {}, seq: 0, loading: false, failures: [], needsKey: false, dry: 0, key: null, savedHere: new Set() },
    pack: null, allLocal: false,
    sel: null, shown: [], saving: new Map(),
  };
  // Overlays Soundbox makes itself (overlays.js), shown as clips you can still change.
  const OV = window.SBOverlays, MAKE = OV.LIST.map((T) => ({ id: `make:${T.id}`, kind: 'make', media: 'video', type: T.id, title: T.name, hint: T.hint, cats: T.cats, bg: T.bg, ext: 'mp4' }));
  const PLAYS = new Set(['mp4', 'm4v', 'mov', 'webm', 'ogv']); // formats the window may be able to play (a MOV depends on its codec)
  const cat = (id) => V.cats.find((c) => c.id === id);
  const debounceSearch = debounce(() => search(), 700);

  // Line icons for the sidebar, in the style of the sound categories.
  const ICON = {
    leaks: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    grain: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21"/>',
    glitch: '<path d="M3 6h9M15 6h6M5 11h14M3 16h5M11 16h10M7 21h10"/>',
    smoke: '<path d="M3 9h10.5a3 3 0 1 0-3-3"/><path d="M3 13h15a3 3 0 1 1-3 3"/><path d="M3 17h6"/>',
    fire: '<path d="M12 21.5c3.9 0 6.8-2.6 6.8-6.6 0-3.4-2.1-5.6-3.5-7 .1 1.8-.7 3.3-1.9 4.1.3-3.7-1.5-6.8-4.3-8.8.4 3.3-1.3 5.4-2.8 7.4-1.1 1.4-2.1 2.8-2.1 4.3 0 4 2.9 6.6 6.8 6.6z"/>',
    particles: '<path d="M11 3l1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7z"/><path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    weather: '<path d="M7 15a4 4 0 0 1-.5-7.97A5.8 5.8 0 0 1 17.6 7.6 3.8 3.8 0 0 1 17 15z"/><path d="M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3"/>',
    confetti: '<path d="M4 20l4.5-12L16 15.5z"/><path d="M13 7c1-1.5 1-3 .3-4M17 11c1.500-1 3-1 4-.3M16 8l3-3M20 15h.01M10 4h.01M20.500 6.500h.01" />',
    transition: '<path d="M4 8h15M15 4l4 4-4 4"/><path d="M20 16H5M9 12l-4 4 4 4"/>',
    green: '<path d="M3 8V5a1 1 0 0 1 1-1h3M17 4h3a1 1 0 0 1 1 1v3M21 16v3a1 1 0 0 1-1 1h-3M7 20H4a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="9.500" r="2.500"/><path d="M7.500 17c.4-2.600 2.200-4 4.500-4s4.100 1.400 4.500 4"/>',
    count: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.500 2M9.500 2.500h5"/>',
    loops: '<path d="M17 3l3.500 3.500L17 10"/><path d="M3.500 12V9.500a3 3 0 0 1 3-3h14M7 21l-3.500-3.500L7 14"/><path d="M20.500 12v2.500a3 3 0 0 1-3 3h-14"/>',
    stickers: '<path d="M20.500 13a8.500 8.500 0 1 0-7.500 7.500z"/><path d="M13 20.500V16a3 3 0 0 1 3-3h4.500M8.800 9.800h.01M14 9.800h.01M8 13.200c.8 1.300 2 2 3.400 2"/>',
    gifs: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M10 10.200a2 2 0 1 0 .2 3V12H9M13 9.700v4.600M18 9.700h-2.300v4.600M15.700 12h1.900"/>',
    space: '<circle cx="12" cy="12" r="5"/><path d="M6.200 15.300C3.700 17.200 2.600 19 3.300 19.800c1.300 1.300 6.600-1.600 11.400-6.400s7.700-10.100 6.400-11.400c-.8-.8-2.600.3-4.500 2.800"/>',
  };
  const icon = (id) => `<svg class="ni" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[id] || '<circle cx="12" cy="12" r="8"/>'}</svg>`;

  // ---------- category pictures: a small video frame per effect, drawn in code ----------
  function art(id) {
    let s = 7; for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
    const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646, n = (v) => +v.toFixed(1), R = (a, b) => a + r() * (b - a);
    const many = (k, f) => Array.from({ length: k }, (_, i) => f(i)).join('');
    const blur = (v) => `filter="url(#vb${v}-${id})"`;
    const glow = (x, y, rx, ry, c, o, b = 14) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${c}" opacity="${n(o)}" ${blur(b)}/>`;
    const dot = (x, y, q, c, o) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(q)}" fill="${c}" opacity="${n(o)}"/>`;
    const A = {
      leaks: () => glow(228, 40, 60, 90, '#ff6a1f', 0.95) + glow(200, 110, 46, 46, '#ff2f4e', 0.6) + glow(244, 60, 24, 60, '#ffe2a0', 0.95) + glow(20, 128, 60, 22, '#ff8a2a', 0.45)
        + many(5, (i) => `<circle cx="${n(150 - i * 26)}" cy="${n(70 + i * 9)}" r="${n(R(5, 13))}" fill="#ffb066" opacity="${n(0.3 - i * 0.04)}"/>`),
      grain: () => glow(120, 66, 110, 60, '#c9b48c', 0.4, 24) + many(130, () => dot(R(0, 240), R(0, 135), R(0.3, 1.1), r() < 0.75 ? '#fff2d5' : '#000', R(0.2, 0.75)))
        + many(4, () => { const x = R(20, 220); return `<path d="M${n(x)} 0V135" stroke="#fff6e0" stroke-width="${n(R(0.4, 1.1))}" opacity="${n(R(0.25, 0.7))}"/>`; }) + `<path d="M150 30q12 -9 9 6t13 6" fill="none" stroke="#fff6e0" stroke-width="1.3" opacity=".8"/>`,
      glitch: () => many(13, () => { const y = R(6, 128), h = R(2, 9), x = R(0, 150), w = R(30, 120); return `<rect x="${n(x - 5)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#ff2b6d" opacity=".75"/><rect x="${n(x + 5)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#19e3ff" opacity=".7"/><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#f4f0ff" opacity=".85"/>`; })
        + many(34, (i) => `<path d="M0 ${i * 4}H240" stroke="#000" stroke-width="1.4" opacity=".45"/>`),
      smoke: () => many(9, (i) => glow(R(30, 215), 128 - i * 9, R(26, 60), R(14, 30), i % 2 ? '#dfe8f0' : '#8b9cab', R(0.22, 0.5), 14)),
      fire: () => glow(120, 138, 110, 36, '#ff3d0a', 0.9) + many(7, (i) => { const x = 36 + i * 28, h = R(44, 96), w = R(13, 22); return `<path d="M${n(x - w)} 140C${n(x - w)} ${n(135 - h * 0.45)} ${n(x + R(-7, 7))} ${n(135 - h * 0.6)} ${n(x + R(-5, 5))} ${n(135 - h)}C${n(x + w * 0.5)} ${n(135 - h * 0.55)} ${n(x + w)} ${n(135 - h * 0.4)} ${n(x + w)} 140Z" fill="${i % 2 ? '#ffb52e' : '#ff6a13'}" opacity=".85" ${blur(3)}/>`; })
        + glow(120, 134, 70, 15, '#fff0b8', 0.85, 6) + many(22, () => dot(R(20, 220), R(6, 95), R(0.6, 1.8), '#ffd27a', R(0.5, 1))),
      particles: () => glow(120, 70, 90, 40, '#7a5a10', 0.55, 24) + many(58, () => { const q = R(0.7, 3.6); return dot(R(0, 240), R(0, 135), q, r() < 0.3 ? '#fff' : '#ffd563', q > 2.4 ? 0.5 : 0.95); })
        + many(5, () => { const x = R(25, 215), y = R(18, 115), k = R(6, 11); return `<path d="M${n(x)} ${n(y - k)}L${n(x + k * 0.14)} ${n(y - k * 0.14)}L${n(x + k)} ${n(y)}L${n(x + k * 0.14)} ${n(y + k * 0.14)}L${n(x)} ${n(y + k)}L${n(x - k * 0.14)} ${n(y + k * 0.14)}L${n(x - k)} ${n(y)}L${n(x - k * 0.14)} ${n(y - k * 0.14)}Z" fill="#fff6d0"/>`; }),
      weather: () => glow(120, 0, 150, 34, '#41628c', 0.75, 24) + many(60, () => { const x = R(-10, 245), y = R(0, 130), k = R(8, 22); return `<path d="M${n(x)} ${n(y)}l${n(-k * 0.24)} ${n(k)}" stroke="#bfe0ff" stroke-width="${n(R(0.5, 1.4))}" stroke-linecap="round" opacity="${n(R(0.3, 0.9))}"/>`; })
        + `<path d="M172 0l-13 38h13l-17 42 36 -52h-15l12 -28z" fill="#fff" opacity=".95"/>` + glow(172, 40, 26, 36, '#9fd0ff', 0.55),
      confetti: () => many(54, () => { const c = ['#ff4d6d', '#ffd23f', '#3fd0c9', '#7a6cff', '#ff8a3c', '#fff'][Math.floor(r() * 6)], x = R(4, 234), y = R(3, 130); return r() < 0.25 ? dot(x, y, R(1.5, 3), c, 0.95) : `<rect x="${n(x)}" y="${n(y)}" width="${n(R(3, 7))}" height="${n(R(5, 11))}" rx="1" fill="${c}" opacity=".95" transform="rotate(${Math.round(R(0, 180))} ${n(x)} ${n(y)})"/>`; }),
      transition: () => `<path d="M0 0H92L48 135H0Z" fill="#9a63c9"/><path d="M106 0H138L94 135H62Z" fill="#c99bf0"/><path d="M152 0H168L124 135H108Z" fill="#f1e4ff"/><path d="M196 67h26M212 56l11 11 -11 11" fill="none" stroke="#c99bf0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
      green: () => `<rect width="240" height="135" fill="#1fb141"/>` + glow(120, 40, 100, 50, '#4be26c', 0.7, 24) + `<path d="M120 34a20 20 0 0 1 20 20c0 10-5 18-10 22v7c20 5 35 14 38 52H72c3-38 18-47 38-52v-7c-5-4-10-12-10-22a20 20 0 0 1 20-20z" fill="#101413"/>` + many(4, (i) => { const x = i % 2 ? 214 : 26, y = i < 2 ? 22 : 113; return `<path d="M${x - 5} ${y}h10M${x} ${y - 5}v10" stroke="#fff" stroke-width="2" opacity=".9"/>`; }),
      count: () => `<rect width="240" height="135" fill="#1b2022"/><path d="M120 67.5L120 -60A130 130 0 0 1 240 110Z" fill="#33b5c9" opacity=".35"/><circle cx="120" cy="67.5" r="50" fill="none" stroke="#dff7fb" stroke-width="2"/><circle cx="120" cy="67.5" r="42" fill="none" stroke="#dff7fb" stroke-width="1.4"/><path d="M0 67.5H240M120 0V135" stroke="#dff7fb" stroke-width="1" opacity=".6"/><text x="120" y="93" text-anchor="middle" font-size="72" font-weight="750" fill="#fff" font-family="Archivo, sans-serif">3</text>`,
      loops: () => glow(50, 30, 90, 60, '#5b6cff', 0.95, 24) + glow(200, 40, 70, 60, '#d04bff', 0.85, 24) + glow(130, 125, 110, 50, '#17c8d8', 0.8, 24) + many(6, (i) => `<path d="M-10 ${52 + i * 12}C60 ${n(18 + i * 13)} 150 ${n(112 - i * 4)} 250 ${40 + i * 13}" fill="none" stroke="#fff" stroke-width="1.2" opacity="${n(0.55 - i * 0.07)}"/>`),
      make: () => glow(30, 30, 80, 60, '#ff7a26', 0.85, 24) + glow(225, 120, 70, 50, '#6a4bff', 0.75, 24) + many(90, () => dot(R(0, 240), R(0, 135), R(0.3, 1), '#fff', R(0.15, 0.5)))
        + `<path d="M96 104L150 50" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="M140 60l10-10" stroke="#ff9a4d" stroke-width="9" stroke-linecap="round"/>` + [[168, 34, 11], [186, 58, 6], [150, 22, 5], [128, 36, 4]].map(([x, y, k]) => `<path d="M${x} ${y - k}L${n(x + k * 0.22)} ${n(y - k * 0.22)}L${x + k} ${y}L${n(x + k * 0.22)} ${n(y + k * 0.22)}L${x} ${y + k}L${n(x - k * 0.22)} ${n(y + k * 0.22)}L${x - k} ${y}L${n(x - k * 0.22)} ${n(y - k * 0.22)}Z" fill="#fff3d8"/>`).join(''),
      stickers: () => { // a smiley, a heart and an arrow, cut out with a white edge
        const cut = (d, c, t) => `<g transform="${t}"><path d="${d}" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round"/><path d="${d}" fill="${c}"/></g>`;
        return `<rect width="240" height="135" fill="#e8a33a"/>` + glow(40, 20, 90, 60, '#ffcf6b', 0.9, 24) + glow(220, 130, 80, 50, '#d9632f', 0.8, 24)
          + cut('M-31 0A31 31 0 1 0 31 0A31 31 0 1 0 -31 0Z', '#ffd23f', 'translate(74 46) rotate(-8)') + `<g transform="translate(74 46) rotate(-8)" fill="none" stroke="#5b3608" stroke-width="5" stroke-linecap="round"><path d="M-14 6C-9 17 9 17 14 6"/><path d="M-11 -8v2M11 -8v2" stroke-width="6.500"/></g>`
          + cut('M0 19C-26 2 -21 -17 -9 -17C-4 -17 -1 -14 0 -11C1 -14 4 -17 9 -17C21 -17 26 2 0 19Z', '#ff4d6d', 'translate(140 34) rotate(12)') + cut('M-22 -5H4V-14L22 0L4 14V5H-22Z', '#2f7bff', 'translate(192 62) rotate(-14)');
      },
      gifs: () => { // one little scene, frame after frame
        const f = (x, y, k, c) => `<g transform="translate(${x} ${y})"><rect width="86" height="62" rx="6" fill="#0d1712" stroke="${c}" stroke-width="2.500"/><path d="M6 54L28 34L42 46L58 28L80 54Z" fill="${c}" opacity=".55"/><circle cx="${20 + k * 15}" cy="${26 - Math.round(Math.sin(k / 3 * Math.PI) * 10)}" r="7" fill="#ffd23f"/></g>`;
        return `<rect width="240" height="135" fill="#12241a"/>` + glow(60, 20, 100, 60, '#2f8f4a', 0.75, 24) + glow(210, 120, 80, 50, '#1b6d6f', 0.8, 24) + f(38, 8, 0, '#4a7a58') + f(62, 13, 1, '#6aa87b') + f(86, 18, 2, '#97d6a8')
          + `<g transform="translate(112 20)"><rect width="100" height="70" rx="8" fill="#0d1712" stroke="#fff" stroke-width="3"/><text x="50" y="47" text-anchor="middle" font-size="33" font-weight="800" fill="#fff" font-family="Archivo, sans-serif" letter-spacing="1">GIF</text></g>`;
      },
      space: () => glow(170, 40, 70, 30, '#5a3fd0', 0.75, 24) + glow(70, 90, 70, 30, '#1c4fa8', 0.65, 24) + many(80, () => dot(R(0, 240), R(0, 135), R(0.3, 1.3), '#fff', R(0.4, 1))) + `<circle cx="176" cy="150" r="64" fill="#0c1730"/><path d="M116 128A64 64 0 0 1 238 134" fill="none" stroke="#a9ccff" stroke-width="2.4" ${blur(3)}/><path d="M116 128A64 64 0 0 1 238 134" fill="none" stroke="#e6f1ff" stroke-width="1"/>`,
    };
    return `<svg class="vart" viewBox="0 0 240 135" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${[3, 6, 14, 24].map((b) => `<filter id="vb${b}-${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join('')}</defs><rect width="240" height="135" fill="#0b0c0e"/>${(A[id] || A.loops)()}</svg>`;
  }

  // ---------- filters (the row above the results; the menu itself is app.js's) ----------
  const F = {
    bg: { label: 'Background', opts: [['black', 'On black'], ['green', 'Green screen'], ['grey', 'On grey'], ['alpha', 'Transparent']], note: 'Judged from the picture and the clip\'s name. Few free online clips are transparent; most overlays are on black.' },
    length: { label: 'Length', opts: [['xs', 'Under 10 s'], ['short', '10 – 30 s'], ['mid', '30 s – 2 min'], ['long', 'Over 2 min']] },
    quality: { label: 'Quality', any: 'Any quality', opts: [['hd', 'Full HD and up'], ['4k', '4K']] },
    shape: { label: 'Shape', opts: [['wide', 'Landscape'], ['tall', 'Vertical']] },
    source: { label: 'Source', any: 'Everywhere', opts: [['pixabay', 'Pixabay'], ['internetarchive', 'Internet Archive'], ['nasa', 'NASA'], ['emoji', 'Animated emoji'], ['commons', 'Wikimedia Commons'], ['mine', 'My folders']] },
    sort: { label: 'Sort', any: 'Best match', opts: [['popular', 'Most popular'], ['newest', 'Newest']] },
    order: { label: 'Sort', any: 'Name', opts: [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['shortest', 'Shortest first'], ['longest', 'Longest first'], ['big', 'Largest files first']] }, // your own files
  };
  const LEN = { xs: [0, 10], short: [10, 30], mid: [30, 120], long: [120, Infinity] };
  const searching = () => V.view.type === 'results';
  function renderBar() {
    const chip = (k) => {
      const D = F[k], v = V.filters[k], name = v && (D.opts.find((o) => o[0] === v) || [])[1];
      return `<button type="button" class="fchip${v ? ' on' : ''}" data-f="${k}" aria-haspopup="true" aria-expanded="${openFilter === k && openRow === 'vis'}"${D.note ? ` title="${esc(D.note)}"` : ''}><span>${v ? `${D.label}: <b>${esc(name)}</b>` : k === 'sort' || k === 'order' ? `Sort: ${D.any}` : D.label}</span>${v ? `<span class="fx" data-clear="${k}" role="button" aria-label="Clear ${D.label}">×</span>` : CARET}</button>`;
    };
    const online = searching() || V.view.type === 'home';
    const any = Object.keys(V.filters).length || V.commercial;
    // nothing made yet: length, quality and shape would have nothing to choose from
    $('#visBar').innerHTML = (V.view.type === 'make' && !V.files.some((f) => f.made) ? ['bg'] : ['bg', 'length', 'quality', 'shape']).map(chip).join('') + (online ? `<i class="fsep"></i>${chip('source')}${chip('sort')}<i class="fsep"></i>`
      + `<button type="button" class="fchip toggle${V.commercial ? ' on' : ''}" data-toggle="commercial" aria-pressed="${V.commercial}" title="Hide licences that forbid commercial use (NC)">${V.commercial ? '✓ ' : ''}Commercial-safe</button>` : '')
      + (ownPage() || V.view.type === 'saved' ? `<i class="fsep"></i>${chip('order')}` : '')
      + (any ? '<button type="button" class="linkish fclear" data-clear="all">Clear filters</button>' : '');
  }
  function setFilter(k, v) {
    if (k === 'all') { V.filters = {}; V.commercial = false; }
    else if (k === 'commercial') V.commercial = !V.commercial;
    else if (v) V.filters[k] = v; else delete V.filters[k];
    $('#vScroll').scrollTop = 0;
    if (searching()) search(); else render();
  }
  FILTER_ROWS.vis = { bar: '#visBar', menu: '#visMenu', host: '.v-main', def: (k) => F[k], cur: (k) => V.filters[k], set: setFilter, render: renderBar };
  function passes(it) {
    const f = V.filters, short = Math.min(it.width || 0, it.height || 0);
    if (f.bg && bgOf(it) !== f.bg) return false;
    if (f.length) { const [lo, hi] = LEN[f.length]; if (it.duration == null || it.duration < lo || it.duration >= hi) return false; }
    if (f.quality === 'hd' && short < 1080) return false;
    if (f.quality === '4k' && short < 2160 && (it.width || 0) < 3840) return false;
    if (f.shape === 'tall' && !(it.height > it.width)) return false;
    if (f.shape === 'wide' && it.height > it.width) return false;
    if (V.commercial && it.flags && !it.flags.commercial) return false;
    if (V.commercial && it.unclear && searching()) return false; // a GIF you brought in: nobody says you may use it
    return true;
  }

  // ---------- what's behind the subject: words first, then the picture itself ----------
  const seenBg = new Map(), bgQ = [], bgAsked = new Set(); let bgBusy = 0;
  const bgKey = (it) => (it.kind === 'local' ? `${it.path}|${it.mtime}` : it.id);
  const bgOf = (it) => it.bg || seenBg.get(bgKey(it)) || null;
  function askBg(items) {
    for (const it of items) { const k = bgKey(it); if (it.bg || bgAsked.has(k)) continue; bgAsked.add(k); bgQ.push(it); }
    while (bgBusy < 4 && bgQ.length) {
      const it = bgQ.shift(); bgBusy++;
      Promise.resolve(api.visualBackground(it.kind === 'local' ? { path: it.path } : { url: it.thumb })).catch(() => null).then((bg) => {
        bgBusy--; seenBg.set(bgKey(it), bg);
        if (bg) { if (V.filters.bg) renderSoon(); else { const el = nodes.get(it.id); if (el) decorate(el, it); if (V.sel && V.sel.id === it.id) renderPanelInfo(); } }
        askBg([]);
        if (!bgBusy && V.filters.bg) renderSoon();
      });
    }
  }
  const BG = { black: 'On black', green: 'Green screen', alpha: 'Transparent', grey: 'On grey' };

  // ---------- your folders ----------
  async function rescan(quiet = true) {
    if (V.scanning) { V.again = true; return; }
    V.scanning = true; if (!quiet) renderStatus();
    const list = await api.scanVisuals().catch(() => null);
    V.scanning = false; V.scanned = true;
    if (Array.isArray(list)) { V.files = list.map((f) => ({ ...f, utags: f.utags || [] })); V.byId = new Map(V.files.map((f) => [f.id, f])); }
    if (V.sel && V.sel.kind === 'local') V.sel = V.files.find((f) => f.id === V.sel.id) || null;
    renderSide(); render();
    if (V.again) { V.again = false; rescan(); }
  }
  const words = () => V.query.toLowerCase().split(/\s+/).filter(Boolean);
  function textMatch(it) {
    const w = words(); if (!w.length) return true;
    const hay = `${it.title} ${it.hint || ''} ${it.rel || ''} ${it.ext} ${(it.tags || []).join(' ')} ${(it.utags || []).join(' ')} ${it.creator || ''}`.toLowerCase().replace(/[_\-./\\]+/g, ' ');
    return w.every((x) => (x.startsWith('-') && x.length > 1 ? !hay.includes(x.slice(1)) : hay.includes(x)));
  }
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  function sortLocal(l) {
    const by = V.view.type === 'results' ? V.filters.sort : V.filters.order, name = (a, b) => byName.compare(a.title, b.title);
    const f = { newest: (a, b) => b.mtime - a.mtime, oldest: (a, b) => a.mtime - b.mtime, shortest: (a, b) => (a.duration ?? Infinity) - (b.duration ?? Infinity) || name(a, b), longest: (a, b) => (b.duration ?? -1) - (a.duration ?? -1) || name(a, b), big: (a, b) => b.size - a.size }[by];
    return [...l].sort(f || name);
  }
  // Browse: your own files that fit. One saved from these very results stays where it is, with its tick.
  const mine = () => sortLocal(V.files.filter((f) => !V.on.savedHere.has(f.path) && (!V.cat || f.cats.includes(V.cat)) && textMatch(f)));
  // My folders: everything, or one folder, tag or category.
  const ownPage = (v = V.view) => v.type === 'mine' || v.type === 'folder';
  const inOwn = (f, v = V.view) => (v.type === 'folder' ? f.root === v.root && (!v.rel || f.rel === v.rel || f.rel.startsWith(v.rel + S.sep)) : v.cat ? f.cats.includes(v.cat) : v.tag ? f.utags.includes(v.tag) : true);

  // ---------- online search: every library on its own, results as they arrive ----------
  function begin() { // a new search: your own files show at once
    const o = V.on;
    V.view = { type: 'results' }; V.pack = null; V.allLocal = false; o.seq++; o.savedHere.clear();
    Object.assign(o, { items: [], failures: [], src: {}, plan: [], needsKey: false, dry: 0, key: null, loading: V.filters.source !== 'mine' });
    renderSide(); render();
    return o.seq;
  }
  const searchKey = () => JSON.stringify([query(), S.settings.pixabayKey]);
  const typing = debounce(() => { // your own files follow while you type; the libraries are asked after a short pause
    if (S.tab !== 'visuals' || inPlace()) return;
    if (!V.query.trim() && !V.cat) search(); else if (searchKey() !== V.on.key) { limit = PAGE; $('#vScroll').scrollTop = 0; begin(); }
  }, 120);
  async function search() {
    debounceSearch.cancel(); typing.cancel();
    const o = V.on;
    if (!V.query.trim() && !V.cat) { o.seq++; V.view = { type: 'home' }; Object.assign(o, { items: [], loading: false, failures: [], plan: [], needsKey: false, key: null }); renderSide(); render(); return; }
    const seq = begin(); o.key = searchKey();
    if (V.filters.source === 'mine') return;
    const plan = (await api.planVisuals(query()).catch(() => [])) || [];
    if (seq !== o.seq) return;
    o.plan = plan; o.src = Object.fromEntries(plan.map((s) => [s, { page: 1, more: true, total: 0 }]));
    await ask(plan, seq);
  }
  const query = () => ({ query: V.query.trim(), cat: V.cat, commercial: V.commercial, filters: { ...V.filters, source: undefined }, source: V.filters.source || 'all', only: !!V.filters.source });
  async function ask(list, seq) {
    const o = V.on; o.loading = list.length > 0;
    let left = list.length, added = 0;
    render();
    const asked = {}, last = (s) => s === 'emoji' && !V.cat && list.length > 1; // among footage, emoji come after it (their list is here already)
    await Promise.all([...list].sort((a, b) => last(a) - last(b)).map((s) => (asked[s] = (async () => {
      const st = o.src[s];
      if (last(s)) await Promise.all(list.filter((x) => x !== s).map((x) => asked[x]));
      if (seq !== o.seq) return;
      const res = (await api.searchVisuals({ ...query(), source: s, page: st.page }).catch((e) => ({ items: [], error: e.message }))) || { items: [] };
      if (seq !== o.seq) return;
      left--;
      if (res.error) { st.more = false; if (st.page === 1) { o.failures.push(`${F.source.opts.find((x) => x[0] === s)[1]}: ${res.error}`); o.needsKey = o.needsKey || !!res.needsKey; } }
      else {
        const have = new Set(o.items.map((i) => i.id)), own = new Set(V.filters.source ? [] : mine().map((f) => f.path)); // saved earlier: already listed in your folders
        const fresh = (res.items || []).filter((i) => !have.has(i.id) && !(i.localPath && own.has(i.localPath)));
        o.items.push(...fresh); added += fresh.length; st.more = !!res.hasMore; st.total = res.total || 0;
      }
      o.loading = left > 0;
      render();
    })())));
    if (seq === o.seq) { o.dry = added ? 0 : o.dry + 1; render(); }
  }
  const moreSources = () => V.on.plan.filter((s) => V.on.src[s] && V.on.src[s].more);
  function loadMore() {
    const o = V.on, list = moreSources();
    if (!searching() || o.loading || !list.length) return;
    list.forEach((s) => o.src[s].page++);
    ask(list, o.seq);
  }

  // ---------- the grid ----------
  const nodes = new Map(); // clip id → its tile, kept between redraws so pictures don't reload
  const PAGE = 120; let limit = PAGE;
  const fmtLen = (s) => (s == null ? '' : s < 60 ? `${s < 10 ? s.toFixed(1).replace(/\.0$/, '') : Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
  const resName = (it) => { if (!it.width || !it.height) return ''; const s = Math.min(it.width, it.height); return s >= 2160 || Math.max(it.width, it.height) >= 3840 ? '4K' : s >= 1080 ? 'HD' : ''; };
  const STAR = '<svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
  const SAVE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
  const FOLDER = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  const pathOf = (it) => (it.kind === 'local' ? it.path : it.localPath || null);
  // A GIF, sticker or other moving picture. `anim`: still one, your editor gets a clip made from it;
  // `src`: such a clip, with the picture it was made from inside.
  const isGif = (it) => !!(it.anim || it.src);
  const wantsClip = (it) => it.kind === 'local' && !!it.anim;
  // The file for your editor, once there is one.
  const readyPath = (it) => (wantsClip(it) ? ((it.clips || []).find((c) => c.key === clipKey(it)) || {}).path || null : pathOf(it));
  const isFav = (it) => V.favs.has(it.id);

  function tile(it) {
    let el = nodes.get(it.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'vt'; el.dataset.id = it.id; el.draggable = true; el.setAttribute('role', 'button'); el.tabIndex = -1;
      el.innerHTML = '<div class="vt-pic"><span class="vt-bg"></span><span class="vt-len"></span><span class="vt-acts"><button type="button" data-act="fav"></button><button type="button" data-act="save"></button></span></div><div class="vt-name"></div><div class="vt-meta"></div>';
      nodes.set(it.id, el);
      watchPic.observe(el);
    }
    el.it = it;
    decorate(el, it);
    return el;
  }
  function decorate(el, it) {
    const set = (q, html) => { const x = el.querySelector(q); if (x.innerHTML !== html) x.innerHTML = html; };
    if (it.kind === 'make') {
      el.classList.add('make'); el.classList.toggle('sel', !!V.sel && V.sel.id === it.id); el.setAttribute('aria-label', `Make ${it.title}`);
      el.querySelector('.vt-bg').textContent = ''; el.querySelector('.vt-len').textContent = 'Any size'; set('.vt-name', esc(it.title)); set('.vt-meta', esc(it.hint)); return;
    }
    const job = V.saving.get(it.id), have = pathOf(it), bg = bgOf(it), res = resName(it);
    el.classList.toggle('sel', !!V.sel && V.sel.id === it.id); el.classList.toggle('busy', !!job);
    el.setAttribute('aria-label', it.title);
    el.querySelector('.vt-bg').textContent = bg ? BG[bg] : ''; el.querySelector('.vt-bg').dataset.bg = bg || '';
    el.querySelector('.vt-len').textContent = it.pack ? `${it.pack.count} clips` : it.media === 'image' ? it.ext.toUpperCase() : [res, fmtLen(it.duration)].filter(Boolean).join(' · ') || (it.anim ? 'Loop' : '');
    const f = el.querySelector('[data-act="fav"]'), s = el.querySelector('[data-act="save"]');
    set('[data-act="fav"]', STAR); f.classList.toggle('on', isFav(it)); f.title = isFav(it) ? 'Remove from favorites' : `Add to favorites${kh('fav')}`; f.setAttribute('aria-label', f.title);
    set('[data-act="save"]', job ? `<i class="vt-pct">${job.pct == null ? '…' : job.pct + '%'}</i>` : have ? FOLDER : SAVE);
    s.title = job ? (job.gif ? 'Making the clip…' : 'Saving…') : have ? REVEAL_LABEL : `Save to your computer${kh('download')}`; s.setAttribute('aria-label', s.title);
    set('.vt-name', esc(it.title));
    set('.vt-meta', it.kind === 'local' ? (it.utags || []).map((t) => `<span class="utag">${esc(t)}</span>`).join('') + esc([it.codec, it.width ? `${it.width}×${it.height}` : ''].filter(Boolean).join(' · ') || it.ext.toUpperCase()) : `<b class="lic ${licClass(it)}">${esc(shortLic(it.license))}</b>${esc(it.sourceLabel)}`);
  }
  const shortLic = (l) => (l === 'Pixabay License' ? 'Free licence' : l || 'Unknown licence');

  // Pictures load when their tile comes near the screen, a few of your own files at a time.
  const picQ = []; let picBusy = 0;
  const watchPic = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) { watchPic.unobserve(e.target); picture(e.target); } }, { root: $('#vScroll'), rootMargin: '400px 0px' });
  function picture(el) {
    const it = el.it, pic = el.querySelector('.vt-pic');
    if (it.kind === 'make') { sketch(el, it); return; }
    const img = (src, alt) => { const i = new Image(); i.className = 'vt-img'; i.alt = ''; i.draggable = false; i.onerror = () => { if (alt && alt !== src) { i.onerror = () => blank(pic, it, i); i.src = alt; } else blank(pic, it, i); }; i.onload = () => i.classList.add('in'); i.src = src; pic.prepend(i); };
    if (it.src || (it.anim && (it.kind === 'local' || it.thumbMoves))) { still(it, pic); askBg([it]); return; }
    if (it.kind === 'online') { if (it.thumb) img(it.thumb, it.thumbAlt); else blank(pic, it); askBg([it]); return; }
    if (it.media === 'image') { img(it.url); return; }
    picQ.push([el, img]); pumpPics();
    askBg([it]);
  }
  function pumpPics() {
    while (picBusy < 4 && picQ.length) {
      const [el, img] = picQ.shift(), it = el.it, pic = el.querySelector('.vt-pic'); picBusy++;
      Promise.resolve(api.visualPoster(it.path)).catch(() => null).then((d) => {
        if (d) img(d);
        else if (PLAYS.has(it.ext)) { // no still from the system: the clip's own first second
          const v = document.createElement('video'); v.className = 'vt-img'; v.muted = true; v.preload = 'metadata';
          v.onloadeddata = () => { v.classList.add('in'); learn(it, v); }; v.onerror = () => blank(pic, it, v);
          v.src = `${it.url}#t=${Math.min(1, (it.duration || 2) / 2).toFixed(2)}`; pic.prepend(v);
        } else blank(pic, it);
      }).finally(() => { picBusy--; pumpPics(); });
    }
  }
  // The first picture of a GIF, standing still: a page full of moving ones is no way to choose.
  async function still(it, pic) {
    try {
      const m = await moving(it, true), i = await loaded(m.url).finally(m.free), k = Math.min(1, 480 / i.naturalWidth), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); c.className = 'vt-img';
      c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); pic.prepend(c); requestAnimationFrame(() => c.classList.add('in'));
    } catch { blank(pic, it); }
  }
  const loaded = (url) => new Promise((ok, no) => { const i = new Image(); i.alt = ''; i.draggable = false; i.onload = () => ok(i); i.onerror = no; i.src = url; });
  // Where its moving picture is; free() lets go of it once it's loaded.
  async function moving(it, small) {
    if (!it.src) return { url: it.kind === 'local' ? it.url : small === 'hover' ? it.hoverUrl : small ? it.thumb : it.previewUrl, free() {} };
    const r = await api.gifRead({ path: it.path }), url = URL.createObjectURL(new Blob([r.data], { type: r.type }));
    return { url, free: () => URL.revokeObjectURL(url) };
  }
  function blank(pic, it, was) { if (was) was.remove(); if (pic.querySelector('.vt-none')) return; const b = document.createElement('div'); b.className = 'vt-none'; b.textContent = it.ext ? it.ext.toUpperCase() : 'No preview'; pic.prepend(b); }
  function learn(it, v) { // what the file headers didn't say, the player knows
    let ch = false;
    if (it.duration == null && isFinite(v.duration)) { it.duration = v.duration; ch = true; }
    if (!it.width && v.videoWidth) { it.width = v.videoWidth; it.height = v.videoHeight; ch = true; }
    if (ch) { const el = nodes.get(it.id); if (el) decorate(el, it); if (V.sel === it) renderPanelInfo(); }
  }

  const madeFiles = () => sortLocal(V.files.filter((f) => f.made));
  function sections() {
    const t = V.view.type;
    if (t === 'make') return [{ title: 'Pick one and make it yours', items: MAKE.filter((m) => textMatch(m) && (!V.filters.bg || m.bg === V.filters.bg)) }, { title: 'Made by you', items: madeFiles().filter((i) => textMatch(i) && passes(i)) }];
    if (t === 'fav') return [{ items: [...V.favs.values()].map((i) => V.byId.get(i.id) || i).filter((i) => textMatch(i) && passes(i)), base: V.favs.size }];
    if (t === 'saved') { const l = V.files.filter((f) => f.saved); return [{ items: sortLocal(l.filter((i) => textMatch(i) && passes(i))), base: l.length }]; }
    if (ownPage()) { const l = V.files.filter((f) => inOwn(f)); return [{ items: sortLocal(l.filter((i) => textMatch(i) && passes(i))), base: l.length }]; }
    if (t === 'pack') { const l = (V.pack && V.pack.items) || []; return [{ items: l.filter((i) => textMatch(i) && passes(i)), base: l.length }]; }
    if (t === 'results') {
      const l = !V.filters.source || V.filters.source === 'mine' ? mine() : [], local = l.filter(passes), online = V.on.items.filter(passes);
      const cap = V.filters.source === 'mine' || V.allLocal ? Infinity : 6;
      const own = V.filters.source ? [] : MAKE.filter((m) => (!V.cat || m.cats.includes(V.cat)) && textMatch(m) && (!V.filters.bg || m.bg === V.filters.bg) && (V.cat || words().length));
      return [{ title: 'Make your own', items: own }, { title: 'In your folders', items: local.slice(0, cap), all: local.length, more: local.length > 6 && cap === Infinity && V.filters.source !== 'mine', base: l.length }, { title: 'Online', items: online, base: V.on.items.length }];
    }
    return [];
  }

  function render() {
    if (S.tab !== 'visuals') return;
    renderBar();
    const body = $('#vBody');
    if (V.view.type === 'home') { V.shown = []; stopHover(); if (body.dataset.page !== 'home' || body.dataset.key !== String(!!S.settings.pixabayKey)) { body.innerHTML = home(); body.dataset.page = 'home'; body.dataset.key = String(!!S.settings.pixabayKey); } renderStatus(); renderPanel(); return; }
    if (V.filters.bg) askBg(V.view.type === 'results' ? [...V.on.items, ...(V.filters.source && V.filters.source !== 'mine' ? [] : mine())] : sections().flatMap(() => V.view.type === 'fav' ? [...V.favs.values()] : V.view.type === 'pack' ? V.pack.items : V.files));
    const t0 = V.view.type, secs = sections(), shown = secs.flatMap((s) => s.items);
    V.shown = shown;
    if (body.dataset.page !== 'grid') { body.replaceChildren(); body.dataset.page = 'grid'; }
    const parts = []; let room = limit;
    if (V.view.type === 'pack') parts.push(headEl('pack', `<button type="button" class="linkish" data-go="back">← Back</button><b>${esc((V.pack && V.pack.title) || 'Pack')}</b>`));
    const mineToo = t0 === 'results' ? V.cat : t0 === 'mine' && V.view.cat;
    if (mineToo === 'gifs' || mineToo === 'stickers') parts.push(addNote(mineToo));
    // Headings as soon as there's something above the online clips, so nothing jumps when those arrive.
    const full = secs.filter((x) => x.items.length), titled = t0 === 'make' || full.length > 1 || (t0 === 'results' && !V.filters.source && full.some((x) => x.title !== 'Online'));
    for (const s of secs) {
      if (!s.items.length) {
        const o = V.on, bad = !o.loading && o.failures.length === o.plan.length && o.failures[0]; // your own clips are there; what about online?
        if (s.title === 'Online' && !V.filters.source && full.some((x) => x.title === 'In your folders')) parts.push(headEl(s.title, `<b>Online</b>${o.loading ? '<div class="spinner"></div><span>Searching…</span>' : bad ? `<span>${esc(bad)}</span><button type="button" class="linkish" data-go="${o.needsKey ? 'settings' : 'retry'}">${o.needsKey ? 'Add key…' : 'Try again'}</button>` : `<span>${s.base ? 'Nothing matches these filters' : 'Nothing found'}</span>`}`));
        continue;
      }
      if (s.title && titled) parts.push(headEl(s.title, `<b>${s.title}</b>${s.all > s.items.length || s.more ? `<button type="button" class="linkish" data-go="alllocal">${s.more ? 'Show fewer' : `Show all ${s.all}`}</button>` : ''}`));
      const g = gridEl(s.title || 'g'); const want = s.items.slice(0, Math.max(0, room)).map(tile); room -= want.length;
      if (want.length !== g.children.length || want.some((n, i) => g.children[i] !== n)) g.replaceChildren(...want);
      parts.push(g);
    }
    const msg = message(shown.length - (t0 === 'results' ? shown.filter((x) => x.kind === 'make').length : 0)); if (msg) parts.push(msg);
    if (shown.length && (shown.length > limit || (searching() && moreSources().length))) parts.push(tail);
    if (parts.length !== body.children.length || parts.some((n, i) => body.children[i] !== n)) body.replaceChildren(...parts);
    if (tail.isConnected) tail.innerHTML = V.on.loading && searching() ? '<div class="spinner"></div>' : V.on.dry > 3 ? '<button type="button" class="btn" data-go="more">Load more</button>' : '';
    if (hover && hover.el.isConnected && hover.v) hover.v.play().catch(() => {});
    renderStatus(); renderPanel();
    requestAnimationFrame(checkTail); warm();
  }
  const renderSoon = debounce(render, 60);
  const heads = new Map(), grids = new Map();
  function headEl(k, html) { let h = heads.get(k); if (!h) { h = document.createElement('div'); h.className = 'v-head'; heads.set(k, h); } if (h.dataset.html !== html) { h.innerHTML = html; h.dataset.html = html; } return h; }
  function gridEl(k) { let g = grids.get(k); if (!g) { g = document.createElement('div'); g.className = 'v-grid'; grids.set(k, g); } return g; }
  const tail = document.createElement('div'); tail.className = 'v-tail';
  const adder = document.createElement('div'); adder.className = 'v-note';
  function addNote(id) { if (adder.dataset.id !== id) { adder.dataset.id = id; adder.innerHTML = `<span><b>Add your own ${id === 'gifs' ? 'GIFs' : 'stickers'}.</b> Drop them anywhere in this window: they become clips your editor opens, see-through parts included.</span><button type="button" class="btn" data-go="addgifs">Choose files…</button>`; } return adder; }
  const note = document.createElement('div');
  function checkTail() { // near the end: more tiles, or the next page of results
    if (S.tab !== 'visuals' || !tail.isConnected) return;
    const sc = $('#vScroll');
    if (tail.getBoundingClientRect().top > sc.getBoundingClientRect().bottom + 500) return;
    if (V.shown.length > limit) { limit += PAGE; render(); } else if (V.on.dry <= 3) loadMore();
  }

  function home() {
    return `<div class="v-home"><h3 class="tiles-title">Browse overlays &amp; effects</h3>${S.settings.pixabayKey ? '' : `<div class="v-note"><span><b>Add a free Pixabay key for far more choice.</b> The other libraries work without one.</span><button type="button" class="btn" data-go="settings">Add key…</button></div>`}
      <div class="vc-grid"><button type="button" class="vc" data-go="make" style="--clip:#f08a3c">${art('make')}<span><b>Make your own</b><small>grain, light leaks, VHS, glitch…</small></span></button>${V.cats.map((c) => `<button type="button" class="vc" data-cat="${c.id}" style="--clip:${c.color}">${art(c.id)}<span><b>${esc(c.name)}</b><small>${esc(c.hint)}</small></span></button>`).join('')}</div></div>`;
  }
  function message(count) {
    const t = V.view.type, o = V.on, filtered = Object.keys(V.filters).some((k) => !['source', 'sort', 'order'].includes(k)) || V.commercial;
    const clear = '<button type="button" class="btn" data-go="clear">Clear filters</button>';
    let h = '';
    if (t === 'results' && o.failures.length && !o.loading && (count || !o.needsKey)) { if (!count) h = `<h3>Couldn't search online</h3><p>${esc(o.failures[0])}</p><button type="button" class="btn" data-go="retry">Try again</button>`; }
    if (!h && !count) {
      if (t === 'results') {
        const what = V.query.trim() ? `“${esc(V.query.trim())}”` : cat(V.cat) ? esc(cat(V.cat).name.toLowerCase()) : 'this';
        h = o.loading ? '<div class="spinner"></div><p>Searching…</p>'
          : bgBusy && V.filters.bg ? '<div class="spinner"></div><p>Looking at the backgrounds…</p>'
          : o.needsKey ? '<h3>Pixabay needs a free key</h3><p>Paste yours in Settings and search again.</p><button type="button" class="btn primary" data-go="settings">Add key…</button>'
          : filtered && (o.items.length || o.plan.length) ? `<h3>Nothing matches these filters</h3><p>Loosen or clear the filters above.</p>${clear}`
          : V.filters.source === 'mine' ? `<h3>No ${what} in your folders</h3><p>Search everywhere, or add a folder with overlays.</p><button type="button" class="btn" data-go="everywhere">Search online</button>`
          : `<h3>No results for ${what}</h3><p>${S.settings.pixabayKey ? 'Try fewer or different words.' : 'A free Pixabay key adds a lot more to search.'}</p>${S.settings.pixabayKey ? '' : '<button type="button" class="btn primary" data-go="settings">Add key…</button>'}`;
      } else if (t === 'pack') h = V.pack && V.pack.error ? `<h3>Couldn't open the pack</h3><p>${esc(V.pack.error)}</p>` : V.pack && V.pack.items ? `<h3>Nothing matches</h3>${clear}` : '<div class="spinner"></div><p>Opening the pack…</p>';
      else if (V.scanning && !V.scanned) h = '<div class="spinner"></div><p>Looking through your folders…</p>';
      else if (V.query || filtered) h = `<h3>Nothing matches</h3><p>${filtered ? 'Try fewer words, or clear the filters.' : ownPage() ? 'Try fewer words, or look online too.' : 'Try fewer words.'}</p>${filtered ? clear : ownPage() && V.query.trim() ? `<button type="button" class="btn" data-go="online">Search “${esc(V.query.trim())}” online</button>` : ''}`;
      else if (t === 'fav') h = `<h3>No favorites yet</h3><p>Click ☆ on any clip${KEYS.fav ? `, or press ${kbd('fav')}` : ''}.</p>`;
      else if (t === 'saved') h = '<h3>Nothing downloaded yet</h3><p>Clips you save from the online libraries are listed here.</p>';
      else if (!V.folders.length && !V.files.length) h = '<h3>Add your own overlays</h3><p>Choose the folders where you keep overlays, clips and images, subfolders included. Search then finds them along with the online ones.</p><button type="button" class="btn primary" data-go="addfolder">Add folder…</button>';
      else h = `<h3>Nothing here</h3><p>${t === 'folder' ? 'This folder has no video or image files.' : 'None of your clips are filed here.'}</p>${V.view.cat ? `<button type="button" class="btn" data-go="online">Browse ${esc(cat(V.view.cat).name.toLowerCase())} online</button>` : ''}`;
    }
    if (!h) return null;
    note.className = 'v-empty'; if (note.dataset.html !== h) { note.innerHTML = h; note.dataset.html = h; }
    return note;
  }
  function renderStatus() {
    const t = V.view.type, o = V.on, c = V.shown.length; let s = '';
    if (t === 'home') s = `${V.cats.length} kinds of effects · ${V.files.length.toLocaleString()} file${V.files.length === 1 ? '' : 's'} in your folders`;
    else if (t === 'make') s = `${MAKE.length} overlays, made on your computer: any size, no licence to check`;
    else if (t === 'results') {
      const from = o.plan.filter((x) => o.src[x] && o.src[x].total).map((x) => F.source.opts.find((y) => y[0] === x)[1]);
      s = `${c.toLocaleString()} clip${c === 1 ? '' : 's'}${from.length ? ` · from ${from.join(', ')}` : ''}${o.loading ? ' · loading…' : ''}`;
    } else s = ownPage() ? `${c.toLocaleString()} of ${V.files.length.toLocaleString()} clips and images` : `${c.toLocaleString()} clip${c === 1 ? '' : 's'}`;
    if (V.scanning) s += ' · looking through your folders…';
    if (V.adding) s += ` · adding ${V.adding.n > 1 ? `${V.adding.i} of ${V.adding.n}` : 'your file'}${V.adding.pct ? ` ${V.adding.pct}%` : ''}…`;
    if (V.job) s += ` · making ${OV.byId[V.job.o.type].name.toLowerCase()} ${V.job.pct}%`;
    const names = o.failures.map((x) => x.split(':')[0]).join(', ');
    $('#vStatus').innerHTML = esc(s) + (t === 'results' && names && !o.loading ? ` · <span class="warn-note" title="${esc(o.failures.join('\n'))}">⚠ ${esc(names)} didn't answer</span>` : '');
  }

  // ---------- sidebar ----------
  function renderSide() {
    const t = V.view.type, own = ownPage(), page = own ? '#vMine' : { fav: '#vFav', saved: '#vSaved', make: '#vMake' }[t] || '#vHome';
    const inside = own ? t === 'folder' || V.view.cat || V.view.tag : t === 'results' && V.cat; // something below it is lit instead
    for (const id of ['#vHome', '#vFav', '#vSaved', '#vMine', '#vMake']) {
      const b = $(id), on = id === page; b.classList.toggle('active', on && !inside); b.classList.toggle('within', on && !!inside);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    $('#cntVFav').textContent = V.favs.size.toLocaleString(); $('#cntVSaved').textContent = V.files.filter((f) => f.saved).length.toLocaleString(); $('#cntVMine').textContent = V.files.length.toLocaleString();
    // Folders, tags and counts belong to My folders; everywhere else the effects are plain ways into Browse.
    const counts = {}, tags = new Map(); if (own) for (const f of V.files) { for (const c of f.cats) counts[c] = (counts[c] || 0) + 1; for (const x of f.utags) tags.set(x, (tags.get(x) || 0) + 1); }
    const lit = own ? V.view.cat : t === 'results' && V.cat;
    $('#visCats').innerHTML = V.cats.filter((c) => !own || !S.settings.hideEmptyCats || counts[c.id] || c.id === lit).map((c) => `<button class="nav-item cat-item${lit === c.id ? ' active' : ''}${own && !counts[c.id] ? ' zero' : ''}" data-cat="${c.id}" title="${esc(own && !counts[c.id] ? `${c.name}: none in your folders yet` : c.name)}"><span class="cat-ic" style="--clip:${c.color}">${icon(c.id)}</span><span class="label">${esc(c.name)}</span>${own ? `<em>${(counts[c.id] || 0).toLocaleString()}</em>` : ''}</button>`).join('');
    $('#visTags').innerHTML = [...tags].sort((a, b) => byName.compare(a[0], b[0])).map(([x, n]) => `<button class="nav-item tag-item${V.view.tag === x ? ' active' : ''}" data-tag="${esc(x)}" title="Clips tagged “${esc(x)}”"><span class="cat-ic tag-ic">#</span><span class="label">${esc(x)}</span><em>${n}</em></button>`).join('');
    $('#visFoldersSec').hidden = !own; $('#visTagsSec').hidden = !tags.size; $('#visHideEmpty').hidden = !own; $('#visHideEmpty input').checked = !!S.settings.hideEmptyCats;
    $('#visTip').hidden = !!S.settings.pixabayKey;
    renderTree();
  }
  function renderTree() {
    let html = '';
    for (const root of V.folders) {
      const node = { name: baseName(root), rel: '', n: 0, kids: new Map() };
      for (const f of V.files) {
        if (f.root !== root) continue;
        node.n++; let k = node, acc = '';
        for (const p of f.rel ? f.rel.split(S.sep) : []) { acc = acc ? acc + S.sep + p : p; if (!k.kids.has(p)) k.kids.set(p, { name: p, rel: acc, n: 0, kids: new Map() }); k = k.kids.get(p); k.n++; }
      }
      const walk = (x, d) => {
        const key = `${root}|${x.rel}`, open = V.expanded.has(key), act = V.view.type === 'folder' && V.view.root === root && V.view.rel === x.rel;
        html += `<div class="tnode${d ? '' : ' root'}${act ? ' active' : ''}${open && x.kids.size ? ' open' : ''}" style="padding-left:${4 + d * 16}px" data-root="${esc(root)}" data-rel="${esc(x.rel)}" title="${esc(d ? x.rel : root)}"><span class="tw" data-tw="1">${x.kids.size ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>' : ''}</span><span class="fi">${FOLDER}</span><span class="tn"><span class="tnt">${esc(x.name)}</span></span><span class="tc">${x.n}</span>${d ? '' : `<button class="rm" data-rm="${esc(root)}" title="Remove from Visuals (the files stay where they are)">✕</button>`}</div>`;
        if (open) [...x.kids.values()].sort((a, b) => byName.compare(a.name, b.name)).forEach((k) => walk(k, d + 1));
      };
      walk(node, 0);
    }
    $('#visTree').innerHTML = html || '<div class="tree-empty">Add a folder with your own overlays: click ＋.</div>';
  }

  // ---------- the panel on the right: a bigger preview and everything about the clip ----------
  let media = null; // { id, v }: the video in the panel
  function renderPanel() {
    const p = $('#vPanel'), it = V.sel;
    p.hidden = !it; $('#visuals').classList.toggle('has-panel', !!it);
    if (!it) { if (media) { endMedia(); media = null; } p.replaceChildren(); return; }
    if (it.kind === 'make') { if (!media || media.id !== it.id) { if (media) endMedia(); renderMaker(it); } else renderMakerInfo(); return; }
    if (media && media.id === it.id && media.src === srcOf(it)) { media.it = it; renderPanelInfo(); return; }
    if (media) endMedia();
    media = { id: it.id, src: srcOf(it), v: null, it };
    p.innerHTML = `<div class="vp-top"><button type="button" class="icon-btn" data-go="close" title="Close (Esc)" aria-label="Close">✕</button></div><div class="vp-stage"></div><div class="vp-bar" hidden><button type="button" class="icon-btn" data-go="play" aria-label="Play or pause"></button><input type="range" min="0" max="1" step="0.001" value="0" aria-label="Position"><span class="vp-time"></span><button type="button" class="icon-btn" data-go="mute" aria-label="Sound"></button></div><div class="vp-info"></div>`;
    const stage = p.querySelector('.vp-stage');
    if (isGif(it)) {
      moving(it).then(async (m) => { const i = await loaded(m.url).finally(m.free); if (media && media.it.id === it.id && stage.isConnected) { stage.replaceChildren(i); if (it.kind === 'online' && !it.width) { it.width = i.naturalWidth; it.height = i.naturalHeight; renderPanelInfo(); } } })
        .catch(() => { stage.innerHTML = '<p class="vp-cant">The preview didn\'t load.</p>'; });
    } else if (it.media === 'image') { const i = new Image(); i.src = srcOf(it); i.alt = ''; stage.append(i); }
    else {
      const v = document.createElement('video'); media.v = v;
      Object.assign(v, { loop: true, muted: V.muted !== false, autoplay: true, playsInline: true, preload: 'auto' });
      const poster = (nodes.get(it.id) || document.createElement('i')).querySelector('img.vt-img'); if (poster) v.poster = poster.src;
      v.src = srcOf(it);
      v.addEventListener('loadedmetadata', () => { if (!media || media.v !== v) return; p.querySelector('.vp-bar').hidden = false; learn(it, v); tick(); });
      v.addEventListener('timeupdate', tick); v.addEventListener('play', tick); v.addEventListener('pause', tick);
      v.addEventListener('error', () => {
        if (!media || media.v !== v) return; media.v = null; p.querySelector('.vp-bar').hidden = true;
        const m = document.createElement('p'); m.className = 'vp-cant'; m.textContent = it.kind === 'local' ? `Soundbox can't play ${it.codec || it.ext.toUpperCase()} files. Your editor probably can: drag it in.` : 'The preview didn\'t load. You can still save the clip.';
        const keep = poster ? Object.assign(new Image(), { src: poster.src, alt: '' }) : ''; stage.replaceChildren(...[keep, m].filter(Boolean));
      });
      v.addEventListener('click', () => playPause());
      stage.append(v);
    }
    p.scrollTop = 0; renderPanelInfo();
  }
  const endMedia = () => { if (media.v) media.v.pause(); if (media.stop) media.stop(); };
  const srcOf = (it) => (it.kind === 'local' ? it.url : it.localUrl || it.previewUrl);
  const PP = { play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>', pause: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>', on: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/></svg>', off: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>' };
  let dragging = false;
  function tick() {
    const v = media && media.v, bar = $('#vPanel .vp-bar'); if (!v || !bar) return;
    const d = isFinite(v.duration) ? v.duration : 0, r = bar.querySelector('input');
    if (!dragging) r.value = d ? v.currentTime / d : 0;
    r.style.setProperty('--p', `${(r.value * 100).toFixed(2)}%`);
    const t = `${fmtTime(v.currentTime)} / ${fmtTime(d)}`, tm = bar.querySelector('.vp-time'); if (tm.textContent !== t) tm.textContent = t;
    const set = (g, h, title) => { const b = bar.querySelector(`[data-go="${g}"]`); if (b.dataset.s !== title) { b.innerHTML = h; b.title = title; b.dataset.s = title; } };
    set('play', v.paused ? PP.play : PP.pause, v.paused ? `Play${kh('playPause')}` : `Pause${kh('playPause')}`); set('mute', v.muted ? PP.off : PP.on, v.muted ? 'Turn sound on' : 'Turn sound off');
  }
  const TIP = {
    black: 'On black: in your editor, set the clip\'s blend mode to <b>Screen</b> and the black disappears.',
    grey: 'On grey: in your editor, set the clip\'s blend mode to <b>Overlay</b> and only the grain stays.',
    green: 'Green screen: remove the green with your editor\'s keyer (Resolve: <b>Delta Keyer</b> or <b>3D Keyer</b>, Premiere: <b>Ultra Key</b>, Final Cut: <b>Keyer</b>).',
    alpha: 'Transparent: put it on a track above your footage and it just works.',
  };
  // The tip for a clip on black: the Playhead button can blend it by itself.
  const canBlend = () => curHost().playhead;
  const MODE = { black: ['screen', 'Screen', 'On black: blended with <b>Screen</b>, only the bright parts show over your footage.'], grey: ['overlay', 'Overlay', 'On grey: blended with <b>Overlay</b>, the grey disappears and only the grain stays.'] };
  const blendFor = (it) => (canBlend() && S.settings.visualBlend !== false && MODE[bgOf(it)] ? MODE[bgOf(it)][0] : null);
  const tipFor = (it, bg) => (MODE[bg] && canBlend()
    ? `${MODE[bg][2]}<label class="check vp-blend"><input type="checkbox" data-blend${S.settings.visualBlend === false ? '' : ' checked'}> Playhead sets ${MODE[bg][1]} for me</label>` : TIP[bg]);
  function licenceSays(it) {
    const l = String(it.license || '').toUpperCase(), out = [];
    if (it.license === 'Pixabay License') return 'Free to use, also commercially. No credit needed. Don\'t pass the clip on by itself.';
    if (l === 'CC0' || l === 'PUBLIC DOMAIN') return 'Free to use, no credit needed.';
    if (l.includes('NC')) out.push('Not for commercial work.');
    if (l.includes('ND')) out.push('No changes allowed: check with the maker before mixing it into other footage.');
    if (l.includes('SA')) out.push('Your video may need to carry the same licence.');
    if (l.includes('BY')) out.push('Credit the maker.');
    return out.join(' ') || 'Check the source page before you use it.';
  }
  // The row with your editor, Import and Playhead. first: what happens before that, if anything.
  function sendButtons(first, busy) {
    const h = curHost(), bin = S.settings.resolveBin || 'Soundbox', off = busy ? ' disabled' : '';
    const say = (t) => esc(first ? first + t : t[0].toUpperCase() + t.slice(1));
    return `<div class="vp-send"><button type="button" class="host-btn" data-go="host" aria-haspopup="true" aria-expanded="${!$('#visHostMenu').hidden}" title="Editor: ${esc(h.name)}. Click to choose another." aria-label="Editor: ${esc(h.name)}"><span class="host-ic">${hostIcon(h, 22)}</span>${CARET}</button>
        ${h.import ? `<button type="button" class="btn${h.playhead ? '' : ' primary'}" data-go="import" title="${say(`adds it to ${h.short}, in ${h.id === 'fcp' ? 'an event' : 'a bin'} called "${bin}"${kh('import')}.`)}"${off}>Import</button>` : ''}
        ${h.playhead ? `<button type="button" class="btn primary" data-go="playhead" title="${say(`places it at ${h.short}'s playhead, on a video track above your footage and without its sound${kh('playhead')}.`)}"${off}>Playhead</button>` : ''}</div>`;
  }
  function renderPanelInfo() {
    const box = $('#vPanel .vp-info'), it = V.sel; if (!box || !it) return;
    if (it.kind === 'make') { renderMakerInfo(); return; }
    const job = V.saving.get(it.id), have = pathOf(it), bg = bgOf(it);
    const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : ''), ready = readyPath(it);
    const html = `<h3>${esc(it.title)}</h3>
      ${it.anim && it.media !== 'image' && !(it.kind === 'online' && have) ? lengthPick(it, job) : ''}
      ${sendButtons(ready ? '' : it.anim ? 'Makes the clip first, then ' : 'Saves the clip first, then ', job || V.sending)}
      ${it.made ? `<button type="button" class="btn vp-pack" data-go="remake">Change its settings…</button>` : ''}
      <div class="vp-acts">${job && job.stop ? `<button type="button" class="btn" data-go="stopgif">Cancel · ${job.pct || 0}%</button>` : have ? `<button type="button" class="btn" data-go="reveal">${REVEAL_LABEL}</button>` : `<button type="button" class="btn" data-go="save"${job ? ' disabled' : ''}>${job ? `Saving… ${job.pct == null ? '' : job.pct + '%'}` : `Save${it.size ? ` · ${fmtSize(it.size)}` : ''}`}</button>`}
        <button type="button" class="btn" data-go="fav" aria-pressed="${isFav(it)}">${isFav(it) ? '★ Favorite' : '☆ Favorite'}</button></div>
      ${it.pack ? `<button type="button" class="btn vp-pack" data-go="pack">Show all ${it.pack.count} clips in this pack</button>` : ''}
      <p class="vp-hint">${it.pack ? `You're seeing the first of ${it.pack.count} clips; the buttons use that one. ` : ''}${wantsClip(it) ? ready ? 'Your editor gets a clip made from it. Or drag it onto your timeline.' : 'Your editor gets a clip made from it, see-through parts included. The file itself stays as it is.' : have ? 'Or drag the clip onto your timeline, in any editor.' : it.anim ? 'It becomes a clip your editor opens. Or save it, then drag it onto your timeline.' : 'Or save it, then drag it onto your timeline.'}</p>
      ${bg ? `<div class="vp-tip">${tipFor(it, bg)}</div>` : ''}
      <dl>${row('Size', it.width ? `${it.width} × ${it.height}${resName(it) ? ` (${resName(it) === 'HD' ? 'Full HD' : '4K'})` : ''}` : '')}${row('Length', it.media === 'image' ? '' : fmtLen(it.duration))}${row('Frame rate', it.fps ? `${it.fps} fps` : '')}${row('File', esc(it.anim && it.kind === 'online' ? 'MOV · ProRes 4444' : [it.ext.toUpperCase(), it.codec && it.codec.toUpperCase() !== it.ext.toUpperCase() ? it.codec : '', it.size ? fmtSize(it.size) : ''].filter(Boolean).join(' · ')))}${row('Tags', (it.utags || []).map((x) => `<span class="utag">${esc(x)}</span>`).join(''))}${it.kind === 'local' ? row('Folder', esc([baseName(it.root), it.rel].filter(Boolean).join(S.sep))) + (it.unclear ? row('Licence', '<b class="lic">Not known</b><small>A meme or GIF from the internet usually belongs to someone. Check you may use it before you publish.</small>') : '') : row('By', esc(it.creator)) + row('From', esc(it.sourceLabel)) + row('Licence', `<b class="lic ${licClass(it)}">${esc(it.license || 'Unknown')}</b><small>${esc([licenceSays(it), it.note].filter(Boolean).join(' '))}</small>`)}</dl>
      ${it.kind === 'online' ? `<div class="vp-links"><button type="button" class="linkish" data-go="credit">Copy credit line</button><button type="button" class="linkish" data-go="page">Open source page</button></div>` : ''}`;
    if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
  }

  // ---------- making an overlay ----------
  const STORE = 'soundbox.overlays';
  let kept = {}; try { kept = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch {}
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(kept)); } catch {} };
  // An overlay's settings as you left them; size and frame rate are the same for all of them.
  function makeOpts(type) {
    const f = kept.format || {}, fps = OV.RATES.includes(+f.fps) ? +f.fps : OV.RATES.includes(+S.settings.fps) ? +S.settings.fps : 25;
    return OV.clean({ seed: 7, ...(kept[type] || {}), type, w: f.w, h: f.h, fps });
  }
  function setMake(type, patch) {
    const { w, h, fps, ...own } = { ...makeOpts(type), ...patch };
    kept[type] = own; kept.format = { w, h, fps }; keep();
  }
  // What's behind the overlay in previews: a small landscape at dusk, dark enough to see light on.
  const scenes = new Map();
  function scene(w, h) {
    const k = `${w}x${h}`; if (scenes.has(k)) return scenes.get(k);
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d'), fill = (y0, y1, stops) => { const q = g.createLinearGradient(0, y0 * h, 0, y1 * h); stops.forEach(([a, b]) => q.addColorStop(a, b)); return q; };
    g.fillStyle = fill(0, 0.68, [[0, '#16233c'], [0.55, '#4a4a68'], [0.85, '#a8695a'], [1, '#d99a62']]); g.fillRect(0, 0, w, h);
    const sun = g.createRadialGradient(w * 0.66, h * 0.6, 0, w * 0.66, h * 0.6, h * 0.42); sun.addColorStop(0, 'rgba(255,224,170,.95)'); sun.addColorStop(0.09, 'rgba(255,206,140,.75)'); sun.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
    const hill = (base, amp, f, ph, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x < w + 8; x += Math.max(2, w / 160)) { const t = x / w; g.lineTo(x, h * (base - amp * (0.5 + 0.32 * Math.sin(t * f + ph) + 0.18 * Math.sin(t * f * 2.7 + ph * 3) + 0.05 * Math.sin(t * f * 9 + ph)))); } g.lineTo(w, h); g.fill(); };
    hill(0.72, 0.17, 5, 0.6, '#4d4458'); hill(0.76, 0.13, 7.5, 2.4, '#352f45'); hill(0.86, 0.15, 6, 4.4, '#211e2f'); hill(1.0, 0.16, 9, 1.2, '#12111b');
    if (scenes.size > 8) scenes.clear(); scenes.set(k, c); return c;
  }
  const OVER = { black: 'screen', grey: 'overlay' };
  function paint(ctx, layer, m, T, i, over = true) {
    m.draw(layer.getContext('2d'), i); const { width: w, height: h } = ctx.canvas;
    ctx.globalCompositeOperation = 'source-over';
    if (over && T.bg) { ctx.drawImage(scene(w, h), 0, 0); ctx.globalCompositeOperation = OVER[T.bg]; }
    ctx.drawImage(layer, 0, 0, w, h); ctx.globalCompositeOperation = 'source-over';
  }
  // Plays an overlay on a canvas until the function it returns is called.
  function animate(canvas, { m, T, layer, over = () => true, from = 0 }) {
    const ctx = canvas.getContext('2d'), t0 = performance.now() - from / m.fps * 1000; let id = 0, last = -1;
    const step = () => { const i = Math.floor((performance.now() - t0) / 1000 * m.fps) % m.frames; if (i !== last) { last = i; paint(ctx, layer, m, T, i, over()); } id = requestAnimationFrame(step); };
    step(); return () => { cancelAnimationFrame(id); return last; };
  }
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sketch(el, it) { // a tile's picture: the overlay itself, small
    const T = OV.byId[it.type], w = 400, h = 225, c = document.createElement('canvas'); c.width = w; c.height = h; c.className = 'vt-img in';
    const o = makeOpts(it.type), m = OV.make({ ...o, w: 1920, h: 1080 }, { w, h, small: true }), layer = new OffscreenCanvas(w, h), at = OV.posterFrame(m, T, layer.getContext('2d', { willReadFrequently: true }), w, h);
    paint(c.getContext('2d'), layer, m, T, at); el.sketch = c; el.sketchOf = { m, T, layer, from: at };
    const old = el.querySelector('.vt-img'); if (old) old.replaceWith(c); else el.querySelector('.vt-pic').prepend(c);
  }
  let overScene = true;
  function renderMaker(it) {
    const p = $('#vPanel');
    p.innerHTML = '<div class="vp-top"><button type="button" class="icon-btn" data-go="close" title="Close (Esc)" aria-label="Close">✕</button></div><div class="vp-stage mk-stage"><canvas></canvas></div><div class="vp-info"></div>';
    media = { id: it.id, src: null, v: null, it }; p.scrollTop = 0; renderMakerInfo(); playMaker();
  }
  function playMaker() { // (re)starts the live preview with the settings as they are now
    const it = V.sel, st = $('#vPanel .mk-stage'); if (!it || it.kind !== 'make' || !st) return;
    const from = media.stop ? media.stop() : 0, T = OV.byId[it.type], o = makeOpts(it.type), c = st.querySelector('canvas');
    const box = Math.min(720, Math.round((st.clientWidth || 330) * Math.min(2, devicePixelRatio || 1))), tall = o.h >= o.w, bh = Math.round(box * 9 / 16), h = tall ? bh : Math.round(box * o.h / o.w), w = tall ? Math.round(bh * o.w / o.h) : box;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const run = { m: OV.make(o, { w, h, small: true }), T, layer: new OffscreenCanvas(w, h), over: () => overScene, from: Math.max(0, from) };
    if (calm()) { paint(c.getContext('2d'), run.layer, run.m, T, OV.posterFrame(run.m, T, run.layer.getContext('2d', { willReadFrequently: true }), w, h), overScene); media.stop = () => 0; } else media.stop = animate(c, run);
  }
  const DICE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h4v4M4 20L20 4M20 16v4h-4M14.5 14.500L20 20M4 4l5.500 5.500"/></svg>';
  function renderMakerInfo() {
    const box = $('#vPanel .vp-info'), it = V.sel; if (!box || !it || it.kind !== 'make') return;
    const T = OV.byId[it.type], o = makeOpts(it.type), job = V.job, busy = !!job, mb = OV.bitrate(o) * o.dur / 8e6, have = madeAlready(o);
    const row = (name, html) => `<div class="mk-row"><span>${name}</span>${html}</div>`;
    const controls = T.controls.map((c) => row(c.name, c.kind === 'range' ? `<input type="range" min="0" max="100" value="${o[c.id]}" data-mk="${c.id}" aria-label="${c.name}" style="--p:${o[c.id]}%">`
      : c.kind === 'color' ? `<div class="mk-sw" role="radiogroup" aria-label="${c.name}">${c.opts.map(([v, n, hex]) => `<button type="button" role="radio" aria-checked="${o[c.id] === v}" title="${esc(n)}" aria-label="${esc(n)}" data-mkset="${c.id}" data-v="${v}" style="--c:${hex}"></button>`).join('')}</div>`
      : `<div class="mk-seg" role="radiogroup" aria-label="${c.name}">${c.opts.map(([v, n]) => `<button type="button" role="radio" aria-checked="${o[c.id] === v}" data-mkset="${c.id}" data-v="${v}">${esc(n)}</button>`).join('')}</div>`)).join('');
    const sel = (id, name, opts, cur) => `<label><span>${name}</span><select data-mkfmt="${id}">${opts.map(([v, n]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const html = `<h3>${esc(T.name)}</h3>
      ${T.bg ? `<label class="check mk-over"><input type="checkbox" data-over${overScene ? ' checked' : ''}> Show over a picture${T.detail ? ', at actual size' : ''}</label>` : ''}
      <div class="mk">${controls}
        <button type="button" class="btn mk-dice" data-go="shuffle">${DICE} New variation</button>
        <div class="mk-fmt">${sel('size', 'Size', OV.SIZES.map(([w, h, n]) => [`${w}x${h}`, `${n} · ${w}×${h}`]), `${o.w}x${o.h}`)}${sel('fps', 'Frame rate', OV.RATES.map((r) => [r, `${r} fps`]), o.fps)}${sel('dur', 'Length', (T.lengths || OV.LENGTHS).map((l) => [l, `${l} s`]), o.dur)}</div>
      </div>
      ${sendButtons(have ? '' : 'Makes the file first, then ', busy || V.sending)}
      <div class="vp-acts">${busy ? `<button type="button" class="btn" data-go="stopmake">Cancel</button>` : `<button type="button" class="btn" data-go="create">${have ? 'Show the file' : 'Create file'}</button>`}</div>
      ${busy ? `<div class="mk-prog" role="progressbar" aria-valuenow="${job.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${job.pct}%"></i></div>` : ''}
      <p class="vp-hint">${busy ? `Making ${esc(OV.byId[job.o.type].name.toLowerCase())}… ${job.pct}%${job.left ? ` · ${job.left}` : ''}` : have ? 'You already made this one.' : `Up to ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : Math.max(1, Math.round(mb)) + ' MB'}. ${T.loops === false ? 'Starts and ends on black: put the middle on your cut.' : 'Loops without a jump: repeat it to make it longer.'}`}</p>
      ${T.bg ? `<div class="vp-tip">${tipFor(it, T.bg)}</div>` : '<div class="vp-tip">It covers the whole picture: use it between two shots, or lower its opacity.</div>'}
      <p class="vp-hint">Made on your computer, so it's yours: no licence and no credit.</p>`;
    if (box.dataset.html === html) return;
    const act = document.activeElement, on = act && box.contains(act) ? act.dataset.mk ? `[data-mk="${act.dataset.mk}"]` : act.dataset.mkfmt ? `[data-mkfmt="${act.dataset.mkfmt}"]` : act.dataset.go ? `[data-go="${act.dataset.go}"]` : act.dataset.mkset ? `[data-mkset="${act.dataset.mkset}"][data-v="${act.dataset.v}"]` : null : null;
    if (sliding) return; // redrawing would take the slider out of your hand
    box.innerHTML = html; box.dataset.html = html; if (on && box.querySelector(on)) box.querySelector(on).focus({ preventScroll: true });
  }
  let sliding = false;
  const changed = () => { renderMakerInfo(); playMaker(); redraw(V.sel); };
  const redraw = debounce((it) => { const el = it && nodes.get(it.id); if (el && el.sketch && !(hover && hover.el === el)) sketch(el, it); }, 400); // its tile follows
  const madeAlready = (o) => { const k = OV.key(o); return V.files.find((f) => f.made && OV.key(f.made.opts) === k) || null; };
  // Makes the file in the background. Gives its path, or null when it was cancelled or failed (and says so).
  async function makeFile(o) {
    const had = madeAlready(o); if (had) return had.path;
    if (V.job) { toast('One overlay at a time: this one starts when the other is ready.'); return null; }
    const T = OV.byId[o.type], info = OV.make(o, { w: 16, h: 16, small: true }), start = () => api.overlayStart({ width: o.w, height: o.h, num: info.num, den: info.den, bg: T.bg, opts: o, name: OV.title(o) });
    const job = V.job = { o, pct: 0, t0: performance.now() }; renderPanelInfo(); renderStatus();
    let id = null;
    try {
      id = await start(); if (!id) return null; // the website's demo
      const r = await new Promise((ok, no) => {
        const w = job.worker = new Worker('overlay-worker.js'); let line = Promise.resolve(), n = 0, attempt = 0, avcC = null;
        const then = (f) => { line = line.then(f); line.catch(no); };
        job.stop = () => { w.terminate(); no(new Error('stopped')); };
        w.onerror = (e) => no(new Error(e.message || 'the encoder didn\'t start'));
        w.onmessage = ({ data: d }) => {
          if (d.chunk) { if (d.avcC) avcC = d.avcC; then(() => api.overlayFrame(id, d.chunk, { frame: d.frame, key: d.key })); then(() => { n++; w.postMessage({ cmd: 'ack', n, attempt }); }); }
          else if (d.restart) then(async () => { await api.overlayCancel(id); id = await start(); n = 0; attempt = d.attempt; });
          else if (d.done) then(async () => ok(await api.overlayFinish(id, avcC)));
          else if (d.error) no(new Error(d.error));
          else if (d.progress) {
            const pct = Math.min(99, Math.floor(d.progress * 100)), s = (performance.now() - job.t0) / 1000, left = s > 3 && d.progress > 0.05 ? s / d.progress - s : 0;
            const text = left > 90 ? `about ${Math.round(left / 60)} min left` : left > 8 ? `about ${Math.round(left / 5) * 5} s left` : '';
            if (pct !== job.pct || text !== job.left) { job.pct = pct; job.left = text; renderPanelInfo(); renderStatus(); }
          }
        };
        w.postMessage({ cmd: 'make', opts: o });
      });
      id = null; toast(`Made “${OV.title(o)}”`, 'ok');
      await freshScan();
      return r.path;
    } catch (e) {
      if (e.message !== 'stopped') toast(`Couldn't make it: ${String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'err');
      return null;
    } finally {
      if (job.worker) job.worker.terminate(); if (id) api.overlayCancel(id);
      V.job = null; renderPanelInfo(); renderStatus();
    }
  }
  async function freshScan() { while (V.scanning) await new Promise((r) => setTimeout(r, 60)); await rescan(); }
  async function create() {
    const it = V.sel, o = makeOpts(it.type), p = await makeFile(o); if (!p) return;
    const f = V.files.find((x) => x.path === p); if (f && V.sel && V.sel.id === it.id) { select(f); render(); }
  }

  // ---------- doing things with a clip ----------
  function select(it, { scroll = false } = {}) {
    const was = V.sel; V.sel = it;
    for (const x of [was, it]) { const el = x && nodes.get(x.id); if (el && el.it) decorate(el, el.it); }
    stopHover(); renderPanel();
    const el = it && nodes.get(it.id); if (scroll && el) el.scrollIntoView({ block: 'nearest' });
  }
  function playPause() { const v = media && media.v; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); }
  function save(it) {
    if (pathOf(it)) return Promise.resolve(pathOf(it));
    const job = V.saving.get(it.id); if (job) return job.done; // already on its way: the same answer
    const j = { pct: null }; V.saving.set(it.id, j); touch(it);
    return (j.done = saveNow(it));
  }
  // ---------- GIFs and stickers: made into clips (convert-worker.js) ----------
  // How long the clip should be: one loop, or as many whole loops as it takes to fill 5, 10 or 30 seconds.
  const LOOPS = [0, 5, 10, 30], gifLen = () => (kept.gif && LOOPS.includes(+kept.gif.len) ? +kept.gif.len : 5);
  const gifFps = () => { const f = parseFloat(S.settings.fps); return OV.RATES.includes(f) ? f : 25; };
  const clipKey = (it) => (it.media === 'image' ? 'still' : `${gifLen()}|${gifFps()}`);
  const loopsFor = (sec, len) => (len ? Math.max(1, Math.ceil(len / sec - 0.05)) : 1);
  function lengthPick(it, busy) {
    const seen = new Set(), opts = [];
    for (const l of LOOPS) {
      const n = it.duration ? loopsFor(it.duration, l) : 0, name = n ? `${n === 1 ? 'One loop' : `${n} loops`} · ${fmtLen(n * it.duration)}` : l ? `About ${l} s` : 'One loop';
      const on = l === gifLen(); if (seen.has(name)) { if (on) opts[opts.length - 1][2] = true; continue; } seen.add(name); opts.push([l, name, on]);
    }
    return `<div class="mk-fmt vp-loop"><label><span>Length in your editor</span><select data-loop${busy ? ' disabled' : ''}>${opts.map(([v, n, on]) => `<option value="${v}"${on ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  }
  // Two at a time: more would only make each of them slower.
  let turning = 0; const turns = [];
  const turn = async () => { while (turning >= 2) await new Promise((r) => turns.push(r)); turning++; };
  // what: { item } online, { from } a GIF in your folders, or { file, name } one you dropped. Gives { path, url }.
  async function toClip(what, job, told = () => {}) {
    let id = null, w = null, stopped = false, fail = null;
    const { file, ...keepAs } = what, check = () => { if (stopped) throw new Error('stopped'); };
    Object.assign(job, { gif: true, pct: 0, stop() { stopped = true; if (fail) fail(new Error('stopped')); } }); told();
    await turn();
    try {
      check();
      const src = file || await api.gifRead(what.item ? { item: what.item } : { path: what.from });
      if (!src) return what.item ? api.downloadVisual(what.item) : null; // the website's demo
      check();
      const kind = sniff(src.data); if (!kind) throw new Error('This isn\'t a picture Soundbox can read.');
      if (kind === 'image/jpeg' || (kind === 'image/png' && !movingPng(src.data))) return await api.gifStill({ ...keepAs, data: src.data });
      const [num, den] = OV.nums(gifFps());
      return await new Promise((ok, no) => {
        fail = no; w = new Worker('convert-worker.js'); let info = null;
        w.onerror = (e) => no(new Error(e.message || 'the converter didn\'t start'));
        w.onmessage = ({ data: d }) => (async () => {
          if (d.info) { info = d.info; id = await api.gifStart({ ...keepAs, ...info, num, den, source: { type: kind, data: src.data } }); w.postMessage({ cmd: 'next' }); }
          else if (d.frame) { await api.overlayFrame(id, d.frame, { frame: d.at, copies: d.copies, key: true }); const pct = Math.min(99, Math.floor(d.progress * 100)); if (pct !== job.pct) { job.pct = pct; told(); } w.postMessage({ cmd: 'next' }); }
          else if (d.still) ok(await api.gifStill({ ...keepAs, data: d.still }));
          else if (d.done && info) { const x = id; id = null; ok(await api.gifFinish(x, loopsFor(info.frames * den / num, gifLen()))); }
          else if (d.error) no(new Error(d.error));
        })().catch(no);
        w.postMessage({ cmd: 'convert', data: src.data, type: kind, num, den });
      });
    } finally { if (w) w.terminate(); if (id) api.overlayCancel(id); turning--; const next = turns.shift(); if (next) next(); }
  }
  // What kind of picture it really is, from its first bytes.
  function sniff(d) {
    const b = new Uint8Array(d.buffer || d, d.byteOffset || 0, Math.min(16, d.byteLength)), t = String.fromCharCode(...b);
    return t.startsWith('GIF8') ? 'image/gif' : t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP' ? 'image/webp' : t.startsWith('\x89PNG') ? 'image/png' : t.startsWith('\xff\xd8') ? 'image/jpeg' : /^.{4}ftypavi[fs]/s.test(t) ? 'image/avif' : null;
  }
  function movingPng(d) { // an "acTL" part before the picture itself
    const b = new Uint8Array(d.buffer || d, d.byteOffset || 0, d.byteLength), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let o = 8; o + 12 <= b.length;) { const t = String.fromCharCode(...b.subarray(o + 4, o + 8)); if (t === 'acTL') return true; if (t === 'IDAT') return false; o += 12 + v.getUint32(o); }
    return false;
  }
  const saidBy = (e) => String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  // The clip for a GIF in your folders: made once, then kept with it.
  function clipOf(it) {
    const have = readyPath(it); if (have) return Promise.resolve(have);
    const busy = V.saving.get(it.id); if (busy) return busy.done;
    const j = { pct: 0 }, key = clipKey(it); V.saving.set(it.id, j);
    return (j.done = (async () => {
      try { const r = await toClip({ from: it.path, key }, j, () => touch(it)); if (!r) return null; for (const f of [it, V.byId.get(it.id)]) if (f) f.clips = [...(f.clips || []).filter((c) => c.path !== r.path), { path: r.path, key }]; return r.path; }
      catch (e) { if (e.message !== 'stopped') toast(`Couldn't make a clip from it: ${saidBy(e)}`, 'err'); return null; }
      finally { V.saving.delete(it.id); touch(it); }
    })());
  }
  // Files you drop on the window, or choose: into My GIFs, ready for your editor.
  const pickFiles = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.gif,.webp,.png,.apng,.avif,.jpg,.jpeg' });
  pickFiles.addEventListener('change', () => { const l = [...pickFiles.files]; pickFiles.value = ''; addFiles(l); });
  async function addFiles(list) {
    if (api.inDemo) { toast(api.inDemo); return; }
    const pics = list.filter((f) => /^image\//.test(f.type) || /\.(gif|webp|a?png|avif|jpe?g)$/i.test(f.name)), known = pics.map((f) => V.byId.get(api.fileOnDisk(f))).filter(Boolean);
    if (!pics.length) { toast(list.length ? 'You can drop GIFs, stickers and pictures here. For videos, add the folder they\'re in: My folders, then ＋.' : 'That\'s only a link. Save the GIF to your computer first, then drop the file here.', 'err'); return; }
    const fresh = pics.filter((f) => !V.byId.has(api.fileOnDisk(f))), made = [], bad = [];
    if (!fresh.length) { reach(known[0]); return; } // already in your folders
    if (V.adding) { toast('Still adding the last ones. Drop these again in a moment.'); return; }
    V.adding = { n: fresh.length, i: 1, pct: 0 }; renderStatus(); if (fresh.length > 1) toast(`Adding ${fresh.length} files…`);
    let done = 0;
    await Promise.all(fresh.map(async (f) => {
      const j = {}, name = f.name.replace(/\.[^.]+$/, '');
      try { const r = await toClip({ file: { data: await f.arrayBuffer() }, name }, j, () => { if (fresh.length === 1) V.adding.pct = j.pct; renderStatus(); }); if (r) made.push(r.path); }
      catch (e) { bad.push(`${f.name}: ${saidBy(e)}`); }
      done++; V.adding.i = Math.min(done + 1, fresh.length); renderStatus();
    }));
    V.adding = null; await freshScan();
    if (made.length) toast(made.length === 1 ? `Added “${(V.byId.get(made[0]) || {}).title || 'your file'}”` : `Added ${made.length} files to My GIFs`, 'ok');
    if (bad.length) toast(bad.length === 1 ? `Couldn't add ${bad[0]}` : `Couldn't add ${bad.length} of the files. ${bad[0]}`, 'err');
    const f = V.byId.get(made[0]); if (f) reach(f);
  }
  // Goes to one of your own files: where you are if it's listed there, else My folders.
  function reach(f) {
    render(); if (!V.shown.some((x) => x.id === f.id)) { V.filters = {}; show({ type: 'mine', cat: f.cats[0] || undefined }); }
    limit = Math.max(limit, V.shown.findIndex((x) => x.id === f.id) + 1); render(); select(V.byId.get(f.id) || f, { scroll: true });
  }
  const dropZone = $('#vDrop'), brings = (e) => S.tab === 'visuals' && !V.dragging && e.dataTransfer && (e.dataTransfer.types.includes('Files') || (e.dataTransfer.types.includes('text/uri-list') && !e.target.closest?.('input, textarea')));
  let over = 0;
  const dropOff = () => { over = 0; dropZone.classList.remove('on'); };
  addEventListener('dragenter', (e) => { if (brings(e)) { over++; dropZone.classList.add('on'); } });
  addEventListener('dragleave', (e) => { if (over && brings(e) && --over <= 0) dropOff(); });
  addEventListener('dragover', (e) => { if (brings(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('drop', (e) => { if (!brings(e)) return; e.preventDefault(); dropOff(); addFiles([...e.dataTransfer.files]); });
  addEventListener('pointermove', (e) => { if (!e.buttons) { V.dragging = false; if (over) dropOff(); } }); // the mouse only moves freely again when a drag is over

  // To the editor you picked: into its bin ('import'), or on the timeline ('playhead').
  async function sendTo(it, action) {
    const h = curHost(); if (V.sending) return;
    if (!h[action]) { toast(`${h.name}: ${h.note}`); return; }
    const p = await (it.kind === 'make' ? makeFile(makeOpts(it.type)) : wantsClip(it) ? clipOf(it) : save(it)); if (!p || V.sending) return;
    V.sending = true; touch(it);
    toast(action === 'playhead' ? `Placing it at ${h.short}'s playhead…` : `Sending it to ${h.short}…`);
    const r = await api.sendToHost({ host: h.id, action, files: [{ path: p, kind: it.media, duration: it.duration }], blend: action === 'playhead' ? blendFor(it) : null }).catch((e) => ({ ok: false, error: e.message }));
    V.sending = false; touch(it);
    if (r) toast(r.ok ? r.message : r.error, r.ok ? 'ok' : 'err');
  }
  function hostMenu(btn) {
    const m = $('#visHostMenu');
    if (!m.hidden) { closeHostMenu(); return; }
    const r = btn.getBoundingClientRect(), box = $('#visuals').getBoundingClientRect();
    m.style.top = `${Math.max(8, Math.min(r.bottom - box.top + 6, box.height - 300))}px`;
    loadHosts().then(() => { m.hidden = false; $$('#vPanel .host-btn').forEach((b) => b.setAttribute('aria-expanded', 'true')); }); // looks again: an editor may have been installed since
  }
  async function saveNow(it) {
    try {
      const r = it.anim ? await toClip({ item: plain(it), key: clipKey(it) }, V.saving.get(it.id), () => touch(it)) : await api.downloadVisual(plain(it));
      if (!r) return null;
      for (const x of [it, ...V.on.items, ...V.favs.values(), ...((V.pack && V.pack.items) || [])]) if (x.id === it.id) { x.localPath = r.path; x.localUrl = r.url; }
      if (V.view.type === 'results' || V.view.type === 'pack') V.on.savedHere.add(r.path);
      toast(`Saved “${it.title}” · ${it.license}`, 'ok');
      rescan();
      return r.path;
    } catch (e) { if (e.message === 'stopped') return null; toast(`Couldn't save it: ${String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'err'); return null; }
    finally { V.saving.delete(it.id); touch(it); }
  }
  const plain = (it) => JSON.parse(JSON.stringify(it));
  function touch(it) { const el = nodes.get(it.id); if (el && el.it) decorate(el, el.it); if (V.sel && V.sel.id === it.id) renderPanelInfo(); }
  api.on('visuals:progress', (p) => { const j = V.saving.get(p.id); if (!j) return; const pct = p.total ? Math.min(99, Math.floor(p.got / p.total * 100)) : null; if (pct !== j.pct) { j.pct = pct; const it = V.on.items.find((x) => x.id === p.id) || V.favs.get(p.id) || { id: p.id }; touch(it); } });
  api.on('visuals:changed', () => { if (V.scanned) rescan(); });
  const setFavs = (list) => { V.favs = new Map((list || []).map((i) => [i.id, i])); };
  async function fav(it) { setFavs(await api.toggleVisualFav(plain(it))); renderSide(); if (V.view.type === 'fav') render(); touch(it); }
  async function reveal(it) { let p = pathOf(it); if (!p) p = await save(it); if (p && !(await api.reveal(p))) toast('That file is no longer there. It may have been moved or deleted.', 'err'); }
  async function openPack(it) {
    const back = { view: V.view, top: $('#vScroll').scrollTop }, id = it.pack.id;
    V.pack = { title: it.title, items: null, id, back }; V.view = { type: 'pack' }; limit = PAGE; $('#vScroll').scrollTop = 0; renderSide(); render();
    const r = (await api.visualPack(id).catch((e) => ({ items: [], error: e.message }))) || { items: [] };
    if (!V.pack || V.pack.id !== id) return;
    Object.assign(V.pack, r); render();
  }
  // Managing your own files, as in the audio browser: rename, tags, and a category of your choice.
  function rename(it) {
    const el = it && it.kind === 'local' && nodes.get(it.id); if (!el || !el.isConnected) return;
    inlineEdit(el.querySelector('.vt-name'), it.title, { scroller: '#vScroll', width: 220, title: `Rename the file (the .${it.ext} stays). Enter to save, Esc to cancel.`, onCommit: async (name) => {
      if (V.sel && V.sel.id === it.id) select(null); stopHover(); // let go of the file (Windows won't rename an open one)
      const r = (await api.renameVisual(it.path, name.trim()).catch((e) => ({ error: e.message }))) || { error: 'That didn\'t work.' };
      if (r.error) { toast(r.error, 'err'); return; }
      if (r.favorites) setFavs(r.favorites);
      if (V.on.savedHere.delete(it.path)) V.on.savedHere.add(r.path);
      for (const x of V.on.items) if (x.localPath === it.path) x.localPath = r.path;
      await rescan(); const f = V.files.find((x) => x.path === r.path); if (f) select(f, { scroll: true });
      toast(`Renamed to ${baseName(r.path)}`, 'ok');
    } });
  }
  function tag(it) {
    const el = it && it.kind === 'local' && nodes.get(it.id); if (!el || !el.isConnected) return;
    inlineEdit(el.querySelector('.vt-meta'), it.utags.join(', '), { scroller: '#vScroll', width: 260, placeholder: 'Tags, separated by commas (e.g. intro, warm)', title: 'Enter to save, Esc to cancel', onCommit: async (text) => {
      S.tags = await api.setTags({ [it.path]: text.split(',').map((x) => x.trim()).filter(Boolean) });
      for (const f of V.files) f.utags = S.tags[f.path] || [];
      if (V.view.tag && !V.files.some((f) => f.utags.includes(V.view.tag))) V.view = { type: 'mine' };
      renderSide(); render();
    } });
  }
  const catMenu = (it) => [{ id: 'cat:auto', label: `Automatic (${(it.autoCats || []).map((id) => cat(id).name).join(', ') || 'no category'})`, checked: !it.catSet }, { type: 'separator' }, ...V.cats.map((c) => ({ id: `cat:${c.id}`, label: c.name, checked: it.catSet && it.cats[0] === c.id }))];
  async function setCat(it, id) {
    await api.setVisualCats({ [it.path]: id === 'auto' ? null : id }); await rescan();
    toast(id === 'auto' ? `“${it.title}” sorted automatically again` : `Moved “${it.title}” to ${cat(id).name}`, 'ok');
  }
  function drag(it, e) {
    e.preventDefault();
    if (it.kind === 'make') {
      const o = makeOpts(it.type), f = madeAlready(o); if (f) { V.dragging = true; api.startDrag([f.path]); return; }
      if (!V.job) toast(`Making “${it.title}”… drag again when it says Made.`); makeFile(o); return;
    }
    const p = readyPath(it);
    if (p) { V.dragging = true; api.startDrag([p]); return; }
    if (wantsClip(it)) { toast(`Making a clip from “${it.title}”… drag again when it's ready.`); clipOf(it).then((x) => x && toast(`“${it.title}” is ready to drag`, 'ok')); return; }
    toast(`Saving “${it.title}”… drag again when it says Saved.`); save(it);
  }

  // ---------- playing a tile under the mouse ----------
  // The clips near the mouse are made ready in the background, and the last ones are kept: they start right away.
  let hover = null, mouse = null, warmT = 0;
  const players = new Map(), pics = new Map(); // clip id → its player / its moving picture, the last used last
  const ROOM = 8, SAME = 4;                    // players at a time, and from one file server (it allows six connections)
  const clipUrl = (it) => (it.kind === 'local' ? it.url : it.localUrl || it.hoverUrl || it.previewUrl);
  const online = (it) => /^https:/.test(clipUrl(it) || '');
  const hostOf = (it) => { try { return new URL(clipUrl(it)).host; } catch { return ''; } };
  const layer = (el, x) => { x.className = 'vt-vid'; el.querySelector('.vt-pic').insertBefore(x, el.querySelector('.vt-bg')); }; // under the buttons and labels
  const started = () => { if (hover && hover.v && hover.v.readyState >= 2 && !hover.v.seeking) hover.el.classList.add('playing'); };
  function drop(id) { const v = players.get(id); if (!v) return; players.delete(id); v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }
  function player(it, near) {
    let v = players.get(it.id); if (v) { players.delete(it.id); players.set(it.id, v); return v; }
    const host = hostOf(it), spare = (same) => [...players].find(([id, x]) => !(hover && hover.v === x) && !(near && near.has(id)) && (!same || x.host === host));
    while (players.size >= ROOM && spare()) drop(spare()[0]);
    while ([...players.values()].filter((x) => x.host === host).length >= SAME && spare(true)) drop(spare(true)[0]);
    v = document.createElement('video'); v.host = host; v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
    const at = it.duration > 40 ? `#t=${(it.duration * 0.2).toFixed(1)}` : ''; // long clips often start on a title or black
    v.addEventListener('loadedmetadata', () => { learn(it, v); if (!at && v.duration > 40) v.currentTime = v.duration * 0.2; });
    for (const k of ['loadeddata', 'seeked', 'playing']) v.addEventListener(k, started);
    v.addEventListener('loadeddata', () => warm(60)); v.addEventListener('playing', () => warm(60));
    v.addEventListener('error', () => {
      if (players.get(it.id) !== v) return;
      if (it.hoverAlt && !v.again) { v.again = true; v.src = it.hoverAlt + at; if (hover && hover.v === v) v.play().catch(() => {}); return; } // it moved to another file server
      if (hover && hover.v === v) stopHover(); drop(it.id); dead.add(it.id);
    });
    players.set(it.id, v); v.src = clipUrl(it) + at;
    return v;
  }
  const dead = new Set(); // clips that don't play aren't made ready again
  function picOf(it) {
    let p = pics.get(it.id); if (p) return p;
    p = moving(it, 'hover').then((m) => loaded(m.url).finally(m.free)); p.catch(() => pics.delete(it.id));
    if (online(it)) { pics.set(it.id, p); if (pics.size > 16) pics.delete(pics.keys().next().value); }
    return p;
  }
  function stopHover() {
    if (!hover) return; const h = hover; hover = null;
    clearTimeout(h.t); if (h.stop) h.stop(); h.el.classList.remove('playing');
    if (h.v) { h.v.pause(); h.v.remove(); if (!online(h.it)) drop(h.it.id); } // a file on your disk is let go of
  }
  function startHover(el) {
    if (hover && hover.el === el) return;
    stopHover();
    const it = el.it; if (!it) return;
    const h = { el, it, v: null }, wait = (ms, f) => { hover = h; h.t = setTimeout(f, ms); };
    if (it.kind === 'make') { wait(140, () => { h.stop = animate(el.sketch, el.sketchOf); }); return; }
    if (it.media === 'image') return;
    if (isGif(it)) {
      wait(60, async () => { const i = await picOf(it).catch(() => null); if (hover !== h || !i) return; layer(el, i); el.classList.add('playing'); h.stop = () => i.remove(); warm(60); });
      return;
    }
    if (it.kind === 'local' && !PLAYS.has(it.ext)) return;
    wait(players.has(it.id) ? 30 : 70, () => {
      dead.delete(it.id); const p = players.get(it.id); if (!p || p.readyState < 2) for (const [id, x] of [...players]) if (x !== p && x.readyState < 2) drop(id); // this one first
      const v = h.v = player(it); layer(el, v); v.play().catch(() => {}); started();
    }); // a moment, so crossing the page doesn't start every clip on the way
  }
  // Nearest to the mouse first, two at a time (with three, Chromium runs out of threads and each takes a second), and never while the one you point at is still loading.
  function warm(ms = 300) { clearTimeout(warmT); warmT = setTimeout(warmNow, ms); }
  function warmNow() {
    if (S.tab !== 'visuals' || document.hidden || (hover && hover.v && hover.v.readyState < 3)) return;
    const box = $('#vScroll').getBoundingClientRect(), c = mouse || { x: box.left, y: box.top }, near = new Map(), same = {};
    const list = [...document.querySelectorAll('#vBody .vt')].filter((el) => el.it && el.it.kind === 'online' && el.it.media !== 'image' && online(el.it) && !dead.has(el.it.id))
      .map((el) => { const r = el.getBoundingClientRect(); return { it: el.it, r, d: Math.hypot(Math.max(r.left - c.x, 0, c.x - r.right), Math.max(r.top - c.y, 0, c.y - r.bottom)) }; })
      .filter(({ r }) => r.width && r.bottom > box.top && r.top < box.bottom).sort((a, b) => a.d - b.d);
    for (const { it } of list) { const k = hostOf(it); if (near.size < ROOM - 1 && (isGif(it) || (same[k] = (same[k] || 0) + 1) < SAME)) near.set(it.id, it); }
    let busy = [...players.values()].filter((v) => v.readyState < 2).length;
    for (const it of near.values()) {
      if (isGif(it)) { picOf(it).catch(() => {}); continue; }
      if (players.has(it.id)) continue; if (busy >= 2) return;
      player(it, near); busy++;
    }
  }
  function rest() { clearTimeout(warmT); stopHover(); for (const id of [...players.keys()]) drop(id); pics.clear(); } // away from Visuals: nothing loads

  // ---------- events ----------
  const sc = $('#vScroll');
  const tileAt = (e) => { const el = e.target.closest('.vt'); return el && el.it ? el : null; };
  sc.addEventListener('mouseover', (e) => { const el = tileAt(e); if (el) startHover(el); else if (hover && !e.target.closest('.vt')) stopHover(); });
  sc.addEventListener('mouseleave', () => { mouse = null; stopHover(); });
  sc.addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  sc.addEventListener('scroll', () => { requestAnimationFrame(checkTail); warm(); }, { passive: true });
  sc.addEventListener('dragstart', (e) => { const el = tileAt(e); if (el) drag(el.it, e); });
  sc.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    const c = e.target.closest('.vc'); if (c) { openCat(c.dataset.cat); return; }
    const el = tileAt(e); if (!el) return;
    const a = e.target.closest('[data-act]');
    if (a) { if (a.dataset.act === 'fav') fav(el.it); else if (pathOf(el.it)) reveal(el.it); else save(el.it); return; }
    if (V.sel && V.sel.id === el.it.id) playPause(); else select(el.it);
  });
  sc.addEventListener('contextmenu', async (e) => {
    const el = tileAt(e); if (!el) return; e.preventDefault();
    const it = el.it, have = !!pathOf(it), on = it.kind === 'online'; select(it); if (it.kind === 'make') return;
    const act = await api.popupMenu([
      { id: 'reveal', label: have ? REVEAL_LABEL : `Save and ${REVEAL_LABEL.toLowerCase()}` },
      ...(on ? [{ id: 'save', label: have ? 'Saved' : 'Save to downloads', enabled: !have }] : []),
      { id: 'fav', label: isFav(it) ? 'Remove from favorites' : 'Add to favorites' },
      ...(on ? [] : [{ label: 'Category', submenu: catMenu(it) }, { id: 'rename', label: 'Rename…' }, { id: 'tags', label: 'Edit tags…' }]),
      { type: 'separator' },
      ...(curHost().import ? [{ id: 'import', label: curHost().id === 'resolve' ? 'Import to Media Pool' : `Import to ${curHost().short}` }] : []),
      ...(curHost().playhead ? [{ id: 'playhead', label: `Place at ${curHost().short} playhead` }] : []),
      ...(it.pack ? [{ type: 'separator' }, { id: 'pack', label: `Show all ${it.pack.count} clips in this pack` }] : []),
      ...(on ? [{ type: 'separator' }, { id: 'credit', label: 'Copy credit line' }, { id: 'page', label: 'Open source page', enabled: !!it.pageUrl }] : []),
    ]);
    if (act && act.startsWith('cat:')) setCat(it, act.slice(4)); else if (act) go(act);
  });
  const panel = $('#vPanel');
  panel.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mkset]'); if (m) { setMake(V.sel.type, { [m.dataset.mkset]: m.dataset.v }); changed(); return; }
    const g = e.target.closest('[data-go]'); if (!g) return;
    if (g.dataset.go === 'host') { e.stopPropagation(); hostMenu(g); } else go(g.dataset.go);
  });
  panel.addEventListener('scroll', () => closeHostMenu(), { passive: true });
  panel.addEventListener('input', (e) => {
    const k = e.target.dataset.mk; if (!k) return;
    sliding = true; e.target.style.setProperty('--p', `${e.target.value}%`); setMake(V.sel.type, { [k]: +e.target.value }); playMaker();
  });
  panel.addEventListener('change', (e) => {
    const t = e.target, it = V.sel;
    if (t.matches('[data-loop]')) { kept.gif = { len: +t.value }; keep(); renderPanelInfo(); return; }
    if (!it || it.kind !== 'make') return;
    if (t.dataset.mk) { sliding = false; changed(); }
    if (t.dataset.mkfmt) { const v = t.value; setMake(it.type, t.dataset.mkfmt === 'size' ? { w: +v.split('x')[0], h: +v.split('x')[1] } : { [t.dataset.mkfmt]: +v }); changed(); }
    if (t.matches('[data-over]')) { overScene = t.checked; renderMakerInfo(); if (calm()) playMaker(); }
  });
  panel.addEventListener('pointerup', () => { sliding = false; });
  panel.addEventListener('input', (e) => { if (e.target.matches('.vp-bar input') && media && media.v && isFinite(media.v.duration)) { dragging = true; media.v.currentTime = e.target.value * media.v.duration; tick(); } });
  panel.addEventListener('change', async (e) => { dragging = false; if (e.target.matches('[data-blend]')) S.settings = await api.setSettings({ visualBlend: e.target.checked }); });
  panel.addEventListener('dragstart', (e) => { if (V.sel && e.target.closest('.vp-stage')) drag(V.sel, e); });
  panel.addEventListener('mousedown', (e) => { const st = e.target.closest('.vp-stage'); if (st) st.draggable = true; });
  function go(a) {
    const it = V.sel;
    ({
      close: () => select(null), play: playPause, mute: () => { if (media && media.v) { media.v.muted = !media.v.muted; V.muted = media.v.muted; tick(); } },
      save: () => save(it), import: () => sendTo(it, 'import'), playhead: () => sendTo(it, 'playhead'), reveal: () => reveal(it), fav: () => fav(it), pack: () => openPack(it), credit: () => copyCredit(it), page: () => api.openUrl(it.pageUrl),
      settings: () => openSettings({ tab: 'sources' }), clear: () => setFilter('all'), retry: () => search(), more: () => { V.on.dry = 0; loadMore(); },
      addgifs: () => pickFiles.click(), stopgif: () => { const j = V.saving.get(it.id); if (j && j.stop) j.stop(); },
      make: () => show({ type: 'make' }), create, stopmake: () => V.job && V.job.stop && V.job.stop(), shuffle: () => { setMake(it.type, { seed: 1 + Math.floor(Math.random() * 999999) }); changed(); },
      remake: () => { const o = OV.clean(it.made.opts); if (!o) return; setMake(o.type, o); select(MAKE.find((x) => x.type === o.type)); },
      alllocal: () => { V.allLocal = !V.allLocal; if (!V.allLocal) $('#vScroll').scrollTop = 0; render(); }, addfolder: () => $('#vAddFolder').click(),
      online: () => { const { cat: c } = V.view, q = V.query; openCat(c || null, q); }, rename: () => rename(it), tags: () => tag(it), everywhere: () => setFilter('source', null),
      back: () => { const b = V.pack.back; V.view = b.view; V.pack = null; renderSide(); render(); $('#vScroll').scrollTop = b.top; },
    })[a]?.();
  }
  $('#visSide').addEventListener('click', async (e) => {
    const nav = e.target.closest('#vHome, #vMake, #vFav, #vSaved, #vMine');
    if (e.target.closest('#vOpenDir')) { const err = await api.openDownloads('Visuals'); if (err) toast(`Couldn't open the folder: ${err}`, 'err'); return; }
    if (e.target.closest('[data-go="settings"]')) { openSettings({ tab: 'sources' }); return; }
    if (nav) { if (nav.id === 'vHome') browse(); else show({ type: { vMake: 'make', vFav: 'fav', vSaved: 'saved', vMine: 'mine' }[nav.id] }); return; }
    const tg = e.target.closest('.nav-item[data-tag]'); if (tg) { show({ type: 'mine', tag: tg.dataset.tag }); return; }
    const c = e.target.closest('.nav-item[data-cat]'); if (c) { if (ownPage()) show({ type: 'mine', cat: c.dataset.cat }); else openCat(c.dataset.cat); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { V.folders = (await api.removeVisualFolder(rm.dataset.rm)) || []; if (V.view.root === rm.dataset.rm) V.view = { type: 'mine' }; rescan(); return; }
    const n = e.target.closest('.tnode'); if (!n) return;
    const key = `${n.dataset.root}|${n.dataset.rel}`;
    if (e.target.closest('[data-tw], .tnt')) V.expanded.has(key) ? V.expanded.delete(key) : V.expanded.add(key);
    if (e.target.closest('[data-tw]')) { renderTree(); return; }
    show({ type: 'folder', root: n.dataset.root, rel: n.dataset.rel });
  });
  $('#vAddFolder').addEventListener('click', async () => { const n = V.folders.length; V.folders = (await api.addVisualFolder()) || V.folders; for (const f of V.folders) V.expanded.add(f + '|'); if (V.folders.length !== n) { show({ type: 'folder', root: V.folders[V.folders.length - 1], rel: '' }); await rescan(false); } });
  $('#vRescan').addEventListener('click', () => rescan(false).then(() => toast(`${V.files.length.toLocaleString()} clips and images`, 'ok')));

  // Every page has its own, empty search box; inside My folders your search goes along. The search you
  // leave on Browse is kept, so coming back shows it again.
  function show(view) {
    const was = V.view, back = was.type === 'pack' && V.pack ? V.pack.back.view : was;
    debounceSearch.cancel(); typing.cancel();
    if (back.type === 'results') V.left = { cat: V.cat, query: V.query, key: V.on.loading ? null : V.on.key, top: $('#vScroll').scrollTop }; else if (back.type === 'home') V.left = null;
    if (!(ownPage(was) && ownPage(view))) V.query = '';
    V.on.seq++; V.on.loading = false; V.view = view; V.cat = null; V.pack = null; V.sel = null; limit = PAGE;
    if (view.type === 'home') { V.on.items = []; V.on.key = null; V.left = null; }
    $('#vScroll').scrollTop = 0; syncBox(); renderSide(); render();
  }
  const onBrowse = () => ['home', 'results', 'pack'].includes(V.view.type);
  function browse() { // the Browse button: back to the search you left; pressed while you're there, the start page
    const l = V.left; if (onBrowse() || !l) { show({ type: 'home' }); return; }
    V.left = null; V.cat = l.cat; V.query = l.query; V.sel = null; V.view = { type: 'results' }; syncBox();
    if (l.key && l.key === searchKey()) { renderSide(); render(); $('#vScroll').scrollTop = l.top; } else search();
  }
  function openCat(id, q = '') { V.cat = id; V.query = q; V.sel = null; limit = PAGE; $('#vScroll').scrollTop = 0; V.view = { type: 'results' }; syncBox(); search(); }
  function syncBox() {
    const q = $('#q'), c = V.cat && cat(V.cat), t = V.view.type;
    q.value = V.query;
    q.placeholder = c ? `Narrow down ${c.name.replace(/\b[A-Z][a-z]+\b/g, (x) => x.toLowerCase())}… (optional)` : t === 'fav' ? 'Search your favorites…' : t === 'saved' ? 'Search your downloads…' : t === 'mine' ? 'Search your folders…' : t === 'make' ? 'Search these overlays…' : t === 'folder' ? 'Search this folder…' : t === 'pack' ? 'Search this pack…' : 'Search your folders and online…';
    $('#catChip').hidden = !c; $('#catChip').textContent = c ? c.name : ''; document.body.classList.toggle('has-cat', !!c);
  }
  const inPlace = () => ['fav', 'saved', 'mine', 'folder', 'pack', 'make'].includes(V.view.type); // the box filters what's on screen

  // Arrow keys walk over the tiles as they lie on screen.
  function move(dx, dy) {
    const L = V.shown.slice(0, limit); if (!L.length) return;
    const i = V.sel ? L.findIndex((x) => x.id === V.sel.id) : -1;
    if (i < 0) { select(L[0], { scroll: true }); return; }
    let j = i + dx;
    if (dy) {
      const r = nodes.get(L[i].id).getBoundingClientRect(); let best = null;
      for (let k = i + dy; k >= 0 && k < L.length; k += dy) {
        const q = nodes.get(L[k].id).getBoundingClientRect(); if ((q.top - r.top) * dy < 8) continue;
        if (best && Math.abs(q.top - best.top) > 8) break;
        const d = Math.abs(q.left - r.left); if (!best || d < best.d) best = { d, k, top: q.top };
      }
      j = best ? best.k : i;
    }
    if (L[j] && j !== i) select(L[j], { scroll: true });
  }

  window.Visuals = {
    // The browser was opened: the first time, read the folders and draw the start page.
    async open() {
      syncBox();
      if (!V.ready) V.ready = (async () => {
        const c = (await api.getVisuals()) || {};
        V.cats = c.categories || []; V.folders = c.folders || []; V.dir = c.dir || ''; setFavs(c.favorites);
        V.commercial = !!S.settings.commercialDefault;
        V.folders.forEach((f) => V.expanded.add(f + '|'));
        rescan(false);
      })();
      await V.ready;
      if (S.tab !== 'visuals') return;
      renderSide(); render(); syncBox(); playMaker();
    },
    close() { rest(); if (media && media.v) media.v.pause(); if (media && media.stop) media.stop(); },
    browse, mine() { if (!ownPage()) show({ type: 'mine' }); }, sidebar() { if (V.ready && S.tab === 'visuals') renderSide(); },
    input(v) { V.query = v; if (inPlace()) { limit = PAGE; renderSoon(); } else { typing(); debounceSearch(); } },
    enter(v) { V.query = v; if (inPlace()) render(); else { limit = PAGE; $('#vScroll').scrollTop = 0; search(); } },
    clearCat() { V.cat = null; syncBox(); search(); },
    focus() { $('#vScroll').focus(); move(0, 0); },
    escape() { if (!$('#visHostMenu').hidden) { closeHostMenu(); return; } if (V.sel) { select(null); return; } if (V.view.type === 'pack') go('back'); },
    key(act) {
      const it = V.sel;
      ({ playPause, restart: () => { if (media && media.v) { media.v.currentTime = 0; media.v.play().catch(() => {}); } }, back: () => move(-1, 0), forward: () => move(1, 0), prev: () => move(0, -1), next: () => move(0, 1),
        fav: () => it && it.kind !== 'make' && fav(it), download: () => it && (it.kind === 'make' ? create() : it.kind === 'online' && save(it)), import: () => it && sendTo(it, 'import'), playhead: () => it && sendTo(it, 'playhead'), rename: () => rename(it), tags: () => tag(it) })[act]?.();
    },
    hostChanged() { if (V.sel) renderPanelInfo(); },
    settingsChanged({ commercial, folder } = {}) {
      if (!V.ready) return;
      if (commercial) V.commercial = !!S.settings.commercialDefault;
      if (folder) rescan();
      if (S.tab !== 'visuals') return;
      renderSide(); if (searching()) search(); else render();
    },
    state: V,
  };
})();
