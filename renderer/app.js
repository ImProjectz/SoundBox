/* Soundbox — renderer */
'use strict';
/* global api — exposed by preload via contextBridge */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const ROW_H = 44, HEAD_H = 34; // a sound, and a heading between them ("In your folders", "Online")
const OWN_FIRST = 6;            // Browse: how many of your own sounds come first, before "Show all"

const SOURCES = [
  // The libraries themselves. Freesound and Jamendo are searched directly with your key, and
  // through Openverse without one; Wikimedia Commons always through Openverse.
  { id: 'freesound', name: 'Freesound', desc: '600k+ sound effects', key: 'freesoundKey', viaOpenverse: true },
  { id: 'jamendo', name: 'Jamendo', desc: 'Royalty-free CC music', key: 'jamendoClientId', viaOpenverse: true },
  { id: 'wikimedia', name: 'Wikimedia Commons', desc: 'Recordings from Wikipedia’s media library — no key', key: null, viaOpenverse: true, always: true },
  { id: 'internetarchive', name: 'Internet Archive', desc: 'Field recordings, effects, music — no key', key: null },
  { id: 'nasa', name: 'NASA', desc: 'Public-domain mission audio — no key', key: null },
  { id: 'europeana', name: 'Europeana', desc: 'Cultural-heritage sound archives', key: 'europeanaKey' },
  { id: 'xenocanto', name: 'xeno-canto', desc: 'Wildlife recordings (mostly non-commercial)', key: 'xenocantoKey' },
];

const S = {
  tab: 'online',             // the page: 'online' (Browse: your folders and online together), 'library' (My folders, Favorites, Downloaded) or 'visuals'
  settings: {},
  platform: 'darwin',
  sep: '/',
  folders: [],
  favorites: new Set(),
  onlineFavs: new Map(),     // id → saved online result
  files: [],
  byPath: new Map(),
  view: { type: 'all' },
  query: '',
  sort: { key: 'name', dir: 1 },
  list: [],
  sel: new Set(),
  cursor: -1,
  anchor: -1,
  expanded: new Set(),
  scanning: null,
  categories: [],
  classify: null,
  libKind: 'all',            // My folders, Favorites, Downloaded: 'all', 'sound_effect' or 'music'
  downloadInfo: {},
  tags: {},                  // path → your own tags
  catOverride: {},           // path → a category you picked yourself (right-click → Category)
  favFilters: {},            // Favorites: where / cat / length / tag
  heads: [],                 // headings in the list: { at: the row it stands above, html }
  own: { list: [], others: 0 }, // Browse: your own sounds that fit the search (others: only in the other kind)
  online: { sources: 'all', mine: true, allOwn: false, savedHere: new Set(), category: 'sound_effect', commercial: false, filters: {}, cat: null, query: '', items: [], page: 1, hasMore: false, loading: false, error: null, total: 0, seq: 0 },
  current: null,
  downloading: new Set(),
};

// ---------- utils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fmtDur(s) { // one format for every length so the column lines up: 0:03.2, 1:35
  if (!s || !isFinite(s)) return '—';
  if (s < 60) return `0:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}
function fmtTime(s) {
  if (!isFinite(s)) s = 0;
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(s < 60 ? 1 : 0)}`.replace(/\.0$/, '');
}
function fmtSize(b) {
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
  return (b / 1024 / 1024).toFixed(1) + ' MB';
}
let toastT;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast ' + kind;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), kind === 'err' ? 6500 : 2600);
}
// Show or hide a menu, popover or overlay. Opened or closed from the keyboard it switches at once;
// with the mouse it animates (see "motion" in styles.css).
function showEl(el, show, instant = false) {
  el.classList.toggle('instant', !!instant);
  el.hidden = !show;
  if (instant && show) { getComputedStyle(el).opacity; el.classList.remove('instant'); } // style applied without animation; closing it later with the mouse animates again
}
function debounce(fn, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); return d; }

// ---------- keyboard shortcuts (Settings → Shortcuts) ----------
// A shortcut is its modifiers and key separated by spaces: "Space", "Shift ArrowLeft", "Mod 1"
// (Mod is ⌘ on a Mac and Ctrl elsewhere). An empty string means the action has no key.
const IS_MAC = navigator.platform.startsWith('Mac');
const KEY_ACTIONS = [
  { group: 'Playback', items: [
    ['playPause', 'Play / pause', 'Space'], ['restart', 'Play from the start', 'Enter'],
    ['back', 'Back a small step', 'ArrowLeft'], ['forward', 'Forward a small step', 'ArrowRight'],
    ['backBig', 'Back a big step', 'Shift ArrowLeft'], ['forwardBig', 'Forward a big step', 'Shift ArrowRight'],
    ['volDown', 'Volume down', '-'], ['volUp', 'Volume up', '='], ['loop', 'Loop on / off', 'L'],
  ] },
  { group: 'Browsing', items: [
    ['prev', 'Previous sound', 'ArrowUp'], ['next', 'Next sound', 'ArrowDown'], ['search', 'Search', '/'],
    ['fav', 'Favorite', 'F'], ['download', 'Save an online sound', 'D'], ['shortcuts', 'Show the shortcuts', '?'],
  ] },
  { group: 'Your own files', items: [['rename', 'Rename', 'F2'], ['tags', 'Tags', 'T']] },
  { group: 'Your editor', items: [['import', 'Import', 'I'], ['playhead', 'Place at the playhead', 'P']] },
  { group: 'Window', items: [
    ['sidebar', 'Collapse / expand the sidebar', 'Mod \\'], ['library', 'My folders', 'Mod 1'], ['online', 'Browse', 'Mod 2'], ['visuals', 'Switch between Audio and Visuals', 'Mod 3'], ['settings', 'Settings', 'Mod ,'],
  ] },
];
const DEFAULT_KEYS = Object.fromEntries(KEY_ACTIONS.flatMap((g) => g.items.map(([id, , k]) => [id, k])));
const KEY_NAMES = Object.fromEntries(KEY_ACTIONS.flatMap((g) => g.items.map(([id, name]) => [id, name])));
let KEYS = { ...DEFAULT_KEYS }, KEY_BY_COMBO = new Map();
function loadKeys() {
  const saved = (S.settings && S.settings.shortcuts) || {};
  KEYS = { ...DEFAULT_KEYS };
  for (const [a, c] of Object.entries(saved)) if (a in DEFAULT_KEYS && typeof c === 'string') KEYS[a] = c;
  // An action added in an update can't take a key you already gave to something else.
  const yours = new Set(Object.values(saved).filter(Boolean));
  for (const a of Object.keys(KEYS)) if (!(a in saved) && yours.has(KEYS[a])) KEYS[a] = '';
  KEY_BY_COMBO = new Map(Object.entries(KEYS).filter(([, c]) => c).map(([a, c]) => [c, a]));
}
// The key that was pressed, as a shortcut. Shift counts for letters and named keys; for symbols it is
// already in the character ("?" is Shift + / on many keyboards). On a Mac, Option changes the
// character, so the physical letter is used then.
const MOD_ONLY = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'Dead', 'Unidentified', 'Process', 'Compose']);
function comboFromEvent(e) {
  let k = e.key;
  if (!k || MOD_ONLY.has(k)) return null;
  if (k === ' ' || k === 'Spacebar') k = 'Space';
  if (e.altKey && /^(Key[A-Z]|Digit[0-9])$/.test(e.code || '')) k = e.code.replace(/^(Key|Digit)/, '');
  if (k.length === 1) k = k.toUpperCase();
  const named = k.length > 1 || /^[A-Z]$/.test(k);
  return [(IS_MAC ? e.metaKey : e.ctrlKey) && 'Mod', IS_MAC && e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && named && 'Shift', k].filter(Boolean).join(' ');
}
const KEY_GLYPHS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', PageUp: 'Page Up', PageDown: 'Page Down', Backspace: IS_MAC ? '⌫' : 'Backspace', Delete: IS_MAC ? '⌦' : 'Delete' };
function keyLabel(combo) {
  if (!combo) return '';
  const parts = combo.split(' '), k = parts.pop(), key = KEY_GLYPHS[k] || k;
  if (IS_MAC) return ['Ctrl', 'Alt', 'Shift', 'Mod'].filter((m) => parts.includes(m)).map((m) => ({ Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' })[m]).join('') + key;
  return [...['Mod', 'Alt', 'Shift'].filter((m) => parts.includes(m)).map((m) => ({ Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' })[m]), key].join('+');
}
const kh = (a) => (KEYS[a] ? ` (${keyLabel(KEYS[a])})` : ''); // " (F)" after a button's name, or nothing
const kbd = (a) => (KEYS[a] ? `<kbd>${esc(keyLabel(KEYS[a]))}</kbd>` : '');
// Keys that can't be given to an action, and why.
function reservedWhy(combo, keys) {
  const why = {
    Escape: 'it stops playback and closes panels', Tab: 'it moves between buttons', 'Shift Tab': 'it moves between buttons',
    'Mod A': 'it selects every sound', 'Mod F': 'it also opens search', 'Mod C': 'it copies', 'Mod V': 'it pastes', 'Mod X': 'it cuts', 'Mod Z': 'it undoes', 'Mod Shift Z': 'it redoes',
    'Mod Q': 'it quits', 'Mod W': 'it closes the window', 'Mod H': 'it hides the window', 'Mod M': 'it minimises the window', 'Mod R': 'it reloads the window', 'Mod Shift R': 'it reloads the window',
    'Mod 0': 'it resets the zoom', 'Mod =': 'it zooms in', 'Mod +': 'it zooms in', 'Mod -': 'it zooms out', 'Mod Alt I': 'it opens the developer tools', 'Mod Shift I': 'it opens the developer tools',
    PageUp: 'it moves through the list', PageDown: 'it moves through the list', Home: 'it moves through the list', End: 'it moves through the list', F11: 'it switches full screen',
  }[combo];
  if (why) return why;
  if ((keys.next && combo === 'Shift ' + keys.next) || (keys.prev && combo === 'Shift ' + keys.prev)) return 'with Shift, the next / previous sound keys extend the selection';
  return null;
}
const clampNum = (v, lo, hi, dflt) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const stepSmall = () => clampNum(S.settings.nudge, 0.05, 60, 1);
const stepBig = () => clampNum(S.settings.nudgeBig, 0.1, 300, 5);
const fmtStep = (sec) => `${+(+sec).toFixed(2)} s`;
function licClass(it) {
  if (!it.flags) return 'key';
  if (!it.flags.commercial) return 'nc';
  if (it.license === 'CC0' || it.license === 'Public Domain' || it.license === 'Pixabay License') return 'ok';
  if (it.flags.noDerivs) return 'warn';
  return 'by';
}

// ---------- categories ----------
const catById = (id) => S.categories.find((c) => c.id === id);

function buildCatRx() { S.classify = SBClassify.make(S.categories); }
const isMusicCat = (id) => { const c = catById(id); return !!c && c.kind === 'music'; };

// Each category gets one of Resolve's clip colours, the way editors colour-code a timeline.
const CAT_COLORS = {
  whoosh: '#1fa5a0', impact: '#e8731a', riser: '#d9ab1c', drop: '#3f74c9', transition: '#9a63c9', braam: '#a8673d',
  pad: '#c4609f', ambience: '#7d9a2f', glitch: '#e27fbd', ui: '#4e9ee2', sting: '#efa547', foley: '#b8a07c',
  nature: '#4fa26b', crowd: '#c99a6a', tech: '#8e6c4c',
  meme: '#e9c21b', animals: '#2f8f6f', human: '#d4826b', vehicles: '#6b7f99', weapons: '#b5473a', explosion: '#e0533f', scifi: '#33b5c9',
  'm-cinematic': '#3a5fae', 'm-dark': '#6a58a8', 'm-emotional': '#c9708a', 'm-upbeat': '#efa547', 'm-chill': '#7a8fd6',
  'm-ambient': '#5c9ea8', 'm-electronic': '#b45ad1', 'm-acoustic': '#b8834f', 'm-rock': '#e06d4a',
};
const catOf = (it) => (it.kind === 'online' && S.tab === 'online' && S.online.cat) || (it.cats && it.cats[0]) || null;
const clipColor = (it) => CAT_COLORS[catOf(it)] || 'transparent';

// Line icons for the categories (tiles and sidebars).
const CAT_ICONS = {
  "whoosh": "<path d=\"M3 9h10.5a3 3 0 1 0-3-3\"/><path d=\"M3 13h15a3 3 0 1 1-3 3\"/><path d=\"M3 17h6\"/>",
  "impact": "<path d=\"M12.0 2.5L13.6 8.1L18.7 5.3L15.9 10.4L21.5 12.0L15.9 13.6L18.7 18.7L13.6 15.9L12.0 21.5L10.4 15.9L5.3 18.7L8.1 13.6L2.5 12.0L8.1 10.4L5.3 5.3L10.4 8.1Z\"/>",
  "riser": "<path d=\"M3 17l6-6 4 4 8-8\"/><path d=\"M15 7h6v6\"/>",
  "drop": "<path d=\"M3 7l6 6 4-4 8 8\"/><path d=\"M15 17h6v-6\"/>",
  "transition": "<path d=\"M4 8h15M15 4l4 4-4 4\"/><path d=\"M20 16H5M9 12l-4 4 4 4\"/>",
  "braam": "<path d=\"M3 11v2a1 1 0 0 0 1 1h2l11 5V5L6 10H4a1 1 0 0 0-1 1z\"/><path d=\"M7 14l1.5 5h3L10 15.4\"/><path d=\"M20 9.5v5\"/>",
  "pad": "<path d=\"M7 18.5a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 10a4.25 4.25 0 0 1-.5 8.5z\"/>",
  "ambience": "<path d=\"M3 11l9-7 9 7\"/><path d=\"M5 9.5V20h14V9.5\"/><path d=\"M10 20v-5h4v5\"/>",
  "glitch": "<path d=\"M13 2L4 14h7l-1 8 9-12h-7z\"/>",
  "ui": "<path d=\"M5 3l6 16 2.2-6.8L20 10z\"/><path d=\"M13.5 13.5l5 5\"/>",
  "sting": "<path d=\"M11 3l1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7z\"/><path d=\"M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z\"/>",
  "foley": "<path d=\"M8 3C6.3 3 5 4.8 5 7.2c0 1.6.7 3 .9 4.8h4.2c.2-1.8.9-3.2.9-4.8C11 4.8 9.7 3 8 3z\"/><path d=\"M6.1 15h3.8v1.3a1.9 1.9 0 0 1-3.8 0z\"/><path d=\"M16 7c1.7 0 3 1.8 3 4.2 0 1.6-.7 3-.9 4.8h-4.2c-.2-1.8-.9-3.2-.9-4.8C13 8.8 14.3 7 16 7z\"/><path d=\"M14.1 19h3.8v.3a1.9 1.9 0 0 1-3.8 0z\"/>",
  "nature": "<path d=\"M20 4C11 4 5 8 5 15c0 2 .8 3.6 2 5 7 0 13-5 13-16z\"/><path d=\"M4 21c3-6 7-9 11-11\"/>",
  "crowd": "<circle cx=\"9\" cy=\"8\" r=\"3.2\"/><path d=\"M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6\"/><circle cx=\"17\" cy=\"9\" r=\"2.6\"/><path d=\"M16.5 14.2c2.6.3 4.5 2.4 4.5 5.8\"/>",
  "tech": "<path d=\"M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/>",
  "animals": "<circle cx=\"6.5\" cy=\"10\" r=\"1.8\"/><circle cx=\"10\" cy=\"6.2\" r=\"1.8\"/><circle cx=\"14.5\" cy=\"6.2\" r=\"1.8\"/><circle cx=\"18\" cy=\"10\" r=\"1.8\"/><path d=\"M8 17.6c0-2.9 2-5.6 4.2-5.6s4.2 2.7 4.2 5.6c0 1.7-1.3 2.6-2.6 2.1a4.3 4.3 0 0 0-3.2 0c-1.3.5-2.6-.4-2.6-2.1z\"/>",
  "human": "<path d=\"M8 21v-3.2H6.2A1.7 1.7 0 0 1 4.5 16v-2.3L3 13l1.5-3V9a6.5 6.5 0 0 1 13 0c0 2.4-1 4-2.2 5.1V21\"/><path d=\"M19.5 8.5a5 5 0 0 1 0 6\"/>",
  "vehicles": "<path d=\"M5 17H3.5v-4.5L6 7h11l3.5 5.5V17H19\"/><path d=\"M3.5 12.5h17\"/><circle cx=\"7.5\" cy=\"17\" r=\"2\"/><circle cx=\"16.5\" cy=\"17\" r=\"2\"/><path d=\"M9.5 17h5\"/>",
  "weapons": "<path d=\"M14.5 17.5L3 6V3h3l11.5 11.5\"/><path d=\"M13 19l6-6M16 16l4 4M19 21l2-2\"/><path d=\"M9.5 6.5L13 3h3v3l-3.5 3.5\"/><path d=\"M5 14l4 4M7 17l-3 3M3 19l2 2\"/>",
  "explosion": "<path d=\"M12 21.5c3.9 0 6.8-2.6 6.8-6.6 0-3.4-2.1-5.6-3.5-7 .1 1.8-.7 3.3-1.9 4.1.3-3.7-1.5-6.8-4.3-8.8.4 3.3-1.3 5.4-2.8 7.4-1.1 1.4-2.1 2.8-2.1 4.3 0 4 2.9 6.6 6.8 6.6z\"/><path d=\"M12 21.5c-1.7 0-3-1.2-3-3 0-1.6 1.4-2.6 2-4 .9 1 3.9 2.3 3.9 4 0 1.8-1.2 3-2.9 3z\"/>",
  "scifi": "<circle cx=\"12\" cy=\"12\" r=\"5\"/><path d=\"M6.2 15.3C3.7 17.2 2.6 19 3.3 19.8c1.3 1.3 6.6-1.6 11.4-6.4s7.7-10.1 6.4-11.4c-.8-.8-2.6.3-4.5 2.8\"/>",
  "m-dark": "<path d=\"M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"2.8\"/>",
  "m-emotional": "<path d=\"M12 20l-1.2-1.1C6.1 14.8 3.2 12.2 3.2 8.9 3.2 6.3 5.3 4.3 7.9 4.3c1.5 0 2.9.7 4.1 1.8 1.2-1.1 2.6-1.8 4.1-1.8 2.6 0 4.7 2 4.7 4.6 0 3.3-2.9 5.9-7.6 10z\"/>",
  "m-rock": "<rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7\"/>",
  "meme": "<path d=\"M4 4.5h16a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H10l-4.5 3.5V16H4a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z\"/><path d=\"M9 8.5v3M15 8.5v3\" stroke-width=\"2.2\"/><path d=\"M8.5 13.2c.9.6 2.1.9 3.5.9s2.6-.3 3.5-.9\"/>",
  "all-sfx": "<path d=\"M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0\"/>",
  "all-music": "<path d=\"M9 18V5l11-2v13\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"17\" cy=\"16\" r=\"3\"/>",
  "m-cinematic": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21\"/>",
  "m-upbeat": "<path d=\"M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2\"/><path d=\"M9 15l-3-3c1.5-5 6-9 13-9 0 7-4 11.5-9 13z\"/><circle cx=\"14.5\" cy=\"9.5\" r=\"1.8\"/>",
  "m-chill": "<path d=\"M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z\"/><path d=\"M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16\"/><path d=\"M8 3.5v2.5M12 3.5v2.5\"/>",
  "m-ambient": "<path d=\"M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z\"/>",
  "m-electronic": "<rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><circle cx=\"12\" cy=\"14\" r=\"3.5\"/><path d=\"M12 7.5h.01\" stroke-width=\"2.6\"/>",
  "m-acoustic": "<path d=\"M19 3l2 2-6.4 6.4\"/><path d=\"M14.6 9.4a3 3 0 0 0-4.2.3c-.6.7-.8 1.6-1.8 2-1 .4-2.5.2-3.7 1.4-1.8 1.8-1.4 4.6.5 6.5s4.7 2.3 6.5.5c1.2-1.2 1-2.7 1.4-3.7.4-1 1.3-1.2 2-1.8a3 3 0 0 0 .3-4.2z\"/><path d=\"M9 15l1 1\"/>"
};
function catIcon(id, size = 16, cls = 'ni') {
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAT_ICONS[id] || '<circle cx="12" cy="12" r="8"/>'}</svg>`;
}

// ---------- local library ----------
function prepFile(f) {
  f.kind = 'local';
  f.id = f.path;
  f.utags = S.tags[f.path] || [];
  f._hay = (f.name + ' ' + f.rel + ' ' + f.ext + ' ' + f.utags.join(' ')).toLowerCase().replace(/[_\-./\\]+/g, ' ');
  // Music or sound effect, and its categories: from the name, the folders (nearest first) and the genre tag.
  const folders = f.rel ? f.rel.split(/[\\/]/).reverse() : [];
  folders.push(String(f.root).split(/[\\/]/).filter(Boolean).pop() || '');
  const info = S.downloadInfo[f.path];
  const r = S.classify({ name: f.name, folders, genre: f.genre, kind: info && info.kind, cat: info && info.cat });
  const own = S.catOverride[f.path] && catById(S.catOverride[f.path]); // picked by you: wins over the automatic sorting
  f.autoCats = r.cats;
  f.isMusic = own ? own.kind === 'music' : r.kind === 'music';
  f.cats = own ? [own.id] : r.cats;
  f.catSet = !!own;
  return f;
}

// In the downloads folder, also when that folder sits inside one of your own folders.
function isDownloaded(f) {
  const dl = S.settings.downloadDir;
  if (!dl) return false;
  const low = (p) => (S.platform === 'linux' ? p : p.toLowerCase());
  const d = low(dl).replace(/[\\/]+$/, ''), p = low(f.path);
  return low(f.root || '') === d || p.startsWith(d + '/') || p.startsWith(d + '\\');
}
function setFiles(files) {
  S.files = files.map(prepFile);
  S.byPath = new Map(S.files.map((f) => [f.path, f]));
}

function parseQuery(q) {
  const inc = [], exc = [], cmp = [];
  for (const raw of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    const m = raw.match(/^([<>])(\d+(?:\.\d+)?)(s|m)?$/);
    if (m) { cmp.push({ op: m[1], v: parseFloat(m[2]) * (m[3] === 'm' ? 60 : 1) }); continue; }
    if (raw.startsWith('-') && raw.length > 1) exc.push(raw.slice(1));
    else inc.push(raw.replace(/[_\-]+/g, ' '));
  }
  return { inc, exc, cmp };
}

function inView(f) {
  const v = S.view;
  if (v.type !== 'cat' && S.libKind !== 'all' && (S.libKind === 'music') !== f.isMusic) return false;
  if (v.type === 'fav') return S.favorites.has(f.path);
  if (v.type === 'tag') return f.utags.includes(v.tag);
  if (v.type === 'downloads') return isDownloaded(f);
  if (v.type === 'cat') return f.cats.includes(v.id);
  if (v.type === 'folder') {
    if (f.root !== v.root) return false;
    return !v.rel || f.rel === v.rel || f.rel.startsWith(v.rel + S.sep);
  }
  return true;
}

// Online favorites you haven't downloaded: listed in Favorites with a download button.
// Once downloaded they're ordinary files of yours (and stay favorites).
function onlineFavsForLibrary() {
  return [...S.onlineFavs.values()].filter((it) => !(it.localPath && S.byPath.has(it.localPath))).map((it) => {
    if (!it._hay) Object.assign(it, { name: it.title, rel: '', mtime: 0, utags: [], _hay: `${it.title} ${it.creator || ''} ${(it.tags || []).join(' ')} ${it.sourceLabel || ''}`.toLowerCase().replace(/[_\-./\\]+/g, ' ') });
    return it;
  });
}
function computeLocal() {
  const { inc, exc, cmp } = parseQuery(S.query);
  const pool = S.view.type === 'fav' ? S.files.concat(onlineFavsForLibrary().filter((it) => S.libKind === 'all' || (S.libKind === 'music') === !!it.isMusic)) : S.files;
  let arr = pool.filter((f) => {
    if (S.view.type === 'fav' && !favFilterKeep(f)) return false;
    if (f.kind === 'online') { for (const t of inc) if (!f._hay.includes(t)) return false; for (const t of exc) if (f._hay.includes(t)) return false; return !cmp.some((c) => f.duration == null || (c.op === '<' ? f.duration >= c.v : f.duration <= c.v)); }
    if (!inView(f)) return false;
    for (const t of inc) if (!f._hay.includes(t)) return false;
    for (const t of exc) if (f._hay.includes(t)) return false;
    for (const c of cmp) {
      if (f.duration == null) return false;
      if (c.op === '<' ? f.duration >= c.v : f.duration <= c.v) return false;
    }
    return true;
  });
  const { key, dir } = S.sort;
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const get = {
    name: (f) => f.name,
    folder: (f) => f.rel,
    duration: (f) => f.duration ?? -1,
    recent: (f) => f.mtime,
  }[key] || ((f) => f.name);
  arr.sort((a, b) => {
    const x = get(a), y = get(b);
    const r = typeof x === 'number' ? x - y : coll.compare(x, y);
    return (r || coll.compare(a.name, b.name)) * dir;
  });
  // Relevance: when searching by name, bubble up files whose *name* matches every term.
  if (inc.length && key === 'name' && dir === 1) {
    const nameHit = (f) => inc.every((t) => f.name.toLowerCase().replace(/[_\-]+/g, ' ').includes(t));
    arr = [...arr.filter(nameHit), ...arr.filter((f) => !nameHit(f))];
  }
  return arr;
}

// Browse: your own sounds that fit the search, the category and the filters, as the libraries' results do.
// Your files say little about mood, genre or vocals: those are looked for in names, tags and genre; tempo isn't known.
const OWN_WORDS = { hiphop: /\bhip ?hop\b/, lofi: /\blo ?fi\b/, tense: /\b(tense|suspense)\b/ };
const VOCAL_WORDS = /\b(vocals?|singing|singer|sung|lyrics?|rap|rapping|choir|acapella|a cappella)\b/;
function matchOwn() {
  const o = S.online, { inc, exc, cmp } = parseQuery(o.query), ff = activeFilters();
  if (!o.mine) return { list: [], others: 0 };
  const kindOk = (f) => (o.cat ? f.cats.includes(o.cat) : o.category === 'all' || (o.category === 'music') === f.isMusic);
  const [lo, hi] = ff.length ? LEN_BUCKETS[ff.length] : [0, Infinity];
  const words = ['mood', 'genre'].filter((k) => ff[k]).map((k) => OWN_WORDS[ff[k]] || new RegExp(`\\b${ff[k]}\\b`));
  let others = 0;
  const list = S.files.filter((f) => {
    if (o.savedHere.has(f.path)) return false; // saved from these very results: it stays where it is, with its tick
    if (inc.some((t) => !f._hay.includes(t)) || exc.some((t) => f._hay.includes(t))) return false;
    if (cmp.length && (f.duration == null || cmp.some((c) => (c.op === '<' ? f.duration >= c.v : f.duration <= c.v)))) return false;
    if (ff.length && (f.duration == null || f.duration < lo || f.duration >= hi)) return false;
    if (words.length || ff.vocals) {
      const text = `${f._hay} ${f.genre || ''}`.toLowerCase();
      if (words.some((rx) => !rx.test(text)) || (ff.vocals && VOCAL_WORDS.test(text) !== (ff.vocals === 'vocal'))) return false;
    }
    if (kindOk(f)) return true;
    if (!o.cat && inc.length) others++;
    return false;
  });
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }), name = (a, b) => coll.compare(a.name, b.name);
  const len = (f) => (f.duration == null ? (ff.sort === 'shortest' ? Infinity : -1) : f.duration);
  if (ff.sort === 'newest') list.sort((a, b) => b.mtime - a.mtime);
  else if (ff.sort === 'shortest') list.sort((a, b) => len(a) - len(b) || name(a, b));
  else if (ff.sort === 'longest') list.sort((a, b) => len(b) - len(a) || name(a, b));
  else { // best match: every word in the name itself comes first
    const hit = new Map(list.map((f) => { const n = f.name.toLowerCase().replace(/[_\-]+/g, ' '); return [f, inc.every((t) => n.includes(t)) ? 0 : 1]; }));
    list.sort((a, b) => hit.get(a) - hit.get(b) || name(a, b));
  }
  return { list, others };
}
// Browse: a few of your own sounds first, then what the libraries found.
function browseList() {
  const o = S.online; S.heads = []; S.own = { list: [], others: 0 };
  if (!hasOnlineSearch()) return []; // no search: just the tiles
  const own = S.own = matchOwn(), web = sortOnline(o.items), mine = o.allOwn ? own.list : own.list.slice(0, OWN_FIRST);
  if ((!mine.length && !own.others) || !(mine.length + web.length)) return web;
  const other = o.category === 'music' ? 'sound effects' : 'music';
  S.heads.push({ at: 0, html: `<b>In your folders</b>${own.list.length > OWN_FIRST ? `<button type="button" class="linkish" data-own="all">${o.allOwn ? 'Show fewer' : `Show all ${own.list.length.toLocaleString()}`}</button>` : ''}${own.others ? `<button type="button" class="linkish" data-own="kind">${own.others.toLocaleString()} ${mine.length ? 'more ' : ''}in your ${other}</button>` : ''}` });
  S.heads.push({ at: mine.length, html: '<b>Online</b>' + (o.loading ? '<div class="spinner"></div><span>Searching…</span>'
    : o.error ? `<span class="rh-note" title="${esc(o.error)}">${esc(o.error)}</span><button type="button" class="linkish" data-own="${o.needsKey ? 'settings' : 'retry'}">${o.needsKey ? 'Open settings' : 'Try again'}</button>`
    : web.length ? '' : `<span class="rh-note">${webQuery(o.query) || o.cat || o.browseAll ? 'Nothing found' : 'Type a word to search online too'}</span>`) });
  return mine.concat(web);
}
// What the libraries are asked: your words, without "-word" and "<3s" (checked on what comes back instead).
const webQuery = (q) => q.split(/\s+/).filter((t) => t && !/^[<>]\d+(\.\d+)?[sm]?$/i.test(t) && !(t.length > 1 && t[0] === '-')).join(' ');

// ---------- list rendering ----------
// ☆ | name | length | waveform (click to play from there, drag to scrub) | details | save or show the file.
// The same for your own and online sounds, so they line up in one list. The details shrink (…) in narrow windows.
const COLS = '22px minmax(150px,1.05fr) 62px minmax(100px,1fr) minmax(96px,150px) 34px';

function sortBtn(label, key) {
  const on = S.sort.key === key;
  return `<button data-sort="${key}" class="${on ? 'sorted' : ''}">${label}${on ? (S.sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>`;
}
function renderHead() {
  $('#app').style.setProperty('--cols', COLS);
  $('#listhead').style.setProperty('--cols', COLS);
  $('#listhead').innerHTML = S.tab === 'library'
    ? `<div></div>${sortBtn('Name', 'name')}<div class="h-dur">${sortBtn('Length', 'duration')}</div><div class="h-wave"></div><div class="h-meta">${sortBtn('Date', 'recent')}</div><div></div>`
    : '<div></div><div>Name</div><div class="h-dur">Length</div><div class="h-wave"></div><div class="h-meta">Details</div><div></div>';
}

function rowHtml(it, i) {
  const sel = S.sel.has(i) ? ' sel' : '';
  const cur = S.current && S.current.id === it.id ? ' cur' : '';
  if (it.kind === 'local') {
    const fav = S.favorites.has(it.path);
    const spec = specHtml(it);
    return `<div class="row${sel}${cur}" data-i="${i}" draggable="true" style="--clip:${clipColor(it)}"><i class="edge"></i>
      <button class="star${fav ? ' on' : ''}" data-act="fav" title="Favorite${kh('fav')}">${fav ? '★' : '☆'}</button>
      <div class="cell"><div class="nm">${esc(it.name)}</div><div class="sub">${it.utags.map((t) => `<span class="utag">${esc(t)}</span>`).join('')}${esc(it.rel || baseName(it.root))}</div></div>
      <div class="dur">${fmtDur(it.duration)}</div>
      ${thumbHtml(it, !!cur)}
      <div class="meta"><div class="meta2">${spec}</div></div>
      <div class="acts"><button class="reveal-btn" data-act="reveal" title="${esc(REVEAL_LABEL)}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></button></div>
    </div>`;
  }
  const done = !!it.localPath, busy = S.downloading.has(it.id), fav = S.onlineFavs.has(it.id);
  return `<div class="row${sel}${cur}" data-i="${i}" draggable="true" style="--clip:${clipColor(it)}"><i class="edge"></i>
    <button class="star${fav ? ' on' : ''}" data-act="fav" title="Favorite${kh('fav')}">${fav ? '★' : '☆'}</button>
    <div class="cell"><div class="nm">${esc(it.title)}</div><div class="sub">${S.tab === 'library' ? '<span class="utag online-tag">online</span>' : ''}${esc(it.creator || 'Unknown')}${it.tags && it.tags.length ? '<span class="tags">' + esc(it.tags.slice(0, 4).join(', ')) + '</span>' : ''}</div></div>
    <div class="dur">${fmtDur(it.duration)}</div>
    ${thumbHtml(it, !!cur)}
    <div class="meta lic-stack"><div class="meta2"><span class="lic ${licClass(it)}" title="${esc(it.licenseUrl || '')}">${esc(it.license || '')}</span><span class="src" title="${esc(it.sourceLabel || '')}">${esc((it.sourceLabel || '').replace(/^Openverse · /, ''))}</span></div></div>
    <div class="acts"><button class="dl${done ? ' done' : ''}" data-act="download" title="${done ? esc(REVEAL_LABEL) : busy ? 'Saving…' : 'Save to your downloads folder'}">${done ? DL_DONE : busy ? DL_BUSY : DL_ICON}</button></div>
  </div>`;
}
const DL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
const DL_DONE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const DL_BUSY = '<svg class="spin" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3a9 9 0 1 1-9 9"/></svg>';

// "48 kHz, 24-bit, stereo": what an editor checks before dropping a file on a 48 kHz timeline.
function specHtml(it) {
  const parts = [];
  const off = it.sampleRate && it.sampleRate !== 48000;
  if (it.sampleRate) parts.push(`<span class="${off ? 'sr-off' : ''}" title="${off ? 'Video timelines usually run at 48 kHz; this file will be resampled' : ''}">${(it.sampleRate / 1000).toFixed(1).replace(/\.0$/, '')} kHz</span>`);
  if (it.bits) parts.push(`${it.bits}-bit`);
  else if (it.ext) parts.push(esc(it.ext.toUpperCase()));
  if (it.channels) parts.push(it.channels === 1 ? 'mono' : it.channels === 2 ? 'stereo' : it.channels + ' ch');
  return parts.map((p) => `<span class="spec">${p}</span>`).join('');
}

function baseName(p) { return String(p).split(/[\\/]/).filter(Boolean).pop() || p; }

const headsAbove = (i) => S.heads.reduce((n, h) => n + (h.at <= i), 0);
const rowTop = (i) => i * ROW_H + headsAbove(i) * HEAD_H;
function renderRows() {
  const list = $('#list');
  const n = S.list.length, tall = n * ROW_H + S.heads.length * HEAD_H;
  $('#spacer').style.height = tall + 'px';
  const top = list.scrollTop, h = list.clientHeight || 600;
  const start = Math.max(0, Math.floor(top / ROW_H) - 6 - S.heads.length);
  const end = Math.min(n, Math.ceil((top + h) / ROW_H) + 6);
  const rows = $('#rows');
  const headAt = (i) => S.heads.filter((x) => x.at === i).map((x) => `<div class="rhead">${x.html}</div>`).join('');
  rows.style.transform = `translateY(${start * ROW_H + S.heads.filter((x) => x.at < start).length * HEAD_H}px)`;
  let html = '';
  for (let i = start; i < end; i++) html += headAt(i) + rowHtml(S.list[i], i);
  if (end === n) html += headAt(n);
  rows.innerHTML = html;
  updateRowProgress();
  wantThumbs(S.list.slice(start, end), true); // rows on screen (plus a few either side) first
  // Only fetch the next page once the user actually scrolls near the end (sources rate-limit us).
  if (S.tab === 'online' && S.online.hasMore && !S.online.loading && top > 0 && top + h > tall - ROW_H * 4) loadMoreOnline();
}

// Sort → Shortest / Longest first: across all libraries together (each library's own order otherwise).
function sortOnline(items) {
  const s = activeFilters().sort;
  if (s !== 'shortest' && s !== 'longest') return items;
  const d = (i) => (i.duration == null ? (s === 'shortest' ? Infinity : -1) : i.duration);
  return [...items].sort((a, b) => (s === 'shortest' ? d(a) - d(b) : d(b) - d(a)));
}
function refresh({ keepSel = false } = {}) {
  if (S.tab === 'visuals') { renderStatus(); return; } // the sound list is out of sight: opening its tab draws it
  renderFavFilters();
  const at = (i) => (S.list[i] || {}).id, was = keepSel && { sel: new Set([...S.sel].map(at)), cursor: at(S.cursor), anchor: at(S.anchor) };
  if (S.tab === 'library') { S.heads = []; S.list = computeLocal(); }
  else S.list = browseList();
  if (!keepSel) { S.sel.clear(); S.cursor = -1; S.anchor = -1; }
  else if (was.sel.size || was.cursor) { // rows may have moved: the selection stays with its sounds
    const now = new Map(); S.list.forEach((x, i) => { if (was.sel.has(x.id) || x.id === was.cursor || x.id === was.anchor) now.set(x.id, i); });
    S.sel = new Set([...was.sel].filter((id) => now.has(id)).map((id) => now.get(id))); S.cursor = now.get(was.cursor) ?? -1; S.anchor = now.get(was.anchor) ?? -1;
  }
  if (S.current && !keepSel) {
    const i = S.list.findIndex((x) => x.id === S.current.id);
    if (i >= 0) { S.cursor = i; S.sel.add(i); }
  }
  renderHead();
  renderRows();
  renderEmpty();
  renderStatus();
}

function renderEmpty() {
  const el = $('#empty');
  let html = '';
  if (S.tab === 'library') {
    const v = S.view.type;
    if (v !== 'fav' && v !== 'downloads' && !S.folders.length && !S.files.length) {
      html = `<h3>Add your sound folders</h3><p>Choose the folders where you keep sound effects and music, subfolders included. Search then finds your own sounds along with the online ones.</p><button class="btn primary" data-empty="add">Add folder…</button>`;
    } else if (!S.list.length && S.scanning) {
      html = `<div class="spinner"></div><p>Indexing… ${S.scanning.count || 0} files</p>`;
    } else if (!S.list.length) {
      const vc = S.view.type === 'cat' ? catById(S.view.id) : null;
      html = vc && S.query ? `<h3>No ${esc(vc.name.toLowerCase())} match “${esc(S.query)}”</h3><p>Try the free online libraries.</p><button class="btn" data-empty="catonline">Browse ${esc(vc.name)} online</button>`
        : S.query ? `<h3>No matches for “${esc(S.query)}”</h3><p>Try fewer words, or search the free online libraries instead.</p><button class="btn" data-empty="online">Search “${esc(S.query)}” online</button>`
        : S.view.type === 'fav' && Object.keys(S.favFilters).length ? `<h3>No favorites match these filters</h3><p>Loosen or clear the filters above.</p><button class="btn" data-empty="clearfav">Clear filters</button>`
        : S.view.type === 'fav' ? `<h3>No favorites yet</h3><p>${KEYS.fav ? `Press ${kbd('fav')} or click` : 'Click'} ☆ on any sound.</p>`
        : v === 'downloads' ? '<h3>Nothing downloaded yet</h3><p>Sounds you save from the online libraries are listed here.</p>'
        : `<h3>Nothing here</h3><p>${v === 'folder' ? 'This folder has no audio files.' : 'None of your sounds are filed here.'}</p>`;
    }
  } else {
    const o = S.online;
    if (S.list.length) html = '';
    else if (o.loading) html = `<div class="spinner"></div><p>Searching ${esc(srcLabel())}…</p>`;
    else if (o.error) {
      html = `<h3>Couldn't search ${esc(srcLabel())}</h3><p>${esc(o.error)}</p>` + (o.needsKey ? `<button class="btn primary" data-empty="settings">Open settings</button>` : `<button class="btn" data-empty="retry">Try again</button>`);
    } else if (!hasOnlineSearch()) {
      el.innerHTML = tilesHtml();
      el.className = 'empty tiles';
      el.hidden = false;
      return;
    } else {
      const what = o.query ? `“${esc(o.query)}”` : o.cat ? esc(catById(o.cat).name) : o.category === 'music' ? 'music' : 'sound effects';
      html = `<h3>No results for ${what}${o.query && o.cat ? ' in ' + esc(catById(o.cat).name) : ''}</h3><p>Try other words or another source${o.commercial || Object.keys(activeFilters()).length ? ', or loosen the filters above' : ''}${o.cat && o.query ? ', or clear the search to see the whole category' : ''}.</p>`
        + (S.own.others ? `<button class="btn" data-empty="ownkind">Show ${S.own.others.toLocaleString()} in your ${o.category === 'music' ? 'sound effects' : 'music'}</button>` : '');
    }
  }
  el.className = 'empty';
  el.innerHTML = html;
  el.hidden = !html;
}

// A few readable example words for a category tile (not the short codes that are also matched).
const CODES = new Set(['impt', 'risr', 'stng', 'crwd', 'toon', 'expl', 'whsh', 'swsh', 'brahm', 'bram', 'atmo', 'atmos', 'drn', 'fol', 'amb', 'ui', '808', 'tech', 'human', 'nature', 'animal']);
const tileHint = (c) => c.terms.filter((t) => !CODES.has(t) && t.length > 2).slice(0, 3).join(', ');
function tilesHtml() {
  const group = (kind, title) => `<div class="tile-group"><h4 class="tile-head ${kind}">${catIcon(kind === 'music' ? 'all-music' : 'all-sfx', 18)}<span>${title}</span><em>${S.categories.filter((c) => c.kind === kind).length} categories</em></h4><div class="tile-grid">${
    S.categories.filter((c) => c.kind === kind).map((c) => `<button class="tile art ${kind}" data-cat="${c.id}" style="--clip:${CAT_COLORS[c.id]}">${tileArt(c.id)}<span class="tile-txt"><b>${esc(c.name)}</b><small>${esc(tileHint(c))}…</small></span></button>`).join('')
  }</div></div>`;
  return `<h3 class="tiles-title">Browse free sounds by category</h3>
    ${group('sfx', 'Sound effects')}${group('music', 'Music')}`;
}

function srcName(id) {
  // The Openverse search stands in for the libraries it reaches: name those instead.
  if (id === 'openverse') {
    const kind = S.online.cat ? (isMusicCat(S.online.cat) ? 'music' : 'sound_effect') : S.online.category;
    return activeSources().filter(throughOpenverse)
      .filter((x) => !(kind === 'sound_effect' && x === 'jamendo') && !(kind === 'music' && x === 'freesound')) // as the search does
      .map(srcName).join(' + ') || 'Openverse';
  }
  return (SOURCES.find((s) => s.id === id) || {}).name || id;
}
const hasKey = (id) => { const s = SOURCES.find((x) => x.id === id); return !!s && (!s.key || s.viaOpenverse || !!S.settings[s.key]); };
// Libraries searched through Openverse right now (no key of their own, or Wikimedia).
const throughOpenverse = (id) => { const s = SOURCES.find((x) => x.id === id); return !!s && !!s.viaOpenverse && (s.always || !S.settings[s.key]); };
const availableSources = () => SOURCES.filter((s) => hasKey(s.id)).map((s) => s.id);
// What's being searched right now: every available source when "All", else the ticked ones.
const activeSources = () => (S.online.sources === 'all' ? availableSources() : S.online.sources);
function srcLabel() {
  if (S.online.sources === 'all') return S.online.mine ? 'All sources' : 'All online';
  return S.online.sources.map(srcName).join(' + ');
}
const searchPlaceholder = () => (S.online.sources !== 'all' && S.online.sources.length === 1
  ? `Search ${S.online.mine ? 'your folders and ' : ''}${srcName(S.online.sources[0])}…` : S.online.mine ? 'Search your folders and online…' : 'Search free sounds & music…');

function renderStatus() {
  let s = '';
  if (S.tab === 'library') {
    s = S.view.type === 'fav' ? `${S.list.length.toLocaleString()} of ${favBase().length.toLocaleString()} favorites` : `${S.list.length.toLocaleString()} of ${S.files.length.toLocaleString()} sounds`;
    if (S.scanning) s += ` · indexing ${S.scanning.count || 0}…`;
  } else {
    const o = S.online, own = S.own.list.length;
    const from = (o.usedSources && o.usedSources.length ? o.usedSources : [srcLabel()]).join(' + ');
    const what = o.cat ? catById(o.cat).name.toLowerCase() : o.browseAll && !o.query ? (o.category === 'music' ? 'music tracks' : 'sound effects') : 'results';
    s = !hasOnlineSearch() ? srcLabel() : (own ? `${own.toLocaleString()} in your folders · ` : '')
      + `${o.items.length}${o.total > o.items.length && !Object.keys(activeFilters()).length ? ' of ' + o.total.toLocaleString() : ''} ${what} from ${from}${o.loading ? ' · loading…' : ''}`;
  }
  if (S.sel.size > 1) s += ` · ${S.sel.size} selected`;
  let html = esc(s);
  if (S.tab === 'library' && S.view.type === 'cat') html += ` · <button class="linkish" data-more-online="${S.view.id}">Find more ${esc(catById(S.view.id).name.toLowerCase())} online →</button>`;
  if (S.tab === 'online' && S.online.warnings && S.online.warnings.length && !S.online.loading) {
    const names = S.online.warnings.map((w) => w.split(':')[0]).join(', ');
    html += ` · <span class="warn-note" title="${esc(S.online.warnings.join('\n'))}">⚠ ${esc(names)} didn't answer</span>`;
  }
  $('#status').innerHTML = html;
  $('#cntAll').textContent = S.files.length.toLocaleString();
  $('#cntFav').textContent = (S.files.filter((f) => S.favorites.has(f.path)).length + onlineFavsForLibrary().length).toLocaleString();
  $('#cntDl').textContent = S.files.filter(isDownloaded).length.toLocaleString();
}

// ---------- folder tree ----------
function buildTree() {
  const roots = [...S.folders];
  const out = [];
  for (const root of roots) {
    const node = { name: baseName(root), root, rel: '', count: 0, kids: new Map() };
    for (const f of S.files) {
      if (f.root !== root) continue;
      node.count++;
      if (!f.rel) continue;
      let n = node, acc = '';
      for (const part of f.rel.split(S.sep)) {
        acc = acc ? acc + S.sep + part : part;
        if (!n.kids.has(part)) n.kids.set(part, { name: part, root, rel: acc, count: 0, kids: new Map() });
        n = n.kids.get(part);
        n.count++;
      }
    }
    out.push(node);
  }
  return out;
}

// The pages at the top of the sidebar, and what goes with them below: your folders, tags and counted
// categories in My folders, the plain categories everywhere else.
const inMine = () => S.tab === 'library' && S.view.type !== 'fav' && S.view.type !== 'downloads';
function renderNav() {
  const o = S.online, mine = inMine(), page = mine ? 'all' : S.tab === 'library' ? S.view.type : 'browse';
  const inside = mine ? S.view.type !== 'all' || S.libKind !== 'all' : page === 'browse' && hasOnlineSearch() && (o.cat || o.category !== 'all'); // something below it is lit instead
  $$('#audNav .nav-item').forEach((b) => {
    const on = b.dataset.view === page;
    b.classList.toggle('active', on && !inside); b.classList.toggle('within', on && !!inside);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#libSide').hidden = !mine; $('#onSide').hidden = mine;
}
function renderTree() {
  const tree = buildTree();
  const v = S.view;
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  let html = '';
  const walk = (n, depth) => {
    const key = n.root + '|' + n.rel;
    const hasKids = n.kids.size > 0;
    const open = S.expanded.has(key);
    const active = v.type === 'folder' && v.root === n.root && v.rel === n.rel;
    html += `<div class="tnode${depth === 0 ? ' root' : ''}${active ? ' active' : ''}${open && hasKids ? ' open' : ''}" style="padding-left:${4 + depth * 16}px" data-root="${esc(n.root)}" data-rel="${esc(n.rel)}" title="${esc(depth === 0 ? n.root : n.rel)}">
      <span class="tw" data-tw="1">${hasKids ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>' : ''}</span>${depth === 0 ? '<svg class="fi" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 14h18M7 16.5h.01"/></svg>' : '<svg class="fi" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
      <span class="tn"><span class="tnt">${esc(n.name)}</span></span><span class="tc">${n.count}</span>
      ${depth === 0 ? `<button class="rm" data-rm="${esc(n.root)}" title="Remove from library">✕</button>` : ''}
    </div>`;
    if (hasKids && open) [...n.kids.values()].sort((a, b) => coll.compare(a.name, b.name)).forEach((k) => walk(k, depth + 1));
  };
  tree.forEach((n) => walk(n, 0));
  $('#tree').innerHTML = html || `<div class="tree-empty">No folders yet. Click ＋ to add one.</div>`;
  renderNav();
  // Sound effects and music in your own files, by category: the same lists as in Browse, with counts.
  const counts = {}, kinds = { sfx: 0, music: 0 };
  for (const f of S.files) { kinds[f.isMusic ? 'music' : 'sfx']++; for (const c of f.cats) counts[c] = (counts[c] || 0) + 1; }
  const on = (kind) => v.type === 'all' && S.libKind === (kind === 'music' ? 'music' : 'sound_effect');
  for (const kind of ['sfx', 'music']) {
    $(kind === 'music' ? '#libCatsMusic' : '#libCatsSfx').innerHTML =
      kindItem(kind, on(kind), kinds[kind]) +
      S.categories.filter((c) => c.kind === kind)
        .filter((c) => !S.settings.hideEmptyCats || counts[c.id] || (v.type === 'cat' && v.id === c.id)) // the open one stays
        .map((c) => catItem(c, v.type === 'cat' && v.id === c.id, counts[c.id] || 0)).join('');
  }
  $$('.hide-empty').forEach((b) => { b.checked = !!S.settings.hideEmptyCats; });
  renderTags();
}
const renderTreeSoon = debounce(() => renderTree(), 300);

// Your tags, with how many sounds have each (sidebar).
function renderTags() {
  const counts = new Map();
  for (const f of S.files) for (const t of f.utags) counts.set(t, (counts.get(t) || 0) + 1);
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const list = [...counts].sort((a, b) => coll.compare(a[0], b[0]));
  $('#libTagsSec').hidden = !list.length;
  $('#libTags').innerHTML = list.map(([t, n]) => `<button class="nav-item tag-item${S.view.type === 'tag' && S.view.tag === t ? ' active' : ''}" data-tag="${esc(t)}" title="Sounds tagged “${esc(t)}”"><span class="cat-ic tag-ic">#</span><span class="label">${esc(t)}</span><em>${n}</em></button>`).join('');
}

// One sidebar entry: "All sound effects" / "All music", or a category (count: My folders only).
function kindItem(kind, active, count) {
  const label = kind === 'music' ? 'All music' : 'All sound effects';
  return `<button class="nav-item kind-item${active ? ' active' : ''}" data-kind="${kind}" title="${label}"><span class="cat-ic">${catIcon('all-' + kind)}</span><span class="label">${label}</span>${count == null ? '' : `<em>${count.toLocaleString()}</em>`}</button>`;
}
function catItem(c, active, count) {
  const zero = count === 0 ? ' zero' : '';
  const title = count === 0 ? `${c.name}: none in your folders yet` : c.name;
  return `<button class="nav-item cat-item${active ? ' active' : ''}${zero}" data-cat="${c.id}" title="${esc(title)}"><span class="cat-ic" style="--clip:${CAT_COLORS[c.id]}">${catIcon(c.id)}</span><span class="label">${esc(c.name)}</span>${count == null ? '' : `<em>${count.toLocaleString()}</em>`}</button>`;
}

function renderOnlineCats() {
  const o = S.online;
  const here = S.tab === 'online';
  renderNav();
  for (const kind of ['sfx', 'music']) {
    $(kind === 'music' ? '#onCatsMusic' : '#onCatsSfx').innerHTML =
      kindItem(kind, here && !o.cat && hasOnlineSearch() && o.category === (kind === 'music' ? 'music' : 'sound_effect')) +
      S.categories.filter((c) => c.kind === kind).map((c) => catItem(c, here && o.cat === c.id)).join('');
  }
  syncSeg();
  const c = S.online.cat ? catById(S.online.cat) : null;
  $('#catChip').hidden = !c || S.tab !== 'online';
  $('#catChip').textContent = c ? c.name : '';
  document.body.classList.toggle('has-cat', !!c && here);
  if (S.tab === 'online') $('#q').placeholder = c ? `Narrow down ${c.name.replace(/\b[A-Z][a-z]+\b/g, (x) => x.toLowerCase())}… (optional)` : searchPlaceholder();
  $('#fsTip').hidden = !!S.settings.freesoundKey;
}

function setOnlineFavs(list) {
  S.onlineFavs = new Map((list || []).map((i) => {
    const r = S.classify({ name: i.title, text: (i.tags || []).join(' '), kind: i.category === 'music' ? 'music' : 'sfx' });
    return [i.id, { ...i, kind: 'online', isMusic: r.kind === 'music', cats: r.cats }];
  }));
}
function setOnlineCat(id) {
  const o = S.online;
  o.browseAll = false;
  o.cat = id && o.cat !== id ? id : null;
  if (o.cat) o.category = isMusicCat(o.cat) ? 'music' : 'sound_effect';
  renderSources();
  searchOnline();
}

function renderSources() {
  renderOnlineCats();
  renderFilters();
  // A source whose key was removed can't stay ticked.
  if (S.online.sources !== 'all') {
    const keep = S.online.sources.filter(hasKey);
    S.online.sources = keep.length ? keep : 'all';
  }
  $('#srcDdLabel').textContent = srcLabel();
  $('#srcDdBtn').title = `Searching: ${srcLabel()}. Click to choose sources.`; // full name if the label is cut off
  const active = new Set(activeSources());
  const all = S.online.sources === 'all' && S.online.mine;
  const opt = (id, name, desc, kind, checked, extra = '') =>
    `<button class="src-opt${extra.includes('src-needs') ? ' unavailable' : ''}" data-pick="${id}" role="${kind === 'radio' ? 'menuitemradio' : 'menuitemcheckbox'}" aria-checked="${checked}">
      <span class="tick ${kind}"></span><span class="grow"><b>${esc(name)}</b><small>${esc(desc)}</small></span>${extra}</button>`;
  $('#srcMenu').innerHTML =
    opt('all', 'All sources', ['My folders', ...availableSources().map(srcName)].join(' + '), 'radio', all) +
    '<div class="src-sep"></div>' +
    opt('mine', 'My folders', 'Your own sounds, listed first', 'box', S.online.mine) +
    SOURCES.map((s) => opt(s.id, s.name, s.desc, 'box', active.has(s.id) && hasKey(s.id),
      !hasKey(s.id) ? '<span class="src-needs">needs key</span>'
        : throughOpenverse(s.id) && !s.always ? '<span class="src-via" title="Without a key, Soundbox reaches it through Openverse. Add a free key in Settings for more results.">via Openverse</span>' : '')).join('') +
    '<p class="src-foot">Tick several to search them together. Libraries marked <i>via Openverse</i> get more results with their own free key (Settings).</p>';
}

// Sources changed: the old results go at once (the loading state shows), and the new search starts after
// a short pause so ticking several sources in a row runs one search. Closing the menu starts it straight away.
const hasOnlineSearch = () => !!(S.online.query.trim() || S.online.cat || S.online.browseAll);
let sourcesPending = false;
const runSourceSearch = debounce(() => { sourcesPending = false; if (hasOnlineSearch()) searchOnline(); }, 300);
function dropOnline() { // the results on screen no longer fit: only your own sounds stay, until the libraries answer
  const o = S.online;
  o.seq++; o.items = []; o.total = 0; o.hasMore = false; o.error = null; o.warnings = []; o.lastKey = null; o.loading = true; o.usedSources = []; o.allOwn = false; o.savedHere.clear();
  $('#list').scrollTop = 0; refresh();
}
function researchSources() {
  if (S.tab !== 'online' || !hasOnlineSearch()) return;
  sourcesPending = true;
  dropOnline();
  runSourceSearch();
}
function flushSourceSearch() { if (sourcesPending) { runSourceSearch.cancel(); sourcesPending = false; if (hasOnlineSearch()) searchOnline(); } }
function pickSource(id) {
  const o = S.online;
  if (id === 'all') { o.sources = 'all'; o.mine = true; }
  else if (id === 'mine') o.mine = !o.mine;
  else if (!hasKey(id)) { closeSrcMenu(); openSettings({ tab: 'sources' }); return; }
  else {
    const set = new Set(activeSources());
    if (set.has(id)) { if (set.size === 1) return; set.delete(id); } // keep at least one
    else set.add(id);
    const avail = availableSources();
    o.sources = avail.every((x) => set.has(x)) ? 'all' : avail.filter((x) => set.has(x));
  }
  renderSources();
  if (S.tab === 'online' && !o.cat) $('#q').placeholder = searchPlaceholder();
  api.setSettings({ sources: o.sources, searchMine: o.mine });
  researchSources();
}
function closeSrcMenu(instant) {
  instant = instant === true; // also used as a click handler
  flushSourceSearch();
  $('#srcDdBtn').classList.toggle('instant', instant);
  showEl($('#srcMenu'), false, instant);
  $('#srcDdBtn').setAttribute('aria-expanded', 'false');
}

// ---------- online ----------
// Each source is asked separately and its results are shown as soon as they arrive,
// so a slow source (e.g. Internet Archive) never holds up the fast ones.
// "All sound effects" / "All music" with no search
const browseKind = () => { const o = S.online; return !o.cat && o.browseAll && o.category !== 'all' ? (o.category === 'music' ? 'all-music' : 'all-sfx') : null; };
const searchKey = () => { const o = S.online; return JSON.stringify([o.sources, o.mine, o.query.trim(), o.category, o.commercial, o.cat, browseKind(), activeFilters()]); };
async function searchOnline(reset = true) {
  const o = S.online, browse = browseKind(), key = searchKey();
  if (reset) onlineSearch.cancel();
  // Skip repeats of the search already on screen or in flight (e.g. typing pause, then Enter).
  if (reset && key === o.lastKey && !o.error && (o.loading || o.items.length)) return;
  if (reset) { o.items = []; o.page = 1; o.hasMore = false; o.error = null; o.needsKey = false; o.allOwn = false; o.savedHere.clear(); $('#list').scrollTop = 0; }
  // Nothing to search: stop any search still on its way (its late results would land under the tiles).
  if (!hasOnlineSearch()) { o.seq++; o.items = []; o.loading = false; o.lastKey = null; renderOnlineCats(); refresh(); return; }
  if (reset) o.lastKey = key;
  const seq = ++o.seq, words = webQuery(o.query), { exc, cmp } = parseQuery(o.query);
  o.loading = !!(words || o.cat || browse);
  if (reset) renderOnlineCats();
  refresh({ keepSel: !reset });
  if (!o.loading) { o.total = 0; o.usedSources = []; o.warnings = []; refresh({ keepSel: true }); return; } // only "-word" or "<3s": your own sounds
  // Results you saved earlier are already among your own sounds: they're listed once.
  const mine = new Set(S.own.list.map((f) => f.path));
  const wanted = (i) => !(i.localPath && mine.has(i.localPath)) && !cmp.some((c) => i.duration == null || (c.op === '<' ? i.duration >= c.v : i.duration <= c.v))
    && !(exc.length && exc.some((t) => `${i.title} ${(i.tags || []).join(' ')}`.toLowerCase().replace(/[_\-./\\]+/g, ' ').includes(t)));
  const base = { query: words, category: o.category, commercial: o.commercial, filters: activeFilters(), cat: o.cat || (words ? null : browse) };
  if (reset) {
    o.plan = await api.planSources({ ...base, sources: o.sources });
    if (seq !== o.seq) return;
    o.src = Object.fromEntries(o.plan.map((id) => [id, { page: 1, more: true, total: 0, asked: false }]));
    o.usedSources = []; o.warnings = []; o.failures = [];
  }
  const todo = o.plan.filter((id) => (reset ? true : o.src[id].more));
  if (!reset) todo.forEach((id) => o.src[id].page++);
  let pending = todo.length;
  await Promise.all(todo.map(async (id) => {
    const st = o.src[id];
    const res = await api.searchOnline({ ...base, sources: [id], page: st.page });
    if (seq !== o.seq) return; // a newer search started
    pending--;
    if (res.error) { st.more = false; if (st.page === 1) o.failures.push(`${srcName(id)}: ${res.error}`); }
    else {
      const seen = new Set(o.items.map((i) => i.dup || i.id));
      o.items.push(...res.items.filter((i) => !seen.has(i.dup || i.id) && wanted(i)).map((i) => {
        const r = S.classify({ name: i.title, text: (i.tags || []).join(' '), kind: i.category === 'music' ? 'music' : 'sfx' });
        return { ...i, kind: 'online', isMusic: r.kind === 'music', cats: r.cats };
      }));
      st.more = res.hasMore; st.total = res.total || res.items.length;
      if (!o.usedSources.includes(srcName(id))) o.usedSources.push(srcName(id));
    }
    o.loading = pending > 0;
    o.hasMore = o.plan.some((x) => o.src[x].more);
    o.total = o.plan.reduce((n, x) => n + o.src[x].total, 0);
    // Only an error if nothing at all came back; otherwise a note about the sources that failed.
    const allFailed = !o.loading && !o.items.length && o.failures.length && o.failures.length === o.plan.length;
    o.error = allFailed ? o.failures[0].replace(/^[^:]+: /, '') : null;
    o.needsKey = !!o.error && /needs a free/i.test(o.error);
    o.warnings = allFailed ? [] : o.failures;
    refresh({ keepSel: true });
    setTimeout(() => wantThumbs(o.items, false), 0);
  }));
}
function loadMoreOnline() { searchOnline(false); }

async function downloadItem(it, { quiet = false } = {}) {
  if (it.localPath) return it.localPath;
  if (S.downloading.has(it.id)) return null;
  S.downloading.add(it.id);
  renderRows();
  try {
    const entry = await api.download({ ...it, sbCat: catOf(it) });
    S.downloadInfo[entry.path] = { kind: it.isMusic ? 'music' : 'sfx', cat: catOf(it) };
    it.localPath = entry.path;
    it.localUrl = entry.url;
    const f = prepFile(entry);
    if (!S.byPath.has(f.path)) { S.files.push(f); S.byPath.set(f.path, f); }
    if (S.tab === 'online') S.online.savedHere.add(f.path);
    const fav = S.onlineFavs.get(it.id);
    if (fav) { // a favorite online: the downloaded file is one too
      fav.localPath = entry.path; fav.localUrl = entry.url;
      if (!S.favorites.has(f.path)) S.favorites = new Set(await api.toggleFav(f.path));
    }
    if (!quiet) toast(`Saved “${it.title}” · ${it.license}`, 'ok');
    renderTree();
    if (S.tab === 'library') refresh({ keepSel: true });
    return it.localPath;
  } catch (e) {
    toast(`Download failed: ${e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'err');
    return null;
  } finally {
    S.downloading.delete(it.id);
    renderRows();
    if (it.localPath) { const d = rowStar(it, '.dl.done'); if (d) d.classList.add('just-done'); } // the tick draws itself
    updatePlayerButtons();
  }
}

// ---------- selection ----------
function selectedItems() {
  if (!S.sel.size && S.current) return [S.current];
  return [...S.sel].sort((a, b) => a - b).map((i) => S.list[i]).filter(Boolean);
}

function setCursor(i, { extend = false, toggle = false, play } = {}) {
  if (i < 0 || i >= S.list.length) return;
  if (extend && S.anchor >= 0) {
    S.sel.clear();
    const [a, b] = S.anchor < i ? [S.anchor, i] : [i, S.anchor];
    for (let k = a; k <= b; k++) S.sel.add(k);
  } else if (toggle) {
    S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i);
    S.anchor = i;
  } else {
    S.sel.clear(); S.sel.add(i); S.anchor = i;
  }
  S.cursor = i;
  ensureVisible(i);
  const it = S.list[i];
  if (!S.current || S.current.id !== it.id) load(it, play ?? S.settings.autoplay);
  renderRows();
  renderStatus();
}

function ensureVisible(i) {
  const list = $('#list');
  const y = rowTop(i), first = y - S.heads.filter((h) => h.at === i).length * HEAD_H; // the first row brings its heading along
  if (first < list.scrollTop) list.scrollTop = first;
  else if (y + ROW_H > list.scrollTop + list.clientHeight) list.scrollTop = y + ROW_H - list.clientHeight;
}

// ---------- player ----------
const audio = new Audio();
audio.preload = 'auto';
let peaks = null, loadToken = 0, actx = null;
let curBuffer = null;            // decoded audio of the current sound, used for scrubbing
const peakCache = new Map();
const bufCache = new Map();      // a few recent decoded sounds, so re-selecting is instant
const remember = (map, k, v, max) => { map.delete(k); map.set(k, v); if (map.size > max) map.delete(map.keys().next().value); };
// Decoded sounds take a lot of memory (10 minutes of stereo ≈ 200 MB): keep up to 6, within ~400 MB.
const abBytes = (ab) => ab.length * ab.numberOfChannels * 4;
function rememberBuffer(k, ab) {
  remember(bufCache, k, ab, 6);
  let total = 0; for (const b of bufCache.values()) total += abBytes(b);
  for (const [key, b] of bufCache) { if (total <= 400e6 || bufCache.size <= 1) break; bufCache.delete(key); total -= abBytes(b); }
}

function srcFor(it) {
  if (it.kind === 'local') return { url: it.url, bytes: { path: it.path } };
  if (it.localPath) return { url: it.localUrl || null, bytes: { path: it.localPath } };
  return { url: it.previewUrl, bytes: { url: it.previewUrl } };
}

async function load(it, autoplay) {
  S.current = it;
  const tok = ++loadToken;
  const src = srcFor(it);
  audio.src = src.url || it.previewUrl || '';
  audio.loop = $('#loopBtn').classList.contains('on');
  if (autoplay) audio.play().catch(() => {});
  $('#nowTitle').textContent = it.kind === 'local' ? it.name : it.title;
  $('#nowTitle').title = it.kind === 'local' ? it.path : it.title;
  $('#nowMeta').textContent = metaLine(it);
  updatePlayerButtons();
  peaks = peakCache.get(it.id) || null;
  curBuffer = bufCache.get(it.id) || null;
  api.cancelAudio(); // stop fetching the previous sound
  const streamed = !!src.bytes.url;
  // Long online sounds aren't downloaded a second time: tens of MB for the waveform alone.
  // The row's waveform stands in for the big one, and the meters rest.
  const whole = !streamed || it.duration == null || it.duration <= ONLINE_FULL_MAX_S;
  if (!peaks && !whole && thumbs.has(it.id)) peaks = peaksFromThumb(thumbs.get(it.id));
  setMetersAvailable(whole || !!curBuffer);
  drawWave();
  if (!curBuffer && whole) {
    try {
      if (streamed) { // let the stream start first: it shouldn't share the connection with this copy
        await firstEvent(audio, ['playing', 'canplay', 'error'], 2500);
        if (tok !== loadToken) return;
      }
      const buf = await api.audioBytes(streamed ? { ...src.bytes, slot: 'player', max: ONLINE_FULL_MAX_BYTES } : src.bytes);
      if (tok !== loadToken) return;
      if (!buf) { if (streamed) { setMetersAvailable(false); if (!peaks && thumbs.has(it.id)) { peaks = peaksFromThumb(thumbs.get(it.id)); drawWave(); } } return; }
      actx = actx || new AudioContext();
      const ab = await actx.decodeAudioData(buf);
      if (tok !== loadToken) return;
      curBuffer = ab;
      rememberBuffer(it.id, ab);
      if (!peaks || peaks.fromRow) { peaks = computePeaks(ab, 2048); remember(peakCache, it.id, peaks, 300); }
      if (!thumbs.has(it.id)) {
        const t = thumbFromPeaks(peaks); setThumb(it.id, t);
        if (it.kind === 'local') api.putThumb(it.path, thumbToB64(t)); else api.putOnlineThumb(it.id, thumbToB64(t));
      }
      if (it.duration == null || it.duration === 0) { it.duration = ab.duration; $('#nowMeta').textContent = metaLine(it); renderRows(); }
      drawWave();
    } catch { /* undecodable: the clip is drawn without a waveform */ }
  }
}

const ONLINE_FULL_MAX_S = 600;           // online sounds up to 10 minutes get a full waveform, meters and scrub audio
const ONLINE_FULL_MAX_BYTES = 20e6;
const firstEvent = (el, names, ms) => new Promise((resolve) => {
  const done = () => { clearTimeout(t); names.forEach((n) => el.removeEventListener(n, done)); resolve(); };
  const t = setTimeout(done, ms); names.forEach((n) => el.addEventListener(n, done));
});
// The 200-point row waveform as player peaks (one merged channel).
function peaksFromThumb(t) {
  const n = t.length / 2, min = new Float32Array(n), max = new Float32Array(n);
  for (let i = 0; i < n; i++) { min[i] = t[i * 2] / 127; max[i] = t[i * 2 + 1] / 127; }
  return { n, chans: [{ min, max }], fromRow: true };
}
function setMetersAvailable(ok) {
  const m = $('#meters'); m.classList.toggle('na', !ok);
  m.title = ok ? 'Level (left / right)' : 'Levels show for online sounds up to 10 minutes long, and for anything you\'ve downloaded';
}

function metaLine(it) {
  const chip = $('#nowChip'); chip.style.background = clipColor(it); chip.title = catOf(it) ? catById(catOf(it)).name : '';
  if (it.kind === 'local') {
    const sr = it.sampleRate ? (it.sampleRate / 1000).toFixed(1).replace(/\.0$/, '') + ' kHz' : '';
    const ch = it.channels ? (it.channels === 1 ? 'mono' : it.channels === 2 ? 'stereo' : it.channels + ' ch') : '';
    return [sr, it.bits ? it.bits + '-bit' : '', ch, it.ext.toUpperCase(), fmtSize(it.size)].filter(Boolean).join(', ');
  }
  return [it.creator || 'Unknown', it.license, it.sourceLabel].filter(Boolean).join(', ');
}

// Per-channel min/max envelope at true level, like Resolve's clip waveforms.
function computePeaks(ab, n) {
  const chans = [];
  const nc = Math.min(ab.numberOfChannels, 2);
  for (let c = 0; c < nc; c++) {
    const d = ab.getChannelData(c);
    const step = Math.max(1, d.length / n);
    const stride = Math.max(1, Math.floor(step / 96)); // sample long files sparsely
    const min = new Float32Array(n), max = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let lo = 0, hi = 0;
      const a = Math.floor(i * step), b = Math.min(d.length, Math.floor((i + 1) * step));
      for (let k = a; k < b; k += stride) { const v = d[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      min[i] = lo; max[i] = hi;
    }
    chans.push({ min, max });
  }
  return { n, chans };
}

let hoverX = null;
// Waveform colours come from the current theme.
let C = {};
function readThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  C = { accent: v('--accent'), accent2: v('--accent-2'), bar: v('--wave-bar'), empty: v('--wave-empty'), hover: v('--wave-hover'), text: v('--text'), meterBg: v('--meter-bg') };
}
// Appearance (Settings → General): dark, light, or the computer's own setting (and following it when it changes).
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const resolveTheme = (t) => (t === 'system' ? (systemDark.matches ? 'dark' : 'light') : t === 'light' ? 'light' : 'dark');
systemDark.addEventListener('change', () => { if (S.settings && S.settings.theme === 'system') applyTheme('system'); });
function applyTheme(setting) {
  const theme = resolveTheme(setting);
  const root = document.documentElement;
  root.classList.add('theme-switching'); // every colour changes at once, nothing fades on its own
  root.dataset.theme = theme;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  $('#themeBtn').title = theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
  readThemeColors();
  drawWave();
}
function curDuration() { return audio.duration || (curBuffer && curBuffer.duration) || (S.current && S.current.duration) || 0; }

// The whole sound as one filled waveform (left and right merged, so it reads at full height);
// the played part in orange.
function monoPeaks(pk) {
  if (!pk || pk.chans.length === 1) return pk;
  if (pk.mono) return pk.mono;
  const min = new Float32Array(pk.n), max = new Float32Array(pk.n);
  for (const ch of pk.chans) for (let k = 0; k < pk.n; k++) { if (ch.min[k] < min[k]) min[k] = ch.min[k]; if (ch.max[k] > max[k]) max[k] = ch.max[k]; }
  return (pk.mono = { n: pk.n, chans: [{ min, max }] });
}
function paintWaveform(g, w, h, { pad = 3, playhead = true, bar = C.bar } = {}) {
  const dur = curDuration();
  const mp = monoPeaks(peaks);
  let peak = 0;
  if (mp) for (const ch of mp.chans) for (let k = 0; k < mp.n; k++) peak = Math.max(peak, -ch.min[k], ch.max[k]);
  const gain = peak ? Math.min(24, 1 / peak) : 1; // same full-height scaling as the list
  const progX = dur ? (audio.currentTime / dur) * w : 0;
  const top = pad, laneH = h - pad * 2;
  for (let c = 0; c < 1; c++) {
    const mid = top + laneH / 2;
    const amp = laneH / 2 - 0.5;
    if (!mp) { g.fillStyle = C.empty; g.fillRect(0, Math.round(mid) - 0.5, w, 1); continue; }
    const { min, max } = mp.chans[c];
    const n = mp.n, cols = Math.max(1, Math.round(w));
    const lo = new Float32Array(cols);
    const path = new Path2D();
    for (let px = 0; px < cols; px++) {
      const a = Math.floor(px / cols * n), b = Math.max(a + 1, Math.floor((px + 1) / cols * n));
      let hi = 0, l = 0;
      for (let k = a; k < b && k < n; k++) { if (max[k] > hi) hi = max[k]; if (min[k] < l) l = min[k]; }
      lo[px] = l;
      const y = mid - Math.max(0.5, Math.min(1, hi * gain) * amp);
      px === 0 ? path.moveTo(px, y) : path.lineTo(px, y);
    }
    for (let px = cols - 1; px >= 0; px--) path.lineTo(px, mid + Math.max(0.5, Math.min(1, -lo[px] * gain) * amp));
    path.closePath();
    g.fillStyle = bar; g.fill(path);
    if (progX > 0) { g.save(); g.beginPath(); g.rect(0, 0, progX, h); g.clip(); g.fillStyle = C.accent; g.fill(path); g.restore(); }
  }
  if (dur && playhead) { g.fillStyle = C.accent2; g.fillRect(Math.round(progX), 0, 1, h); }
}

function drawWave() {
  const cv = $('#wave');
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  cv.parentElement.classList.toggle('tight', w < 300); // too narrow for both timecodes
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  paintWaveform(g, w, h);
  if (hoverX != null) { g.fillStyle = C.hover; g.fillRect(hoverX, 0, 1, h); }
  $('#tCur').textContent = fmtMs(audio.currentTime || 0);
  $('#tDur').textContent = fmtMs(curDuration());
  if (S.settings.showTimecode !== false) { $('#tcCur').textContent = fmtTC(audio.currentTime || 0); $('#tcDur').textContent = fmtTC(curDuration()); }
  updateRowProgress();
  drawMeters();
}

// Timecode like Resolve's viewer, at the frame rate chosen in Settings: HH:MM:SS:FF,
// or HH:MM:SS;FF for drop-frame (29.97 / 59.94 DF skip frame numbers, not frames).
const FRAME_RATES = {
  '23.976': { fps: 24000 / 1001, base: 24 }, '24': { fps: 24, base: 24 }, '25': { fps: 25, base: 25 },
  '29.97df': { fps: 30000 / 1001, base: 30, df: 2 }, '29.97': { fps: 30000 / 1001, base: 30 }, '30': { fps: 30, base: 30 },
  '50': { fps: 50, base: 50 }, '59.94df': { fps: 60000 / 1001, base: 60, df: 4 }, '59.94': { fps: 60000 / 1001, base: 60 }, '60': { fps: 60, base: 60 },
};
function applyTimecode() { document.body.classList.toggle('show-tc', S.settings.showTimecode !== false); drawWave(); }
function fmtTC(t) {
  const r = FRAME_RATES[S.settings.fps] || FRAME_RATES['24'], p = (n) => String(n).padStart(2, '0');
  let f = Math.floor((t || 0) * r.fps + 1e-6);
  if (r.df) { // standard drop-frame: skip df frame numbers each minute, except every 10th minute
    const per10 = r.base * 600 - r.df * 9, perMin = r.base * 60 - r.df;
    const tens = Math.floor(f / per10), rem = f % per10;
    f += r.df * 9 * tens + (rem > r.df ? r.df * Math.floor((rem - r.df) / perMin) : 0);
  }
  const b = r.base;
  return `${p(Math.floor(f / (b * 3600)))}:${p(Math.floor(f / (b * 60)) % 60)}:${p(Math.floor(f / b) % 60)}${r.df ? ';' : ':'}${p(f % b)}`;
}

// Player time: minutes, seconds and milliseconds, like sound-library apps (0:02.135; 1:02:03.000 past an hour).
function fmtMs(t) {
  const ms = Math.max(0, Math.round((t || 0) * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, f = ms % 1000;
  const p2 = (n) => String(n).padStart(2, '0');
  return (h ? `${h}:${p2(m)}` : `${m}`) + `:${p2(sec)}.${String(f).padStart(3, '0')}`;
}

// L/R peak meters from the decoded audio at the playhead (-60..0 dBFS), with a slow fall.
const meter = { lv: [0, 0], hold: [0, 0] };
function drawMeters() {
  const cv = $('#meters'); if (!cv) return;
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const live = curBuffer && !audio.paused;
  for (let c = 0; c < 2; c++) {
    let pk = 0;
    if (live) {
      const d = curBuffer.getChannelData(Math.min(c, curBuffer.numberOfChannels - 1)), sr = curBuffer.sampleRate;
      const end = Math.floor(audio.currentTime * sr), start = Math.max(0, end - Math.floor(sr * 0.05));
      for (let k = start; k < end && k < d.length; k += 4) { const v = Math.abs(d[k]); if (v > pk) pk = v; }
    }
    const db = pk > 0 ? 20 * Math.log10(pk) : -90, v = Math.max(0, Math.min(1, (db + 60) / 60));
    meter.lv[c] = v > meter.lv[c] ? v : meter.lv[c] * 0.9;
    meter.hold[c] = Math.max(meter.lv[c], meter.hold[c] - 0.006);
  }
  const bw = (w - 3) / 2, grad = g.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, '#3fae5f'); grad.addColorStop(0.7, '#3fae5f'); grad.addColorStop(0.85, '#d9b23a'); grad.addColorStop(1, '#e0533f');
  for (let c = 0; c < 2; c++) {
    const x = c * (bw + 3);
    g.fillStyle = C.meterBg || 'rgba(127,127,127,.15)'; g.fillRect(x, 0, bw, h);
    const lh = Math.round(meter.lv[c] * h); g.fillStyle = grad; g.fillRect(x, h - lh, bw, lh);
    if (meter.hold[c] > 0.02) { g.fillStyle = meter.hold[c] > 0.97 ? '#e0533f' : C.text || '#ddd'; g.fillRect(x, Math.round(h - meter.hold[c] * h), bw, 1); }
  }
  if (!live && (meter.lv[0] > 0.01 || meter.lv[1] > 0.01 || meter.hold[0] > 0.02 || meter.hold[1] > 0.02)) requestAnimationFrame(drawMeters); // let them fall
}

function tick() { drawWave(); if (!audio.paused) requestAnimationFrame(tick); }
const setPlayIcon = (playing) => {
  $('#playBtn').classList.toggle('playing', playing);
  document.body.classList.toggle('is-playing', playing);
};

audio.addEventListener('play', () => { setPlayIcon(true); requestAnimationFrame(tick); });
audio.addEventListener('pause', () => { setPlayIcon(false); drawWave(); });
audio.addEventListener('ended', () => { setPlayIcon(false); drawWave(); });
audio.addEventListener('loadedmetadata', drawWave);
// Part-way through the current sound (not at the start, not finished): the row button shows ⏮.
const updateAlong = () => document.body.classList.toggle('is-along', !!S.current && !audio.ended && audio.currentTime > 0.05);
['timeupdate', 'seeked', 'pause', 'play', 'ended', 'emptied', 'loadstart'].forEach((ev) => audio.addEventListener(ev, updateAlong));
audio.addEventListener('error', () => { if (S.current) $('#nowMeta').textContent = 'Preview unavailable for this file'; });

function togglePlay() {
  if (!S.current) { if (S.list.length) setCursor(0, { play: true }); return; }
  if (audio.paused) { if (audio.ended) audio.currentTime = 0; audio.play().catch(() => {}); } else audio.pause();
}

function updatePlayerButtons() {
  const it = S.current;
  const online = it && it.kind === 'online';
  $('#dragChip').classList.toggle('disabled', !it);
  $('#restartBtn').disabled = !it;
  $('#poolBtn').disabled = !it;
  $('#headBtn').disabled = !it;
  const m = $('#moreMenu');
  m.querySelector('[data-act=download]').disabled = !online || !!it.localPath;
  m.querySelector('[data-act=download]').textContent = online && it.localPath ? 'Downloaded ✓' : 'Download';
  m.querySelector('[data-act=reveal]').disabled = !it || (online && !it.localPath);
  m.querySelector('[data-act=credit]').disabled = !online;
  m.querySelector('[data-act=page]').disabled = !online || !it.pageUrl;
  m.querySelector('[data-act=fav]').disabled = !it;
}

// ---------- waveform thumbnails in the list ----------
// Same look as the player: grey filled outline, orange up to the playhead on the playing row.
const TH_N = 200;
const thumbs = new Map();       // id -> Int8Array [min0,max0,min1,max1,…] at true level
const thumbPaths = new Map();   // id -> SVG path (cached)
const thumbAsked = new Set(), thumbFailed = new Set();
const decodeQ = { hi: [], lo: [], busy: false };

const b64ToThumb = (b64) => { const bin = atob(b64), t = new Int8Array(bin.length); for (let i = 0; i < bin.length; i++) t[i] = (bin.charCodeAt(i) << 24) >> 24; return t; };
const thumbToB64 = (t) => { let s = ''; for (let i = 0; i < t.length; i++) s += String.fromCharCode(t[i] & 255); return btoa(s); };
const q127 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));

function thumbFromBuffer(ab) {
  const t = new Int8Array(TH_N * 2), nc = Math.min(ab.numberOfChannels, 2);
  for (let c = 0; c < nc; c++) {
    const d = ab.getChannelData(c), step = d.length / TH_N, stride = Math.max(1, Math.floor(step / 128));
    for (let i = 0; i < TH_N; i++) {
      let lo = 0, hi = 0;
      for (let k = Math.floor(i * step), e = Math.min(d.length, Math.floor((i + 1) * step)); k < e; k += stride) { const v = d[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      t[i * 2] = Math.min(t[i * 2], q127(lo)); t[i * 2 + 1] = Math.max(t[i * 2 + 1], q127(hi));
    }
  }
  return t;
}
function thumbFromPeaks(pk) {
  const t = new Int8Array(TH_N * 2);
  for (const { min, max } of pk.chans) {
    for (let i = 0; i < TH_N; i++) {
      for (let k = Math.floor(i * pk.n / TH_N), e = Math.floor((i + 1) * pk.n / TH_N); k < e; k++) {
        t[i * 2] = Math.min(t[i * 2], q127(min[k])); t[i * 2 + 1] = Math.max(t[i * 2 + 1], q127(max[k]));
      }
    }
  }
  return t;
}
// 0..1 heights (e.g. read from an image or Jamendo's peaks) → symmetric thumbnail
function thumbFromHeights(hts) {
  const t = new Int8Array(TH_N * 2);
  for (let i = 0; i < TH_N; i++) {
    const a = Math.floor(i * hts.length / TH_N), b = Math.max(a + 1, Math.floor((i + 1) * hts.length / TH_N));
    let m = 0; for (let k = a; k < b && k < hts.length; k++) m = Math.max(m, hts[k]);
    t[i * 2] = -q127(m); t[i * 2 + 1] = q127(m);
  }
  return t;
}

function setThumb(id, t) {
  thumbs.set(id, t); thumbPaths.delete(id); scheduleRowRender();
  if (S.current && S.current.id === id && !peaks && !curBuffer) { peaks = peaksFromThumb(t); drawWave(); } // long sound playing: its waveform just arrived
}
let rowRenderQueued = false;
function scheduleRowRender() { if (!rowRenderQueued) { rowRenderQueued = true; requestAnimationFrame(() => { rowRenderQueued = false; renderRows(); }); } }

function thumbPath(id) {
  let d = thumbPaths.get(id); if (d) return d;
  // Scaled to full height (up to 24x) so quiet sounds stay readable, as in pro librarians.
  const t = thumbs.get(id); let peak = 0; for (let k = 0; k < t.length; k++) peak = Math.max(peak, Math.abs(t[k]));
  const gain = peak ? Math.min(24, 127 / peak) : 1;
  const y = (v, sign) => (20 + sign * Math.max(0.5, Math.min(1, Math.abs(v) * gain / 127) * 19)).toFixed(1);
  d = `M0 ${y(t[1], -1)}`;
  for (let i = 1; i < TH_N; i++) d += `L${i} ${y(t[i * 2 + 1], -1)}`;
  for (let i = TH_N - 1; i >= 0; i--) d += `L${i} ${y(t[i * 2], 1)}`;
  d += 'Z';
  thumbPaths.set(id, d);
  return d;
}

function thumbHtml(it, isCur) {
  const has = thumbs.has(it.id);
  const failed = !has && thumbFailed.has(it.id);
  const tip = failed ? 'No waveform available · click to play from here, drag to scrub' : 'Click to play from here · drag to scrub';
  let svg;
  if (!has) svg = `<svg viewBox="0 0 199 40" preserveAspectRatio="none"><line class="tw-empty${failed ? '' : ' loading'}" x1="0" y1="20" x2="199" y2="20" vector-effect="non-scaling-stroke"/></svg>`;
  else {
    const d = thumbPath(it.id);
    svg = `<svg viewBox="0 0 199 40" preserveAspectRatio="none"><path class="tw-base" d="${d}"/>` +
      (isCur ? `<clipPath id="tw-clip"><rect class="tw-prog" x="0" y="0" width="0" height="40"/></clipPath><path class="tw-played" d="${d}" clip-path="url(#tw-clip)"/>` : '') +
      `</svg>`;
  }
  return `<div class="wave-cell"><button class="row-play" data-act="rowplay" title="Play from the start">${ROW_PLAY_ICONS}</button>` +
    `<div class="thumb${has ? '' : ' no-wave'}" title="${tip}">${svg}${isCur ? '<i class="tw-head"></i>' : ''}</div></div>`;
}
// ▶ at the start; ⏮ once the sound is part-way through, playing or paused (CSS, from the body's is-along class).
const ROW_PLAY_ICONS =
  '<svg class="i-rplay" viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7 4.6v14.8a.6.6 0 0 0 .92.5l11.3-7.4a.6.6 0 0 0 0-1L7.92 4.1a.6.6 0 0 0-.92.5z"/></svg>' +
  '<svg class="i-rback" viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 5h2.4v14H6z"/><path d="M19 5.6v12.8a.6.6 0 0 1-.92.5L9.5 12.5a.6.6 0 0 1 0-1L18.08 5.1a.6.6 0 0 1 .92.5z"/></svg>';

// Row button: plays that sound from the start (on the current sound too, wherever it is).
function rowPlay(i) {
  const it = S.list[i]; if (!it) return;
  if (!S.sel.has(i) || S.sel.size > 1) { S.sel.clear(); S.sel.add(i); S.anchor = i; }
  S.cursor = i;
  if (S.current && S.current.id === it.id) restart(); // ▶ or ⏮, it always plays from the start
  else load(it, true).then(renderRows);
  renderRows(); renderStatus();
}

// Orange progress + playhead on the playing row, kept in step with the player.
function updateRowProgress() {
  const th = S.current && $('#rows .row.cur .thumb'); if (!th) return;
  const dur = curDuration(), f = dur ? Math.min(1, (audio.currentTime || 0) / dur) : 0;
  const r = th.querySelector('.tw-prog'); if (r) r.setAttribute('width', (f * 199).toFixed(2));
  const hd = th.querySelector('.tw-head'); if (hd) { hd.style.left = (f * 100) + '%'; hd.hidden = !dur; }
}

// Ask for thumbnails of these items (visible rows first, then the rest in the background).
async function wantThumbs(items, visible) {
  const local = [], online = [];
  for (const it of items) {
    if (!it || thumbs.has(it.id) || thumbFailed.has(it.id)) continue;
    if (it.kind === 'local') { if (!thumbAsked.has(it.id)) { thumbAsked.add(it.id); local.push(it.path); } else if (visible) promote(it.path); }
    else if (!thumbAsked.has(it.id)) { thumbAsked.add(it.id); online.push(it); }
    else if (visible) { const k = onlineQ.lo.indexOf(it); if (k >= 0) { onlineQ.lo.splice(k, 1); onlineQ.hi.push(it); } }
  }
  for (let i = 0; i < local.length; i += 400) {
    const r = await api.getThumbs(local.slice(i, i + 400));
    for (const [p, b64] of Object.entries(r.ready)) setThumb(p, b64ToThumb(b64));
    for (const p of r.decode) (visible ? decodeQ.hi : decodeQ.lo).push(p);
  }
  pumpDecode();
  if (online.length) {
    const cached = await api.getOnlineThumbs(online.map((it) => it.id));
    for (const it of online) {
      if (cached[it.id]) setThumb(it.id, b64ToThumb(cached[it.id]));
      else (visible ? onlineQ.hi : onlineQ.lo).push(it);
    }
    pumpOnline();
  }
}

// Online results: Jamendo peaks → Freesound image → Openverse waveform service →
// (short sounds only) download the preview and decode it. Four at a time, cached on disk.
const onlineQ = { hi: [], lo: [], running: 0, pausedUntil: 0 };
const ovId = (it) => it.id.startsWith('openverse:') ? it.id.slice(10) : null;
function pumpOnline() {
  while (onlineQ.running < 4) {
    const it = onlineQ.hi.shift() || onlineQ.lo.shift();
    if (!it) return;
    if (thumbs.has(it.id)) continue;
    onlineQ.running++;
    onlineThumb(it).finally(() => { onlineQ.running--; pumpOnline(); });
  }
}
const previewSlots = (() => { let n = 0; const q = []; const next = () => { if (n < 2 && q.length) { n++; const [fn, res] = q.shift(); fn().then(res, () => res(null)).finally(() => { n--; next(); }); } };
  return (fn) => new Promise((res) => { q.push([fn, res]); next(); }); })();
async function onlineThumb(it) {
  let t = null;
  if (it.waveformPeaks) t = thumbFromHeights(it.waveformPeaks);
  if (!t && it.waveformImage) t = await imageThumb(it);
  if (!t && ovId(it) && Date.now() > onlineQ.pausedUntil) {
    const r = await api.openverseWaveform(ovId(it));
    if (r.points) t = thumbFromHeights(r.points);
    else if (r.limited) { onlineQ.pausedUntil = Date.now() + 60000; thumbAsked.delete(it.id); return; } // try again later
  }
  if (!t && it.previewUrl && (it.duration == null || it.duration <= 120)) {
    try {
      // ≤ 4 MB, just for the shape; two at a time, so they never crowd out the player
      const buf = await previewSlots(() => api.audioBytes({ url: it.previewUrl, max: 4e6 }));
      if (buf) { actx = actx || new AudioContext(); t = thumbFromBuffer(await actx.decodeAudioData(buf)); }
    } catch {}
  }
  if (!t && ovId(it) && Date.now() < onlineQ.pausedUntil) {
    // Openverse asked us to slow down and this one is too long to download: try again after the pause.
    setTimeout(() => { thumbAsked.delete(it.id); wantThumbs([it], false); }, onlineQ.pausedUntil - Date.now() + 1000);
    return;
  }
  if (!t) { thumbFailed.add(it.id); scheduleRowRender(); return; }
  setThumb(it.id, t);
  api.putOnlineThumb(it.id, thumbToB64(t));
}
function promote(p) { const k = decodeQ.lo.indexOf(p); if (k >= 0) { decodeQ.lo.splice(k, 1); decodeQ.hi.push(p); } }
api.on('thumbs:ready', (batch) => {
  for (const [p, b64] of Object.entries(batch)) {
    if (b64) setThumb(p, b64ToThumb(b64)); else decodeQ.lo.push(p); // not a WAV we can read directly
  }
  pumpDecode();
});

// Non-WAV files: decode one at a time with Web Audio, then cache on disk.
async function pumpDecode() {
  if (decodeQ.busy) return;
  decodeQ.busy = true;
  for (;;) {
    const p = decodeQ.hi.shift() || decodeQ.lo.shift();
    if (!p) break;
    if (thumbs.has(p) || thumbFailed.has(p)) continue;
    try {
      const buf = await api.audioBytes({ path: p });
      if (!buf) { thumbFailed.add(p); continue; }
      actx = actx || new AudioContext();
      const t = thumbFromBuffer(await actx.decodeAudioData(buf));
      setThumb(p, t);
      api.putThumb(p, thumbToB64(t));
    } catch { thumbFailed.add(p); }
    await new Promise((r) => setTimeout(r, 8)); // stay out of the way of scrolling and playback
  }
  decodeQ.busy = false;
}

// Freesound: read the waveform image it provides and redraw it in our style.
async function imageThumb(it) {
  try {
    const buf = await api.imageBytes(it.waveformImage); if (!buf) return null;
    const bmp = await createImageBitmap(new Blob([buf]));
    const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const { data, width, height } = g.getImageData(0, 0, bmp.width, bmp.height);
    const px = (x, y) => (y * width + x) * 4, bg = px(1, 1);
    const isWave = (o) => (data[o + 3] > 40) !== (data[bg + 3] > 40) ||
      Math.abs(data[o] - data[bg]) + Math.abs(data[o + 1] - data[bg + 1]) + Math.abs(data[o + 2] - data[bg + 2]) > 90;
    const mid = height / 2, hts = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      let top = -1, bot = -1;
      for (let y = 0; y < height; y++) if (isWave(px(x, y))) { if (top < 0) top = y; bot = y; }
      hts[x] = top < 0 ? 0 : Math.min(1, Math.max(mid - top, bot - mid) / mid);
    }
    return thumbFromHeights(hts);
  } catch { return null; }
}

// ---------- click / scrub inside a row's waveform ----------
function seekTo(pos) {
  if (audio.readyState >= 1) { try { audio.currentTime = pos; } catch {} }
  else audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = pos; } catch {} }, { once: true });
}
function thumbDown(e, th) {
  e.preventDefault(); // also stops the row being dragged out to Resolve
  const row = th.closest('.row'), i = +row.dataset.i, it = S.list[i]; if (!it) return;
  const rect = th.getBoundingClientRect();
  $('#list').focus();
  const isCur = !!(S.current && S.current.id === it.id);
  if (!S.sel.has(i) || S.sel.size > 1) { S.sel.clear(); S.sel.add(i); S.anchor = i; }
  S.cursor = i;
  let pos = null, moved = false, lastGrain = 0, ready = isCur, released = false, lastX = e.clientX;
  const startX = e.clientX;
  const at = (x) => {
    const dur = curDuration() || it.duration || 0; if (!dur) return;
    pos = Math.min(dur, Math.max(0, (x - rect.left) / rect.width * dur));
    if (ready) { seekTo(pos); drawWave(); }
  };
  const finish = () => {
    if (pos != null) seekTo(pos);
    audio.play().catch(() => {}); // a click or a drag: play from where you let go
    drawWave();
  };
  audio.pause();
  document.body.classList.add('scrubbing');
  at(e.clientX);
  if (!isCur) {
    load(it, false).then(() => { if (S.current !== it) return; ready = true; at(lastX); if (released) finish(); });
    renderRows();
  } else renderRows();
  const move = (ev) => {
    lastX = ev.clientX;
    if (!moved && Math.abs(ev.clientX - startX) < 3) return;
    moved = true;
    at(ev.clientX);
    const now = performance.now();
    if (ready && pos != null && now - lastGrain > 40) { lastGrain = now; playGrain(pos); }
  };
  const up = () => {
    window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
    document.body.classList.remove('scrubbing');
    released = true;
    if (ready) finish();
  };
  window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
}

// ---------- drag & resolve ----------
async function pathsFor(items, { download = false } = {}) {
  const out = [];
  for (const it of items) {
    const info = { duration: it.duration, sampleRate: it.sampleRate, channels: it.channels, music: (catOf(it) || '').startsWith('m-') || it.category === 'music' };
    if (it.kind === 'local') out.push({ path: it.path, ...info });
    else if (it.localPath) out.push({ path: it.localPath, ...info });
    else if (download) { const p = await downloadItem(it, { quiet: true }); if (p) out.push({ path: p, ...info }); }
  }
  return out;
}

function startDragFor(items, e) {
  e.preventDefault();
  const ready = items.filter((it) => it.kind === 'local' || it.localPath);
  const pending = items.filter((it) => it.kind === 'online' && !it.localPath);
  if (ready.length) api.startDrag(ready.map((it) => it.path || it.localPath));
  if (pending.length) {
    toast(`Downloading ${pending.length > 1 ? pending.length + ' sounds' : '“' + pending[0].title + '”'}… drag again when it says Saved.`);
    pending.forEach((it) => downloadItem(it));
  }
}

// ---------- editing software: which editor the deck sends to ----------
const HOST_FALLBACK = { id: 'resolve', name: 'DaVinci Resolve', short: 'Resolve', initials: 'DR', import: 'Import', playhead: true, note: '' };
let HOSTS = [HOST_FALLBACK];
const curHost = () => HOSTS.find((h) => h.id === S.settings.host) || HOSTS[0];
const hostIcon = (h, size) => h.icon ? `<img src="${h.icon}" width="${size}" height="${size}" alt="">` : `<span class="mono" style="width:${size}px;height:${size}px">${esc(h.initials)}</span>`;

async function loadHosts() {
  try { const r = await api.listHosts(); HOSTS = r.hosts; } catch {}
  applyHost();
}
function applyHost() {
  const h = curHost();
  $('#hostIc').innerHTML = hostIcon(h, 22);
  // Hover text: what each button does, for the editor you picked.
  const bin = S.settings.resolveBin || 'Soundbox';
  const where = h.id === 'resolve' ? `Resolve's Media Pool, in a bin called "${bin}"` : h.id === 'fcp' ? `Final Cut, in an event called "${bin}"` : `${h.short}, in a bin called "${bin}"`;
  $('#hostBtn').title = `Editor: ${h.name}. Click to choose which editing program Soundbox sends sounds to.`;
  $('#dragChip').title = `Drag: drag the selected sound onto ${h.short}'s timeline or into a bin (works with any editor). Online sounds are saved first.`;
  $('#poolBtn').hidden = !h.import; $('#poolText').textContent = h.import || '';
  $('#poolBtn').title = `Import${kh('import')}: adds the selected sounds to ${where}.`;
  $('#headBtn').hidden = !h.playhead;
  $('#headBtn').title = `Playhead${kh('playhead')}: places the selected sound at ${h.short}'s playhead, on the first free audio track.`;
  for (const id of ['hostBtn', 'dragChip', 'poolBtn', 'headBtn']) $('#' + id).setAttribute('aria-label', $('#' + id).title.split(':')[0]);
  document.body.dataset.host = h.id;
  renderHostMenu();
  if (window.Visuals) window.Visuals.hostChanged();
}
function renderHostMenu() {
  const sel = curHost().id;
  const caps = (h) => ['Drag and drop', h.import && 'Import', h.playhead && 'Playhead'].filter(Boolean).join(', ');
  const state = (h) => h.unavailable || (h.installed ? 'Installed' : 'Not found on this computer');
  const html = HOSTS.map((h) => `<button class="host-opt${h.id === sel ? ' on' : ''}${h.unavailable ? ' unavailable' : ''}" data-host="${h.id}" role="menuitemradio" aria-checked="${h.id === sel}">
      ${hostIcon(h, 28)}<span class="grow"><b>${esc(h.name)}</b><small>${esc(caps(h))}</small></span><em class="${h.installed ? 'yes' : ''}">${esc(state(h))}</em></button>`).join('') +
    `<p class="host-foot">${esc(curHost().note || '')}</p>`;
  for (const id of HOST_MENUS) $(id).innerHTML = html;
}
const HOST_MENUS = ['#hostMenu', '#visHostMenu']; // in the player, and in the visuals browser
async function pickHost(id) {
  S.settings = await api.setSettings({ host: id });
  applyHost();
  closeHostMenu();
  const h = curHost();
  toast(`Sending to ${h.name}. ${h.note}`, 'ok');
}
function closeHostMenu() { for (const id of HOST_MENUS) $(id).hidden = true; $$('.host-btn').forEach((b) => b.setAttribute('aria-expanded', 'false')); }
$('#hostBtn').addEventListener('click', async (e) => {
  e.stopPropagation();
  const open = $('#hostMenu').hidden;
  if (open) await loadHosts(); // re-detect: you may have installed an editor since
  $('#hostMenu').hidden = !open; $('#hostBtn').setAttribute('aria-expanded', String(open));
});
for (const id of HOST_MENUS) $(id).addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-host]'); if (b && !b.classList.contains('unavailable')) pickHost(b.dataset.host); });
document.addEventListener('click', closeHostMenu);

// Send the selected sounds to the chosen editor: 'import' or 'playhead'.
async function sendToHost(action) {
  const h = curHost();
  if ((action === 'import' && !h.import) || (action === 'playhead' && !h.playhead)) { toast(`${h.name}: ${h.note}`); return; }
  const items = selectedItems();
  if (!items.length) return;
  const files = await pathsFor(items, { download: true });
  if (!files.length) return;
  toast(action === 'playhead' ? `Placing at ${h.short}'s playhead…` : `Sending to ${h.short}…`);
  const r = await api.sendToHost({ host: h.id, action, files });
  toast(r.ok ? r.message : r.error, r.ok ? 'ok' : 'err');
}

async function copyCredit(it) {
  if (!it || !it.attribution) return;
  try { await navigator.clipboard.writeText(it.attribution); }
  catch {
    const ta = document.createElement('textarea'); ta.value = it.attribution; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  toast('Attribution copied to clipboard', 'ok');
}

async function toggleFav(it, { animate = false } = {}) {
  if (!it) return;
  const pop = animate && !(it.kind === 'online' ? S.onlineFavs.has(it.id) : S.favorites.has(it.path)); // only when it becomes a favorite
  if (it.kind === 'online') {
    // Keep the result itself (not what this window added to it), so it can be listed and played later.
    const { kind, cats, isMusic, localPath, localUrl, waveformPeaks, ...keep } = it;
    setOnlineFavs(await api.toggleOnlineFav(keep));
    if (S.tab === 'library' && S.view.type === 'fav') refresh({ keepSel: false }); else { renderRows(); renderStatus(); }
    if (pop) popStar(it);
    return;
  }
  if (it.kind !== 'local') return;
  S.favorites = new Set(await api.toggleFav(it.path));
  if (S.tab === 'library' && S.view.type === 'fav') refresh({ keepSel: false }); else { renderRows(); renderStatus(); }
  if (pop) popStar(it);
}

// Favorited with the mouse: the row's star pops (from the keyboard it just turns on).
function popStar(it) {
  const st = rowStar(it, '.star.on'); if (!st) return;
  st.classList.remove('pop'); void st.offsetWidth; st.classList.add('pop');
}
function rowStar(it, sel) {
  const i = S.list.indexOf(it);
  return i < 0 ? null : document.querySelector(`#rows .row[data-i="${i}"] ${sel}`);
}

// ---------- pages ----------
// The switch at the top left: the audio browser or the visuals browser. Both have the same pages:
// Browse (your folders and online together), Favorites, Downloaded and My folders.
let audioTab = 'online'; // where you were in the audio browser: going back to it brings you there
function showMode(mode, instant) {
  const b = $('#modeBtn'); b.classList.toggle('instant', instant); b.dataset.mode = mode;
  b.title = `You're in the ${mode} browser. Click to switch.`; b.setAttribute('aria-label', `Browser: ${mode === 'audio' ? 'Audio' : 'Visuals'}`);
  $$('#modeMenu .mode-card').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.mode === mode)));
}
function toggleModeMenu(open, instant = false) {
  $('#modeBtn').classList.toggle('instant', instant);
  showEl($('#modeMenu'), open, instant); $('#modeBtn').setAttribute('aria-expanded', String(open));
}
$('#modeBtn').addEventListener('click', (e) => {
  const open = $('#modeMenu').hidden, keys = e.detail === 0; // pressed with the keyboard: no animation, and start on the current one
  toggleModeMenu(open, keys);
  if (open && keys) $('#modeMenu [aria-checked="true"]').focus();
});
$('#modeMenu').addEventListener('click', (e) => {
  const c = e.target.closest('.mode-card'); if (!c) return;
  const keys = e.detail === 0, mode = c.dataset.mode;
  toggleModeMenu(false, keys);
  if (mode !== $('#modeBtn').dataset.mode) setTab(mode === 'audio' ? audioTab : 'visuals', !keys);
  if (keys) $('#modeBtn').focus();
});
$('#modeDd').addEventListener('keydown', (e) => {
  const cards = $$('#modeMenu .mode-card'), i = cards.indexOf(document.activeElement), open = !$('#modeMenu').hidden;
  if (e.key === 'Escape' && open) { toggleModeMenu(false, true); $('#modeBtn').focus(); }
  else if (/^Arrow/.test(e.key) && (open || e.key === 'ArrowDown')) {
    if (!open) toggleModeMenu(true, true);
    (i < 0 ? $('#modeMenu [aria-checked="true"]') : cards[(i + 1) % cards.length]).focus(); // there are two: every arrow goes to the other
  } else if (e.key === 'Tab' && open) { toggleModeMenu(false, true); return; }
  else if (!(open && (e.key === 'Enter' || e.key === ' '))) return; // these press the card, and don't reach the shortcuts
  else { e.stopPropagation(); return; }
  e.preventDefault(); e.stopPropagation();
});

function setTab(tab, animate = false) {
  const was = S.tab;
  S.tab = tab;
  if (tab !== 'visuals') audioTab = tab;
  showMode(tab === 'visuals' ? 'visuals' : 'audio', !animate);
  // Visuals has its own list, preview and search (visuals.js); the sound list and player step aside.
  const vis = tab === 'visuals';
  document.body.classList.toggle('tab-visuals', vis);
  $('#visuals').hidden = !vis; $('#visSide').hidden = !vis;
  $('#audSide').hidden = vis;
  if (was !== tab) closeFilterMenu(true);
  if (was === 'visuals' && !vis) window.Visuals.close();
  document.body.classList.toggle('tab-online', tab === 'online');
  if (vis) { closeSrcMenu(true); audio.pause(); window.Visuals.open(); return; }
  document.body.classList.toggle('has-cat', tab === 'online' && !!S.online.cat);
  const q = $('#q');
  q.value = tab === 'library' ? S.query : S.online.query;
  q.placeholder = tab === 'library' ? ownPlaceholder() : searchPlaceholder();
  $('#list').scrollTop = 0;
  if (tab === 'online') renderSources(); else { $('#catChip').hidden = true; renderOnlineCats(); renderTree(); }
  syncSeg();
  refresh();
}
const ownPlaceholder = () => (S.view.type === 'fav' ? 'Search your favorites…' : S.view.type === 'downloads' ? 'Search your downloads…' : `Search ${S.view.type === 'folder' ? 'this folder' : 'your folders'}…   e.g.  whoosh -reverse <3s`);

// My folders (all of it, a folder, a tag or a category), Favorites or Downloaded. Each has its own, empty
// search box; inside My folders your search goes along.
function showOwn(view, kind = 'all') {
  const page = (v) => (v.type === 'fav' || v.type === 'downloads' ? v.type : 'mine');
  localSearch.cancel();
  if (S.tab !== 'library' || page(view) !== page(S.view)) S.query = '';
  S.view = view; S.libKind = kind;
  setTab('library');
}
// Browse: its start page, a category, everything of one kind, or a search.
function openBrowse({ cat = null, kind = null, query = '' } = {}) {
  const o = S.online;
  o.query = query; o.cat = cat; o.browseAll = !!kind;
  if (cat) o.category = isMusicCat(cat) ? 'music' : 'sound_effect'; else if (kind) o.category = kind;
  setTab('online');
  searchOnline();
}
// The Browse button: back to the search you left; pressed while you're there, back to the start page.
function goBrowse() { if (S.tab === 'online') openBrowse(); else setTab('online'); }

async function rescan() {
  S.scanning = { count: 0 };
  renderStatus(); renderEmpty();
  const files = await api.scan();
  S.scanning = null;
  setFiles(files);
  setTimeout(() => wantThumbs(S.files, false), 1500); // the rest of the library, quietly
  renderTree();
  refresh({ keepSel: true });
}

async function addFolder() {
  const before = S.folders.length;
  S.folders = await api.addFolders();
  if (S.folders.length !== before) {
    const last = S.folders[S.folders.length - 1];
    S.expanded.add(last + '|');
    renderTree();
    await rescan();
    toast(`Indexed ${S.files.length.toLocaleString()} sounds`, 'ok');
  }
}

// ---------- settings ----------
async function refreshPremiereStatus() {
  const on = await api.premiereStatus();
  const el = $('#premiereStatus'); el.className = 'src-status ' + (on ? 'ok' : 'none'); el.textContent = on ? 'Panel connected' : 'Panel not open';
}
$('#installPremiere').addEventListener('click', async () => {
  const r = await api.installPremierePanel();
  toast(r.ok ? r.message : r.error, r.ok ? 'ok' : 'err');
});
const SETTING_FIELDS = ['freesoundKey', 'jamendoClientId', 'europeanaKey', 'xenocantoKey', 'pixabayKey', 'downloadDir', 'visualDir', 'pythonPath', 'resolveBin', 'fps', 'theme', 'startTab', 'dlFolders', 'fileTemplate', 'uiScale'];
// "library" and "online" are from before both became one browser.
const startPage = () => { const v = S.settings.startTab; return ['mine', 'visuals', 'visuals-mine'].includes(v) ? v : 'browse'; };
const FIELD_DEFAULTS = { uiScale: '1', fps: '24', theme: 'dark', startTab: 'browse', dlFolders: 'category', fileTemplate: '{title} - {creator} - {library}' };
const SETTING_CHECKS = { alwaysOnTop: false, showTimecode: true, watchFolders: true, commercialDefault: false }; // checkbox → its default
function fillSettingsForm() {
  const f = $('#settingsForm');
  for (const k of SETTING_FIELDS) f.elements[k].value = S.settings[k] != null && S.settings[k] !== '' ? String(S.settings[k]) : FIELD_DEFAULTS[k] || '';
  for (const [k, d] of Object.entries(SETTING_CHECKS)) f.elements[k].checked = S.settings[k] === undefined ? d : !!S.settings[k];
  f.elements.startTab.value = startPage();
  setNameTemplate(S.settings.fileTemplate || NAME_PRESETS[S.settings.fileNaming] || FIELD_DEFAULTS.fileTemplate);
  f.elements.nudge.value = String(stepSmall());
  f.elements.nudgeBig.value = String(stepBig());
  f.elements.volStep.value = String(clampNum(S.settings.volStep, 1, 50, 10));
  draftKeys = { ...KEYS }; recording = null; renderKeyList(); kmsg(KMSG_DEFAULT);
}
function openSettings({ instant = false, tab } = {}) {
  const f = $('#settingsForm');
  fillSettingsForm();
  f.elements.nudge.value = String(stepSmall());
  f.elements.nudgeBig.value = String(stepBig());
  f.elements.volStep.value = String(clampNum(S.settings.volStep, 1, 50, 10));
  draftKeys = { ...KEYS }; recording = null; renderKeyList(); kmsg(KMSG_DEFAULT);
  showSetTab(tab || settingsTab);
  settingsAtOpen = settingsState();
  $('#unsaved').hidden = true;
  const dlg = $('#settings');
  dlg.classList.toggle('instant', instant === true); // from the keyboard (⌘,): at once
  dlg.showModal();
  if (instant === true) { getComputedStyle(dlg).opacity; getComputedStyle(dlg, '::backdrop').opacity; dlg.classList.remove('instant'); }
  refreshPremiereStatus();
  checkSourceStatus('openverse');
  checkSourceStatus('internetarchive');
  checkSourceStatus('nasa');
  checkSourceStatus('freesound', f.elements.freesoundKey.value);
  checkSourceStatus('jamendo', f.elements.jamendoClientId.value);
  checkSourceStatus('europeana', f.elements.europeanaKey.value);
  checkSourceStatus('xenocanto', f.elements.xenocantoKey.value);
  checkSourceStatus('pixabay', f.elements.pixabayKey.value);
}

// ---------- Settings → General: name the saved files ----------
// Typed text plus tags (chips); stored as a template like "{title} - {creator}". Same rules as src/main.js.
const NAME_TOKENS = { title: 'Title', creator: 'Creator', library: 'Library', category: 'Category', licence: 'Licence', length: 'Length', date: 'Date', number: 'Number' };
const NAME_PRESETS = { 'title-creator-library': '{title} - {creator} - {library}', 'title-creator-id': '{title} - {creator} [{number}]', 'title-creator': '{title} - {creator}', 'creator-title': '{creator} - {title}', title: '{title}' };
const NAME_EXAMPLE = { title: 'Rain on Window', creator: 'klankbeeld', library: 'Freesound', category: 'Ambience & Room Tone', licence: 'CC BY 4.0', length: '24s', date: new Date().toISOString().slice(0, 10), number: 'freesound_123456' };
const tokChip = (k) => `<span class="ntok" contenteditable="false" data-tok="${k}">${NAME_TOKENS[k]}</span>`;
function nameFromTemplate(tpl, v) {
  let out = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? (v[k] || '\u0000') : m));
  out = out.replace(/(\s*[-_–·,]\s*)\u0000|\u0000(\s*[-_–·,]\s*)/g, '\u0000').replace(/\u0000/g, '').replace(/\(\s*\)|\[\s*\]/g, '');
  return out.replace(/^[\s\-_–·,]+|[\s\-_–·,]+$/g, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
function editorTemplate() {
  let t = '';
  for (const n of $('#nameEditor').childNodes) t += n.nodeType === 3 ? n.textContent : n.dataset && n.dataset.tok ? `{${n.dataset.tok}}` : n.textContent;
  return t.replace(/ /g, ' ').replace(/[\r\n]+/g, ' ');
}
function syncName() {
  const t = editorTemplate();
  $('#settingsForm').elements.fileTemplate.value = t.trim();
  // A tag that's already in the name can't be added again.
  $$('.ntag').forEach((b) => { const used = t.includes(`{${b.dataset.tok}}`); b.disabled = used; b.title = used ? 'Already in the name' : ''; });
  const name = nameFromTemplate(t, NAME_EXAMPLE);
  $('#namePreview').innerHTML = name ? `Example: <b>${esc(name)}.mp3</b>` : 'Example: <b>Rain on Window.mp3</b> (an empty name uses the title)';
  renderDlTree();
}
// "Sort them into": the download folder as it will look, with two example sounds named by the template.
function renderDlTree() {
  const f = $('#settingsForm'), mode = f.elements.dlFolders.value, t = editorTemplate();
  const ex = [NAME_EXAMPLE, { ...NAME_EXAMPLE, title: 'Morning Light', creator: 'Tidal Room', library: 'Jamendo', category: 'Lo-fi & Chill', licence: 'CC BY-SA 4.0', length: '1m35s', number: 'jamendo_98765' }];
  const file = (v) => `${esc(nameFromTemplate(t, v) || v.title)}.${v.ext || 'mp3'}`;
  const FOLDER = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2h8.8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
  const AUDIO = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 12h1M8 8v8M12 5v14M16 8v8M20 11v2"/></svg>';
  const TEXT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6" stroke-linecap="round"/></svg>';
  const row = (depth, kind, label) => `<li class="dt-${kind}" style="--d:${depth}"><span class="dt-ic">${kind === 'dir' || kind === 'root' ? FOLDER : kind === 'txt' ? TEXT : AUDIO}</span><span class="dt-name">${label}</span></li>`;
  const vis = [{ ...NAME_EXAMPLE, title: 'Warm Light Leak', creator: 'Studio Vale', library: 'Pixabay', category: 'Light leaks & flares', licence: 'Pixabay Content License', length: '12s', number: '48213', ext: 'mp4' }, { ...NAME_EXAMPLE, title: 'Slow Smoke', creator: 'Open Reels', library: 'Internet Archive', category: 'Smoke & fog', licence: 'CC0', length: '20s', number: 'slow-smoke', ext: 'mov' }];
  const tree = (field, name, list) => {
    const rows = [row(0, 'root', esc(baseName(f.elements[field].value || name)))];
    if (mode === 'none') list.forEach((v) => rows.push(row(1, 'file', file(v))));
    else list.forEach((v) => rows.push(row(1, 'dir', esc(mode === 'category' ? v.category : v.library)), row(2, 'file', file(v))));
    return [...rows, row(1, 'txt', 'CREDITS.txt')].join('');
  };
  $('#dlTree').innerHTML = tree('downloadDir', 'Soundbox Downloads', ex);
  $('#visTreeEx').innerHTML = tree('visualDir', 'Soundbox Visuals', vis);
}
$('#settingsForm').elements.dlFolders.addEventListener('change', renderDlTree);
function setNameTemplate(tpl) { $('#nameEditor').innerHTML = esc(tpl).replace(/\{(\w+)\}/g, (m, k) => (NAME_TOKENS[k] ? tokChip(k) : m)); syncName(); }
$('#nameEditor').addEventListener('input', syncName);
// The cursor never rests inside a chip (Home, End and the arrow keys can put it there): move it next to it.
function caretOutOfChip() {
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return;
  const n = sel.anchorNode, el = n && (n.nodeType === 3 ? n.parentElement : n);
  const chip = el && el.closest && el.closest('#nameEditor .ntok'); if (!chip) return;
  const r = document.createRange();
  if (sel.anchorOffset === 0) r.setStartBefore(chip); else r.setStartAfter(chip);
  r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
}
document.addEventListener('selectionchange', caretOutOfChip);
$('#nameEditor').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); else if (e.key.length === 1) caretOutOfChip(); });
$('#nameEditor').addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/[\r\n]+/g, ' ')); });
$('#nameEditor').addEventListener('blur', () => setNameTemplate(editorTemplate())); // typed {title} becomes a chip too
$$('.ntag').forEach((b) => {
  b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret in the name
  b.addEventListener('click', () => {
    if (b.disabled || editorTemplate().includes(`{${b.dataset.tok}}`)) return; // each tag once
    const ed = $('#nameEditor'), sel = getSelection();
    ed.focus();
    let r = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
    if (!r) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
    // The cursor can end up inside a chip (Home, arrow keys): put it just before or after that chip.
    const chipAt = (n) => { const el = n.nodeType === 3 ? n.parentElement : n; return el && el.closest ? el.closest('#nameEditor .ntok') : null; };
    const cs = chipAt(r.startContainer), ce = chipAt(r.endContainer);
    if (r.collapsed && cs) { if (r.startOffset === 0) r.setStartBefore(cs); else r.setStartAfter(cs); r.collapse(true); }
    else { if (cs) r.setStartBefore(cs); if (ce) r.setEndAfter(ce); }
    r.deleteContents();
    // A separator (Between tags) keeps the new tag from sticking to what's before or after it.
    const sep = $('#nameSep').value;
    const side = (which) => { // the name's text before / after the cursor, tags as {x}
      const x = document.createRange(); x.selectNodeContents(ed);
      if (which === 'before') x.setEnd(r.startContainer, r.startOffset); else x.setStart(r.endContainer, r.endOffset);
      const d = document.createElement('div'); d.append(x.cloneContents());
      d.querySelectorAll('.ntok').forEach((c) => c.replaceWith('{x}'));
      return d.textContent.replace(/\u00a0/g, ' ');
    };
    const before = side('before'), after = side('after');
    const tmp = document.createElement('span'); tmp.innerHTML = tokChip(b.dataset.tok);
    const chip = tmp.firstChild;
    const frag = document.createDocumentFragment();
    if (sep && before.trim() && !/[\s\-_–·,(\[]$/.test(before)) frag.append(document.createTextNode(sep));
    frag.append(chip);
    if (sep && after && !/^[\s\-_–·,)\]]/.test(after)) frag.append(document.createTextNode(sep));
    r.insertNode(frag);
    r.setStartAfter(chip); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
    syncName();
  });
});
$('#nameReset').addEventListener('click', () => setNameTemplate(FIELD_DEFAULTS.fileTemplate));

// ---------- Settings tabs ----------
let settingsTab = 'general';
function showSetTab(id) {
  if (!$(`.set-tabs [data-pane="${id}"]`)) id = 'general';
  settingsTab = id;
  if (recording) { recording = null; renderKeyList(); kmsg(KMSG_DEFAULT); }
  $$('.set-tabs [role="tab"]').forEach((t) => { const on = t.dataset.pane === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  $$('.set-pane').forEach((p) => (p.hidden = p.dataset.pane !== id));
  $('#setBody').scrollTop = 0;
}
$('.set-tabs').addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) showSetTab(t.dataset.pane); });
$('.set-tabs').addEventListener('keydown', (e) => { // ← → Home End move between tabs
  const tabs = $$('.set-tabs [role="tab"]'), i = tabs.findIndex((t) => t.dataset.pane === settingsTab);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (j === undefined) return;
  e.preventDefault();
  const t = tabs[(j + tabs.length) % tabs.length]; showSetTab(t.dataset.pane); t.focus();
});

// ---------- Settings → Shortcuts: click a shortcut, press the new key ----------
// Edits a copy (draftKeys); Save keeps it, Cancel drops it, like every other setting.
let draftKeys = null, recording = null, recordedAt = 0, swallowCancelUntil = 0;
const KMSG_DEFAULT = 'Click a shortcut, then press the key you want. Backspace removes it, Esc cancels.';
function kmsg(text, warn = false) { const m = $('#kmsg'); m.textContent = text; m.classList.toggle('warn', warn); }
function renderKeyList() {
  if (!draftKeys) return;
  $('#keyList').innerHTML = KEY_ACTIONS.map((g) => `<div class="kgroup"><h4>${g.group}</h4>${g.items.map(([a, name]) => {
    const c = draftKeys[a], changed = c !== DEFAULT_KEYS[a], rec = recording === a;
    return `<div class="krow"><span>${esc(name)}</span><span class="kctl">`
      + `<button type="button" class="kchip${rec ? ' rec' : !c ? ' none' : ''}${changed && !rec ? ' changed' : ''}" data-kact="${a}" aria-label="${esc(name)}: ${c ? esc(keyLabel(c)) : 'no key'}. Click to change.">${rec ? 'Press a key…' : c ? esc(keyLabel(c)) : 'None'}</button>`
      + `<button type="button" class="kreset${changed ? '' : ' off'}" data-kreset="${a}" title="Back to ${esc(keyLabel(DEFAULT_KEYS[a]))}" aria-label="Reset ${esc(name)}">↺</button></span></div>`;
  }).join('')}</div>`).join('');
  const pair = (a, b) => [draftKeys[a], draftKeys[b]].filter(Boolean).map(keyLabel).join(' ');
  $('#stepKeys').textContent = pair('back', 'forward');
  $('#bigStepKeys').textContent = pair('backBig', 'forwardBig');
  $('#volStepKeys').textContent = pair('volDown', 'volUp');
  $('#keyFixed').innerHTML = `Always: <kbd>Esc</kbd> stops playback and closes panels · <kbd>${esc(keyLabel('Mod A'))}</kbd> selects every sound · <kbd>${esc(keyLabel('Mod F'))}</kbd> searches · `
    + `<kbd>Page Up</kbd> <kbd>Page Down</kbd> <kbd>Home</kbd> <kbd>End</kbd> move through the list · <kbd>${IS_MAC ? '⇧' : 'Shift'}</kbd> with the next / previous sound keys extends the selection.`;
}
function setDraftKey(a, combo) {
  let note = '';
  if (combo) {
    const other = Object.keys(draftKeys).find((x) => x !== a && draftKeys[x] === combo);
    if (other) { draftKeys[other] = ''; note = ` It was used for “${KEY_NAMES[other]}”, which now has no key.`; }
  }
  draftKeys[a] = combo; recording = null; recordedAt = performance.now();
  renderKeyList();
  kmsg(combo ? `“${KEY_NAMES[a]}” is now ${keyLabel(combo)}.${note}` : `“${KEY_NAMES[a]}” has no key now.`, !!note);
  const chip = $(`[data-kact="${a}"]`); if (chip) chip.focus();
}
$('#keyList').addEventListener('click', (e) => {
  const r = e.target.closest('[data-kreset]'); if (r) { setDraftKey(r.dataset.kreset, DEFAULT_KEYS[r.dataset.kreset]); return; }
  const c = e.target.closest('[data-kact]');
  if (!c || (e.detail === 0 && performance.now() - recordedAt < 400)) return; // the key just pressed (Space, Enter) can also "click" the focused chip; mouse clicks always count
  recording = recording === c.dataset.kact ? null : c.dataset.kact;
  renderKeyList();
  if (recording) { $(`[data-kact="${recording}"]`).focus(); kmsg(`Press the new key for “${KEY_NAMES[recording]}”. Backspace removes it, Esc cancels.`); }
  else kmsg(KMSG_DEFAULT);
});
document.addEventListener('keydown', (e) => {
  if (!recording) return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape') { recording = null; swallowCancelUntil = performance.now() + 400; renderKeyList(); kmsg('Cancelled. The shortcut stays as it was.'); return; }
  if (e.key === 'Backspace' || e.key === 'Delete') { setDraftKey(recording, ''); return; }
  const combo = comboFromEvent(e); if (!combo) return; // a modifier on its own: wait for the key
  const why = reservedWhy(combo, draftKeys);
  if (why) { kmsg(`${keyLabel(combo)} can't be used: ${why}. Try another key.`, true); return; }
  setDraftKey(recording, combo);
}, true);
$('#keysResetAll').addEventListener('click', () => {
  draftKeys = { ...DEFAULT_KEYS }; recording = null;
  const f = $('#settingsForm'); f.elements.nudge.value = '1'; f.elements.nudgeBig.value = '5'; f.elements.volStep.value = '10';
  renderKeyList(); kmsg('Every shortcut and step is back to the default. Save to keep it.');
});

// ---------- connection status in Settings ----------
const statusSeq = {};
const SHORT = { ok: 'Connected', warn: 'Connected (busy)', none: 'Not set', checking: 'Checking…' };
function setSourceStatus(src, res) {
  const pill = $(`.src-status[data-src="${src}"]`); if (!pill) return;
  pill.className = 'src-status ' + res.state;
  pill.textContent = SHORT[res.state] || (/reach/i.test(res.message) ? 'Can’t reach' : /not accepted/i.test(res.message) ? 'Not accepted' : 'Problem');
  pill.title = res.message || '';
  const label = pill.closest('label');
  if (!label) return;
  let detail = label.querySelector('.src-detail');
  if (!detail) { detail = document.createElement('small'); detail.className = 'src-detail'; label.querySelector('input').after(detail); }
  detail.textContent = res.state === 'error' ? res.message : '';
  detail.hidden = res.state !== 'error';
}
async function checkSourceStatus(src, key) {
  const seq = (statusSeq[src] = (statusSeq[src] || 0) + 1);
  if (!['openverse', 'internetarchive', 'nasa'].includes(src) && !(key || '').trim()) return setSourceStatus(src, { state: 'none', message: 'Not set' });
  setSourceStatus(src, { state: 'checking', message: '' });
  const res = await api.checkSource(src, key);
  if (seq === statusSeq[src]) setSourceStatus(src, res); // ignore answers to older keystrokes
}
const recheckFs = debounce((v) => checkSourceStatus('freesound', v), 700);
const recheckJm = debounce((v) => checkSourceStatus('jamendo', v), 700);
$('#settingsForm').elements.freesoundKey.addEventListener('input', (e) => { setSourceStatus('freesound', { state: 'checking', message: '' }); recheckFs(e.target.value); });
$('#settingsForm').elements.jamendoClientId.addEventListener('input', (e) => { setSourceStatus('jamendo', { state: 'checking', message: '' }); recheckJm(e.target.value); });
const recheckEu = debounce((v) => checkSourceStatus('europeana', v), 700);
const recheckXc = debounce((v) => checkSourceStatus('xenocanto', v), 700);
$('#settingsForm').elements.europeanaKey.addEventListener('input', (e) => { setSourceStatus('europeana', { state: 'checking', message: '' }); recheckEu(e.target.value); });
$('#settingsForm').elements.xenocantoKey.addEventListener('input', (e) => { setSourceStatus('xenocanto', { state: 'checking', message: '' }); recheckXc(e.target.value); });
const recheckPx = debounce((v) => checkSourceStatus('pixabay', v), 700);
$('#settingsForm').elements.pixabayKey.addEventListener('input', (e) => { setSourceStatus('pixabay', { state: 'checking', message: '' }); recheckPx(e.target.value); });
$('#settingsForm').elements.uiScale.addEventListener('change', (e) => api.setZoom(+e.target.value)); // preview
$('#settings').addEventListener('close', async () => {
  if ($('#settings').returnValue !== 'save') { api.setZoom(S.settings.uiScale || 1); return; } // closed without saving: back to the saved size
  const f = $('#settingsForm');
  const patch = {};
  for (const k of SETTING_FIELDS) patch[k] = f.elements[k].value.trim();
  for (const k of Object.keys(SETTING_CHECKS)) patch[k] = f.elements[k].checked;
  patch.uiScale = +f.elements.uiScale.value || 1;
  patch.nudge = clampNum(f.elements.nudge.value, 0.05, 60, 1);
  patch.nudgeBig = clampNum(f.elements.nudgeBig.value, 0.1, 300, 5);
  patch.volStep = clampNum(f.elements.volStep.value, 1, 50, 10);
  patch.shortcuts = Object.fromEntries(Object.entries(draftKeys || KEYS).filter(([a, c]) => c !== DEFAULT_KEYS[a])); // only what differs, so new defaults still arrive
  const dlChanged = patch.downloadDir !== S.settings.downloadDir, visChanged = patch.visualDir !== S.settings.visualDir;
  const commercialChanged = patch.commercialDefault !== !!S.settings.commercialDefault;
  const pixabayChanged = patch.pixabayKey !== (S.settings.pixabayKey || '');
  S.settings = await api.setSettings(patch);
  loadKeys(); refreshKeyHints();
  applyTheme(S.settings.theme);
  if (commercialChanged) { S.online.commercial = !!S.settings.commercialDefault; renderFilters(); researchSources(); } // applies now too, not only at the next start
  applyTimecode();
  applyHost(); // the bin name is in the buttons' hover text
  drawWave(); // timecode in the new frame rate
  renderSources();
  toast('Settings saved', 'ok');
  if (dlChanged) rescan();
  if (dlChanged || visChanged || commercialChanged || pixabayChanged) window.Visuals.settingsChanged({ commercial: commercialChanged, folder: dlChanged || visChanged });
  if (S.tab === 'online' && S.online.error && S.online.query) searchOnline();
});
// Closing Settings by clicking outside it or pressing Esc: straight away if nothing changed,
// otherwise ask first (keep editing, discard, or save).
let settingsAtOpen = {};
const SETTING_LABELS = {
  pixabayKey: 'Pixabay key', freesoundKey: 'Freesound key', jamendoClientId: 'Jamendo client ID', europeanaKey: 'Europeana key', xenocantoKey: 'xeno-canto key',
  downloadDir: 'audio folder', visualDir: 'visuals folder', pythonPath: 'Python', resolveBin: 'bin / event name', fps: 'timecode frame rate',
  alwaysOnTop: 'keep-on-top switch', showTimecode: 'timecode switch',
  nudge: 'small step', nudgeBig: 'big step', volStep: 'volume step', shortcuts: 'keyboard shortcuts',
  theme: 'appearance', startTab: 'start page', uiScale: 'interface size', dlFolders: 'download folders', fileTemplate: 'file names', watchFolders: 'folder watching', commercialDefault: 'Commercial-safe at start',
};
const KEY_FIELDS = ['pixabayKey', 'freesoundKey', 'jamendoClientId', 'europeanaKey', 'xenocantoKey'];
function settingsState() {
  const f = $('#settingsForm'), out = {};
  for (const k of Object.keys(SETTING_LABELS)) { if (k === 'shortcuts') continue; const el = f.elements[k]; out[k] = el.type === 'checkbox' ? el.checked : el.value.trim(); }
  out.shortcuts = JSON.stringify(draftKeys || KEYS);
  return out;
}
function changedSettings() { const now = settingsState(); return Object.keys(now).filter((k) => now[k] !== settingsAtOpen[k]); }
function requestCloseSettings(instant = false) {
  const dlg = $('#settings');
  if (!$('#unsaved').hidden) return; // already asking
  const changed = changedSettings();
  if (!changed.length) { dlg.classList.toggle('instant', instant); dlg.close('cancel'); return; }
  const keys = changed.filter((k) => KEY_FIELDS.includes(k) && settingsState()[k]);
  const list = changed.map((k) => SETTING_LABELS[k]);
  const listText = list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0];
  $('#unsavedText').textContent = keys.length
    ? `You entered ${keys.length > 1 ? 'API keys' : 'an API key'} that ${keys.length > 1 ? "aren't" : "isn't"} saved yet. Changed: ${listText}.`
    : `You changed the ${listText}.`;
  showEl($('#unsaved'), true, instant);
  $('#unsavedKeep').focus();
}
$('#settings').addEventListener('mousedown', (e) => { settingsDownOutside = e.target === e.currentTarget; });
let settingsDownOutside = false;
$('#settings').addEventListener('click', (e) => { // the dialog element itself is only hit outside its box (the backdrop)
  if (e.target === e.currentTarget && settingsDownOutside) requestCloseSettings(false);
});
$('#settings').addEventListener('cancel', (e) => { // Esc
  e.preventDefault();
  if (recording || performance.now() < swallowCancelUntil) return; // Esc while choosing a key only cancels that
  if (!$('#unsaved').hidden) { showEl($('#unsaved'), false, true); return; } // Esc on the question: back to editing
  requestCloseSettings(true);
});
$('#unsavedKeep').addEventListener('click', () => showEl($('#unsaved'), false));
$('#unsavedDiscard').addEventListener('click', () => { $('#unsaved').hidden = true; $('#settings').close('cancel'); });
$('#unsavedSave').addEventListener('click', () => { $('#unsaved').hidden = true; $('#settings').close('save'); });
$('#exportSettings').addEventListener('click', async () => {
  const p = await api.exportSettings();
  if (p) toast(`Settings exported to ${baseName(p)}. It holds your API keys: keep it to yourself.`, 'ok');
});
// Settings → General → Storage
const fmtBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} bytes`);
async function showCacheSize() { const n = await api.cacheSize().catch(() => null); $('#cacheInfo').textContent = n == null ? 'Temporary files' : `Temporary files: ${fmtBytes(n)}`; }
$('#clearCache').addEventListener('click', async () => {
  const b = $('#clearCache'); b.disabled = true;
  const n = await api.clearCache().catch(() => null);
  b.disabled = false;
  $('#cacheInfo').textContent = `Temporary files: ${fmtBytes(n || 0)}`;
  toast('Temporary files cleared', 'ok');
});
$('#settingsBtn').addEventListener('click', () => showCacheSize());
$('#importSettings').addEventListener('click', async () => {
  const r = await api.importSettings();
  if (!r) return;
  if (r.error) { toast(r.error, 'err'); return; }
  S.settings = r.settings; setOnlineFavs(r.onlineFavorites);
  loadKeys(); refreshKeyHints(); applyTheme(S.settings.theme); applyTimecode(); applyHost(); renderSources(); renderTree();
  fillSettingsForm(); settingsAtOpen = settingsState(); // the form now shows what was imported (already saved)
  toast('Settings imported', 'ok');
});
$$('[data-pickdir]').forEach((b) => b.addEventListener('click', async () => { const p = await api.pickFolder(); if (p) { $('#settingsForm').elements[b.dataset.pickdir].value = p; renderDlTree(); } }));
$('#settingsForm').addEventListener('click', (e) => { const a = e.target.closest('a[data-url]'); if (a) { e.preventDefault(); api.openUrl(a.dataset.url); } });

// ---------- events ----------
const localSearch = debounce(() => { refresh(); }, 70);
const onlineSearch = debounce(() => searchOnline(), 700);
// Typing in Browse: your own sounds follow at once, the libraries are asked after a short pause.
const browseTyping = debounce(() => {
  if (S.tab !== 'online') return;
  if (!hasOnlineSearch()) searchOnline(); // emptied: the start page
  else if (searchKey() !== S.online.lastKey) { dropOnline(); renderOnlineCats(); }
}, 120);
$('#q').addEventListener('input', (e) => {
  if (S.tab === 'visuals') window.Visuals.input(e.target.value);
  else if (S.tab === 'library') { S.query = e.target.value; localSearch(); }
  else { S.online.query = e.target.value; browseTyping(); onlineSearch(); }
});
$('#q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && S.tab === 'visuals') window.Visuals.enter(e.target.value);
  if (e.key === 'Enter' && S.tab === 'online') { onlineSearch.cancel(); S.online.query = e.target.value; searchOnline(); }
  if (e.key === 'Escape') { if (e.target.value) { e.target.value = ''; e.target.dispatchEvent(new Event('input')); } else e.target.blur(); }
  // Backspace in an empty search box removes the category chip in front of it.
  if (e.key === 'Backspace' && !e.target.value && S.tab === 'online' && S.online.cat) { e.preventDefault(); setOnlineCat(null); }
  if (S.tab === 'visuals') {
    if (e.key === 'Backspace' && !e.target.value && window.Visuals.state.cat) { e.preventDefault(); window.Visuals.clearCat(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); window.Visuals.focus(); }
    return;
  }
  if (e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); $('#list').focus(); setCursor(Math.max(0, S.cursor + (S.cursor < 0 ? 1 : 0))); }
});

// SFX / Music / All: one switch, remembered separately for Browse and for your own pages.
function syncSeg() {
  const cur = S.tab === 'library' ? S.libKind : S.online.category;
  $$('#catSeg button').forEach((x) => x.classList.toggle('on', x.dataset.cat === cur));
}
function setLibKind(kind) {
  S.libKind = kind;
  // A category of the other kind can't stay selected.
  if (S.view.type === 'cat' && kind !== 'all' && isMusicCat(S.view.id) !== (kind === 'music')) S.view = { type: 'all' };
  syncSeg(); renderTree(); $('#list').scrollTop = 0; refresh();
}
function setOnlineKind(kind) {
  const o = S.online;
  o.category = kind;
  if (o.cat && kind !== 'all' && isMusicCat(o.cat) !== (kind === 'music')) o.cat = null;
  if (kind === 'all') o.browseAll = false;
  renderSources();
  if (o.query || o.cat || o.browseAll) searchOnline(); else refresh();
}
$('#catSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (S.tab === 'library') setLibKind(b.dataset.cat); else setOnlineKind(b.dataset.cat);
});
// ---------- filter row (Browse) ----------
// Music gets Mood, Genre, Vocals and Tempo; everything gets Length, Sort and Commercial-safe.
// Each library uses what it supports exactly (see src/online.js); the rest is checked on the results.
const FILTERS = {
  mood: { label: 'Mood', music: true, opts: [['dark', 'Dark'], ['emotional', 'Emotional'], ['happy', 'Happy'], ['upbeat', 'Upbeat'], ['calm', 'Calm'], ['epic', 'Epic'], ['romantic', 'Romantic'], ['tense', 'Tense']] },
  genre: { label: 'Genre', music: true, opts: [['electronic', 'Electronic'], ['acoustic', 'Acoustic'], ['rock', 'Rock'], ['pop', 'Pop'], ['hiphop', 'Hip-hop'], ['orchestral', 'Orchestral'], ['jazz', 'Jazz'], ['lofi', 'Lo-fi'], ['ambient', 'Ambient'], ['classical', 'Classical'], ['folk', 'Folk']] },
  vocals: { label: 'Vocals', music: true, opts: [['instrumental', 'Instrumental only'], ['vocal', 'With vocals']], note: 'Exact on Jamendo; elsewhere judged from titles and tags.' },
  tempo: { label: 'Tempo', music: true, opts: [['slow', 'Slow'], ['medium', 'Medium'], ['fast', 'Fast']], note: 'Only Jamendo knows the tempo; results from other libraries are left as they are.' },
  length: { label: 'Length', opts: [['short', 'Under 30 s'], ['mid', '30 s – 2 min'], ['long', '2 – 5 min'], ['xl', 'Over 5 min']] },
  sort: { label: 'Sort', opts: [['popular', 'Most popular'], ['newest', 'Newest'], ['shortest', 'Shortest first'], ['longest', 'Longest first']], any: 'Best match' },
};
const musicContext = () => (S.online.cat ? isMusicCat(S.online.cat) : S.online.category === 'music');
function activeFilters() { // what is sent with a search: music filters only while looking at music
  const out = {};
  for (const [k, v] of Object.entries(S.online.filters)) if (v && FILTERS[k] && (!FILTERS[k].music || musicContext())) out[k] = v;
  return out;
}
const CARET = '<svg class="caret" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
function renderFilters() {
  const o = S.online, act = activeFilters(), music = musicContext();
  const chip = (k) => {
    const F = FILTERS[k], v = act[k], name = v && F.opts.find((x) => x[0] === v)[1];
    return `<button type="button" class="fchip${v ? ' on' : ''}" data-f="${k}" aria-haspopup="true" aria-expanded="${openFilter === k && openRow === 'online'}" title="${esc(F.note || F.label)}">`
      + `<span>${k === 'sort' && !v ? 'Sort: Best match' : v ? `${k === 'sort' ? 'Sort' : F.label}: <b>${esc(name)}</b>` : F.label}</span>${v ? `<span class="fx" data-clear="${k}" role="button" aria-label="Clear ${F.label}">×</span>` : CARET}</button>`;
  };
  const any = Object.keys(act).length || o.commercial;
  $('#filterBar').innerHTML =
    (music ? `${['mood', 'genre', 'vocals', 'tempo'].map(chip).join('')}<i class="fsep"></i>` : '')
    + chip('length') + chip('sort') + '<i class="fsep"></i>'
    + `<button type="button" class="fchip toggle${o.commercial ? ' on' : ''}" data-toggle="commercial" aria-pressed="${o.commercial}" title="Hide licences that forbid commercial use (NC)">${o.commercial ? '✓ ' : ''}Commercial-safe</button>`
    + (any ? '<button type="button" class="linkish fclear" data-clear="all">Clear filters</button>' : '');
}
var openFilter = null, openRow = 'online'; // var: renderFilters can run before this line at start-up
// Two filter rows share one menu: Browse (above the results) and Favorites.
const FILTER_ROWS = {
  online: { bar: '#filterBar', def: (k) => FILTERS[k], cur: (k) => S.online.filters[k], set: (k, v) => setFilter(k, v), render: () => renderFilters() },
  fav: { bar: '#favBar', def: (k) => favFilterDefs()[k], cur: (k) => S.favFilters[k], set: (k, v) => setFavFilter(k, v), render: () => renderFavFilters() },
};
function openFilterMenu(k, chipEl, row = 'online') {
  const R = FILTER_ROWS[row], F = R.def(k), cur = R.cur(k) || '';
  const m = $(R.menu || '#filterMenu');
  m.innerHTML = [['', F.any || `Any ${F.label.toLowerCase()}`], ...F.opts].map(([v, name]) =>
    `<button type="button" class="src-opt" data-fv="${v}" role="menuitemradio" aria-checked="${v === cur}"><span class="tick radio"></span><span class="grow"><b>${esc(name)}</b></span></button>`).join('')
    + (F.note ? `<p class="src-foot">${esc(F.note)}</p>` : '');
  chipEl = $(`${R.bar} [data-f="${k}"]`) || chipEl; // the row may just have been redrawn: measure the chip that's on screen now
  const bar = $(R.bar).getBoundingClientRect(), r = chipEl.getBoundingClientRect(), main = $(R.host || '.content').getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(r.left - main.left, main.width - 248))}px`; m.style.top = `${bar.bottom - main.top + 2}px`;
  openFilter = k; openRow = row; showEl(m, true); R.render();
}
function closeFilterMenu(instant) { if (openFilter === null) return; openFilter = null; showEl($(FILTER_ROWS[openRow].menu || '#filterMenu'), false, instant === true); FILTER_ROWS[openRow].render(); }
function setFilter(k, v) {
  const o = S.online;
  if (k === 'all') { o.filters = {}; o.commercial = false; }
  else if (k === 'commercial') o.commercial = !o.commercial;
  else if (v) o.filters[k] = v; else delete o.filters[k];
  renderFilters();
  researchSources(); // the results reload at once
}
for (const [row, bar] of [['online', '#filterBar'], ['fav', '#favBar'], ['vis', '#visBar']]) $(bar).addEventListener('click', (e) => {
  e.stopPropagation();
  const R = FILTER_ROWS[row];
  const clr = e.target.closest('[data-clear]'); if (clr) { closeFilterMenu(true); R.set(clr.dataset.clear, null); return; }
  const tg = e.target.closest('[data-toggle]'); if (tg) { closeFilterMenu(true); R.set('commercial'); return; }
  const c = e.target.closest('[data-f]'); if (!c) return;
  if (openFilter === c.dataset.f && openRow === row) closeFilterMenu(); else { if (openFilter) closeFilterMenu(true); openFilterMenu(c.dataset.f, c, row); }
});
for (const id of ['#filterMenu', '#visMenu']) $(id).addEventListener('click', (e) => {
  e.stopPropagation();
  const b = e.target.closest('[data-fv]'); if (!b) return;
  const k = openFilter, row = openRow; closeFilterMenu(); FILTER_ROWS[row].set(k, b.dataset.fv || null);
});

// ---------- filter row in Favorites ----------
// Where (on this computer / online, not downloaded), Category, Length and Tag; only what your favorites have.
const LEN_BUCKETS = { short: [0, 30], mid: [30, 120], long: [120, 300], xl: [300, Infinity] };
function favBase() { // the favorites shown before these filters (search box and SFX / Music still apply)
  const kindOk = (it) => S.libKind === 'all' || (S.libKind === 'music') === !!it.isMusic;
  return S.files.filter((f) => S.favorites.has(f.path) && kindOk(f)).concat(onlineFavsForLibrary().filter(kindOk));
}
function favFilterDefs() {
  const base = favBase(), cats = new Map(), tags = new Map();
  for (const it of base) { for (const c of it.cats || []) cats.set(c, (cats.get(c) || 0) + 1); for (const t of it.utags || []) tags.set(t, (tags.get(t) || 0) + 1); }
  const coll = new Intl.Collator(undefined, { sensitivity: 'base' });
  return {
    where: { label: 'Where', any: 'Everywhere', opts: [['local', 'On this computer'], ['online', 'Online, not downloaded']] },
    cat: { label: 'Category', opts: [...cats].map(([id, n]) => [id, `${(catById(id) || { name: id }).name} (${n})`]).sort((a, b) => coll.compare(a[1], b[1])) },
    length: { label: 'Length', opts: FILTERS.length.opts },
    tag: { label: 'Tag', opts: [...tags].map(([t, n]) => [t, `${t} (${n})`]).sort((a, b) => coll.compare(a[0], b[0])) },
  };
}
function favFilterKeep(f) {
  const ff = S.favFilters;
  if (ff.where === 'local' && f.kind !== 'local') return false;
  if (ff.where === 'online' && f.kind !== 'online') return false;
  if (ff.cat && !(f.cats || []).includes(ff.cat)) return false;
  if (ff.length) { const [lo, hi] = LEN_BUCKETS[ff.length]; if (f.duration == null || f.duration < lo || f.duration >= hi) return false; }
  if (ff.tag && !(f.utags || []).includes(ff.tag)) return false;
  return true;
}
function renderFavFilters() {
  const show = S.tab === 'library' && S.view.type === 'fav';
  $('#favBar').hidden = !show; document.body.classList.toggle('fav-filters', show);
  if (!show) return;
  const D = favFilterDefs(), ff = S.favFilters;
  const chip = (k) => {
    const F = D[k], v = ff[k];
    if (!F.opts.length && !v) return '';
    const name = v && ((F.opts.find((x) => x[0] === v) || [])[1] || (k === 'cat' ? (catById(v) || {}).name : v) || v).replace(/ \(\d+\)$/, '');
    return `<button type="button" class="fchip${v ? ' on' : ''}" data-f="${k}" aria-haspopup="true" aria-expanded="${openFilter === k && openRow === 'fav'}">`
      + `<span>${v ? `${F.label}: <b>${esc(name)}</b>` : F.label}</span>${v ? `<span class="fx" data-clear="${k}" role="button" aria-label="Clear ${F.label}">×</span>` : CARET}</button>`;
  };
  $('#favBar').innerHTML = ['where', 'cat', 'length', 'tag'].map(chip).join('')
    + (Object.keys(ff).length ? '<button type="button" class="linkish fclear" data-clear="all">Clear filters</button>' : '');
}
function setFavFilter(k, v) {
  if (k === 'all') S.favFilters = {}; else if (v) S.favFilters[k] = v; else delete S.favFilters[k];
  $('#list').scrollTop = 0; refresh();
}
document.addEventListener('click', closeFilterMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openFilter) { closeFilterMenu(true); e.stopPropagation(); } }, true);

$('#srcDdBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = $('#srcMenu').hidden;
  renderSources();
  $('#srcDdBtn').classList.remove('instant');
  showEl($('#srcMenu'), open);
  $('#srcDdBtn').setAttribute('aria-expanded', String(open));
});
$('#srcMenu').addEventListener('click', (e) => {
  e.stopPropagation(); // stay open while ticking several
  const b = e.target.closest('[data-pick]'); if (b) pickSource(b.dataset.pick);
});
document.addEventListener('click', closeSrcMenu);
// A press anywhere outside an open menu closes it, also where a click never reaches the page
// (rows redrawn under the mouse, the filter row, the sidebar…).
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  if (!$('#srcMenu').hidden && !t.closest('#srcDd')) closeSrcMenu();
  if (!$('#modeMenu').hidden && !t.closest('#modeDd')) toggleModeMenu(false);
  if (openFilter && !t.closest('#filterMenu, #visMenu, #filterBar, #favBar, #visBar')) closeFilterMenu();
  if (HOST_MENUS.some((id) => !$(id).hidden) && !t.closest('.host-btn, .host-menu')) closeHostMenu();
  if (!$('#moreMenu').hidden && !t.closest('#moreMenu, #moreBtn')) $('#moreMenu').hidden = true;
  if (!$('#keysPop').hidden && !t.closest('#keysPop, #keysBtn')) toggleKeys(false);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#srcMenu').hidden) { closeSrcMenu(true); e.stopPropagation(); } }, true);

$('#audNav').addEventListener('click', (e) => {
  const b = e.target.closest('.nav-item'); if (!b || e.target.closest('#openDlBtn')) return;
  if (b.dataset.view === 'browse') goBrowse(); else showOwn({ type: b.dataset.view });
});

$('#tree').addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-rm]');
  if (rm) {
    e.stopPropagation();
    S.folders = await api.removeFolder(rm.dataset.rm);
    if (S.view.root === rm.dataset.rm) S.view = { type: 'all' };
    await rescan();
    return;
  }
  const n = e.target.closest('.tnode'); if (!n) return;
  const key = n.dataset.root + '|' + n.dataset.rel;
  // The arrow and the folder's name fold it open or closed; anywhere else on the row just opens the folder.
  const onName = !!e.target.closest('.tnt'); // the text itself, not the space after it
  if (onName || e.target.closest('[data-tw]')) S.expanded.has(key) ? S.expanded.delete(key) : S.expanded.add(key);
  if (e.target.closest('[data-tw]')) { renderTree(); return; }
  showOwn({ type: 'folder', root: n.dataset.root, rel: n.dataset.rel }, S.view.type === 'cat' ? 'all' : S.libKind);
});

// "Hide empty" (in both section headers): one setting, remembered.
$$('.hide-empty').forEach((b) => b.addEventListener('change', async () => {
  S.settings = await api.setSettings({ hideEmptyCats: b.checked });
  renderTree(); window.Visuals.sidebar();
}));
$$('.side-check').forEach((l) => l.addEventListener('click', (e) => e.stopPropagation()));
$('#libSide').addEventListener('click', (e) => {
  const tg = e.target.closest('.nav-item[data-tag]');
  if (tg) { showOwn({ type: 'tag', tag: tg.dataset.tag }); return; }
  const k = e.target.closest('.nav-item[data-kind]');
  if (k) { showOwn({ type: 'all' }, k.dataset.kind === 'music' ? 'music' : 'sound_effect'); return; }
  const b = e.target.closest('.nav-item[data-cat]'); if (!b) return;
  showOwn({ type: 'cat', id: b.dataset.cat }, isMusicCat(b.dataset.cat) ? 'music' : 'sound_effect');
});
$('#onSide').addEventListener('click', (e) => {
  const k = e.target.closest('.nav-item[data-kind]');
  if (k) { openBrowse({ kind: k.dataset.kind === 'music' ? 'music' : 'sound_effect', query: S.tab === 'online' ? S.online.query : '' }); return; }
  const b = e.target.closest('.nav-item[data-cat]'); if (!b) return;
  if (S.tab === 'online') setOnlineCat(b.dataset.cat); else openBrowse({ cat: b.dataset.cat });
});

// Collapsible sidebar sections; which ones are closed is remembered on this computer.
const COLLAPSE_KEY = 'soundbox.collapsed';
let collapsed = new Set();
try { collapsed = new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]')); } catch {}
function applyCollapsed() { $$('.side-sec').forEach((sec) => sec.classList.toggle('collapsed', collapsed.has(sec.dataset.sec))); }
$$('.side-head').forEach((h) => h.addEventListener('click', (e) => {
  if (e.target.closest('button, label, input, .side-actions')) return; // its own controls
  h.querySelector('.sec-toggle').click();
}));
$$('.sec-toggle').forEach((b) => b.addEventListener('click', () => {
  const id = b.dataset.sec;
  collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
  try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed])); } catch {}
  applyCollapsed();
}));
applyCollapsed();
$('#catChip').addEventListener('click', () => (S.tab === 'visuals' ? window.Visuals.clearCat() : setOnlineCat(null)));
$('#status').addEventListener('click', (e) => { const b = e.target.closest('[data-more-online]'); if (b) openBrowse({ cat: b.dataset.moreOnline }); });

$('#addFolderBtn').addEventListener('click', addFolder);
$('#rescanBtn').addEventListener('click', () => rescan().then(() => toast(`Indexed ${S.files.length.toLocaleString()} sounds`, 'ok')));
$('#settingsBtn').addEventListener('click', () => openSettings());
$('#themeBtn').addEventListener('animationend', (e) => e.currentTarget.classList.remove('flip'));
$('#themeBtn').addEventListener('click', async () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  animateLayout('vt-theme', () => applyTheme(next)); // the whole window crossfades once
  const b = $('#themeBtn'); b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); // the new icon turns in
  S.settings = await api.setSettings({ theme: next });
});

$('#listhead').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sort]'); if (!b) return;
  const k = b.dataset.sort;
  S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'recent' || k === 'duration' ? -1 : 1 };
  refresh({ keepSel: false });
});

$('#list').addEventListener('scroll', () => requestAnimationFrame(renderRows));
// A file dropped on the window would otherwise open in its place. (The visuals browser takes GIFs, see visuals.js.)
for (const t of ['dragover', 'drop']) window.addEventListener(t, (e) => { if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); if (t === 'dragover') e.dataTransfer.dropEffect = 'none'; });
window.addEventListener('resize', () => { renderRows(); drawWave(); });

// Remembered between mousedown and click: the row is re-rendered in between.
let rowDown = null;
$('#rows').addEventListener('mousedown', (e) => {
  rowDown = null;
  if (e.button !== 0) return; // right-click is handled by the context menu, without playing
  const th = e.target.closest('.thumb'); if (th) { thumbDown(e, th); return; }
  const row = e.target.closest('.row'); if (!row) return;
  const i = +row.dataset.i;
  if (e.target.closest('[data-act]')) return;
  $('#list').focus();
  const mods = e.shiftKey || e.metaKey || e.ctrlKey;
  rowDown = { i, x: e.clientX, y: e.clientY, mods, wasCurrent: !!(S.current && S.list[i] && S.current.id === S.list[i].id) };
  // Keep a multi-selection intact when starting a drag from inside it.
  if (S.sel.has(i) && S.sel.size > 1 && !mods) { rowDown.pending = true; return; }
  setCursor(i, { extend: e.shiftKey, toggle: e.metaKey || e.ctrlKey });
});
$('#rows').addEventListener('click', async (e) => {
  const head = e.target.closest('[data-own]');
  if (head) ({ all: () => { S.online.allOwn = !S.online.allOwn; if (!S.online.allOwn) $('#list').scrollTop = 0; refresh({ keepSel: true }); }, kind: () => setOnlineKind('all'), retry: () => searchOnline(), settings: () => openSettings({ tab: 'sources' }) })[head.dataset.own]();
  const act = e.target.closest('[data-act]');
  if (act) {
    const row = e.target.closest('.row');
    const it = row && S.list[+row.dataset.i];
    if (it && act.dataset.act === 'fav') return toggleFav(it, { animate: true });
    if (it && act.dataset.act === 'download') return it.localPath ? revealItem(it) : downloadItem(it);
    if (it && act.dataset.act === 'rowplay') return rowPlay(+row.dataset.i);
    if (it && act.dataset.act === 'reveal') return revealItem(it);
    return;
  }
});
// Handled on mouseup, not click: the row is re-rendered on mousedown, and Chromium
// skips the click event when the element pressed on has been replaced.
$('#rows').addEventListener('mouseup', (e) => {
  const d = rowDown; rowDown = null;
  if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
  if (d.pending) { setCursor(d.i); return; }
  // Clicking the sound that's already loaded pauses it; clicking again resumes.
  if (d.wasCurrent && !d.mods) togglePlay();
});
$('#rows').addEventListener('dblclick', (e) => {
  const row = e.target.closest('.row'); if (!row || e.target.closest('[data-act]')) return;
  const it = S.list[+row.dataset.i];
  if (S.current !== it) load(it, true); else { audio.currentTime = 0; audio.play().catch(() => {}); }
});
$('#rows').addEventListener('dragstart', (e) => {
  const row = e.target.closest('.row'); if (!row) return;
  const i = +row.dataset.i;
  const items = S.sel.has(i) ? selectedItems() : [S.list[i]];
  startDragFor(items, e);
});
$('#dragChip').addEventListener('dragstart', (e) => startDragFor(selectedItems(), e));

$('#empty').addEventListener('click', (e) => {
  const b = e.target.closest('[data-empty],[data-q],[data-cat]'); if (!b) return;
  if (b.dataset.cat) { setOnlineCat(b.dataset.cat); return; }
  if (b.dataset.q) { S.online.query = b.dataset.q; $('#q').value = b.dataset.q; searchOnline(); return; }
  const a = b.dataset.empty;
  if (a === 'add') addFolder();
  if (a === 'settings') openSettings({ tab: 'sources' });
  if (a === 'catonline') { openBrowse({ cat: S.view.id }); return; }
  if (a === 'ownkind') { setOnlineKind('all'); return; }
  if (a === 'clearfav') { setFavFilter('all'); return; }
  if (a === 'retry') { searchOnline(); return; }
  if (a === 'online') openBrowse({ query: S.query });
});

// Player
$('#playBtn').addEventListener('click', togglePlay);
const toggleKeys = (show, instant = false) => { const p = $('#keysPop'); const open = show === undefined ? p.hidden : show; if (open === p.hidden) showEl(p, open, instant); };
$('#keysBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleKeys(); });
document.addEventListener('click', (e) => { if (!e.target.closest('#keysPop')) toggleKeys(false); });
function restart() { if (!S.current) return; seekTo(0); audio.play().catch(() => {}); drawWave(); }
$('#restartBtn').addEventListener('click', restart);
// Hover text that says what each toggle does and whether it's on.
function toggleTitles() {
  const auto = $('#autoBtn').classList.contains('on'), loop = $('#loopBtn').classList.contains('on');
  $('#autoBtn').title = `Autoplay: ${auto ? 'on' : 'off'}. Plays a sound as soon as you select it. Click to turn it ${auto ? 'off' : 'on'}.`;
  $('#loopBtn').title = `Loop: ${loop ? 'on' : 'off'}. Repeats the sound until you stop it. Click${KEYS.loop ? ` or press ${keyLabel(KEYS.loop)}` : ''} to turn it ${loop ? 'off' : 'on'}.`;
  $('#autoBtn').setAttribute('aria-pressed', String(auto)); $('#loopBtn').setAttribute('aria-pressed', String(loop));
}
$('#loopBtn').addEventListener('click', (e) => { const on = e.currentTarget.classList.toggle('on'); audio.loop = on; toggleTitles(); });
$('#autoBtn').addEventListener('click', async (e) => { const on = e.currentTarget.classList.toggle('on'); toggleTitles(); S.settings = await api.setSettings({ autoplay: on }); });
$('#vol').addEventListener('input', (e) => { audio.volume = +e.target.value; });
$('#vol').addEventListener('change', (e) => api.setSettings({ volume: +e.target.value }));
const wave = $('#wave');
// Audible scrubbing: while dragging, play a short, faded snippet of the sound under the cursor.
function playGrain(pos) {
  if (!curBuffer || !actx) return;
  if (actx.state === 'suspended') actx.resume();
  const len = 0.08, t = actx.currentTime, vol = audio.volume;
  const src = actx.createBufferSource(); src.buffer = curBuffer;
  const gain = actx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.008);
  gain.gain.setValueAtTime(vol, t + len - 0.02);
  gain.gain.linearRampToValueAtTime(0, t + len);
  src.connect(gain).connect(actx.destination);
  src.start(t, Math.max(0, Math.min(pos, curBuffer.duration - 0.01)), len);
}
function posFromX(clientX) {
  const r = wave.getBoundingClientRect(), dur = curDuration();
  return Math.min(dur, Math.max(0, (clientX - r.left) / r.width * dur));
}
wave.addEventListener('mousedown', (e) => {
  if (!S.current || !curDuration()) return;
  e.preventDefault();
  const startX = e.clientX;
  let moved = false, lastGrain = 0;
  audio.pause();
  const to = (ev) => {
    const pos = posFromX(ev.clientX);
    try { audio.currentTime = pos; } catch {}
    hoverX = null;
    drawWave();
    return pos;
  };
  to(e);
  document.body.classList.add('scrubbing');
  const move = (ev) => {
    if (!moved && Math.abs(ev.clientX - startX) < 3) return;
    moved = true;
    const pos = to(ev);
    const now = performance.now();
    if (now - lastGrain > 40) { lastGrain = now; playGrain(pos); }
  };
  const up = () => {
    window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
    document.body.classList.remove('scrubbing');
    // A click or a drag: play from where you let go.
    audio.play().catch(() => {});
  };
  window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
});
wave.addEventListener('mousemove', (e) => { if (document.body.classList.contains('scrubbing')) return; hoverX = e.offsetX; if (audio.paused) drawWave(); });
wave.addEventListener('mouseleave', () => { hoverX = null; if (audio.paused) drawWave(); });
$('#poolBtn').addEventListener('click', () => sendToHost('import'));
$('#headBtn').addEventListener('click', () => sendToHost('playhead'));
$('#moreBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#moreMenu').hidden = !$('#moreMenu').hidden; });
document.addEventListener('click', () => ($('#moreMenu').hidden = true));
$('#moreMenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'howto') { openSettings({ tab: 'credits' }); return; }
  const it = S.current; if (!it) return;
  ({
    download: () => downloadItem(it),
    reveal: () => revealItem(it),
    credit: () => copyCredit(it),
    page: () => api.openUrl(it.pageUrl),
    fav: () => toggleFav(it, { animate: true }),
  })[b.dataset.act]?.();
});

// ---------- sidebar: hide / show (remembered on this computer) ----------
const SIDE_KEY = 'soundbox.sidebarHidden';
function setSideTitle() { $('#sideBtn').title = `${document.body.classList.contains('side-hidden') ? 'Expand' : 'Collapse'} the sidebar${kh('sidebar')}`; }
function toggleSidebar(hide = !document.body.classList.contains('side-hidden')) {
  if (sideTip) hideSideTip();
  document.body.classList.toggle('side-hidden', hide);
  const b = $('#sideBtn');
  b.setAttribute('aria-expanded', String(!hide));
  setSideTitle();
  try { localStorage.setItem(SIDE_KEY, hide ? '1' : '0'); } catch {}
  requestAnimationFrame(() => { renderRows(); drawWave(); }); // the list just got wider or narrower
}
$('#sideBtn').addEventListener('click', () => animateLayout('vt-side', () => toggleSidebar()));
// Clicked (not from the keyboard): the change animates as one picture of the old and the new layout
// (a view transition), so the list isn't laid out again on every frame. Off with reduced motion.
function animateLayout(cls, change) {
  const root = document.documentElement;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  root.classList.add(cls);
  const t = document.startViewTransition(change);
  t.finished.finally(() => root.classList.remove(cls));
}
{ let hidden = false; try { hidden = localStorage.getItem(SIDE_KEY) === '1'; } catch {} toggleSidebar(hidden); }

// Sidebar width: drag its right edge (180–420 px, remembered). Dragging it almost shut collapses it
// to the icon strip; dragging the strip open expands it again. Double-click resets the width.
// Collapsed sidebar: a label appears straight away next to the icon under the mouse (name, colour,
// count), and follows along while you scroll the strip. The slower system tooltip is held back meanwhile.
var sideTip = document.createElement('div'); // var: toggleSidebar can run (at start-up) before this line
sideTip.className = 'side-tip-pop'; sideTip.hidden = true; sideTip.setAttribute('role', 'tooltip');
document.body.append(sideTip);
var tipItem = null, tipMouse = null;
function showSideTip(item, { instant = false } = {}) {
  if (item === tipItem) return;
  instant = instant || !!tipItem; // moving from one icon to the next: the label just moves
  hideSideTip();
  if (!item || !document.body.classList.contains('side-hidden')) return;
  tipItem = item;
  if (item.title) { item.dataset.tipTitle = item.title; item.removeAttribute('title'); }
  const name = (item.querySelector('.label') || {}).textContent || item.dataset.tipTitle || '';
  const count = item.querySelector('em') ? item.querySelector('em').textContent : '';
  const clip = item.querySelector('.cat-ic') && item.querySelector('.cat-ic').style.getPropertyValue('--clip');
  sideTip.innerHTML = `${clip ? `<i style="background:${clip}"></i>` : ''}<b>${esc(name)}</b>${count ? `<em>${esc(count)}</em>` : ''}` +
    (item.classList.contains('zero') ? '<small>none in your folders yet</small>' : '');
  sideTip.classList.toggle('on', item.classList.contains('active'));
  sideTip.classList.toggle('instant', instant);
  sideTip.hidden = false;
  const r = item.getBoundingClientRect(), side = $('#sidebar').getBoundingClientRect();
  sideTip.style.left = `${side.right + 8}px`;
  sideTip.style.top = `${r.top + r.height / 2 - sideTip.offsetHeight / 2}px`;
}
function hideSideTip() {
  if (tipItem && tipItem.dataset.tipTitle) { tipItem.title = tipItem.dataset.tipTitle; delete tipItem.dataset.tipTitle; }
  tipItem = null; sideTip.hidden = true;
}
$('#sidebar').addEventListener('mousemove', (e) => { tipMouse = { x: e.clientX, y: e.clientY }; showSideTip(e.target.closest('.nav-item')); });
$('#sidebar').addEventListener('mouseleave', () => { tipMouse = null; hideSideTip(); });
$('#sidebar').addEventListener('scroll', () => { // follow the icon under the mouse while scrolling
  if (!tipMouse) return hideSideTip();
  const el = document.elementFromPoint(tipMouse.x, tipMouse.y);
  showSideTip(el && el.closest('#sidebar .nav-item'));
}, { passive: true });
$('#sidebar').addEventListener('mousedown', () => requestAnimationFrame(() => { const it = tipItem; hideSideTip(); showSideTip(it, { instant: true }); })); // refresh after a click (active state)

const SIDE_W_KEY = 'soundbox.sidebarWidth', SIDE_MIN = 180, SIDE_MAX = 420, SIDE_DEFAULT = 256;
function setSideWidth(px, save = true) {
  const w = Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, px)));
  document.documentElement.style.setProperty('--side-w', w + 'px');
  if (save) try { localStorage.setItem(SIDE_W_KEY, String(w)); } catch {}
  return w;
}
{ let w = SIDE_DEFAULT; try { w = +localStorage.getItem(SIDE_W_KEY) || SIDE_DEFAULT; } catch {} setSideWidth(w, false); }
$('#sideResizer').addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  document.body.classList.add('side-resizing');
  let raf = 0;
  const move = (ev) => {
    const x = ev.clientX;
    const collapsed = document.body.classList.contains('side-hidden');
    if (x < 120) { if (!collapsed) toggleSidebar(true); }
    else { if (collapsed) toggleSidebar(false); setSideWidth(x); }
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderRows(); drawWave(); });
  };
  const up = () => {
    window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
    document.body.classList.remove('side-resizing');
    renderRows(); drawWave();
  };
  window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
});
$('#sideResizer').addEventListener('dblclick', () => { if (document.body.classList.contains('side-hidden')) toggleSidebar(false); setSideWidth(SIDE_DEFAULT); renderRows(); drawWave(); });

// ---------- rename & tags ----------
// A small text box laid over the row; Enter saves, Escape cancels, clicking away saves.
let inlineBox = null;
function inlineEdit(anchorEl, value, { placeholder = '', title = '', width = 0, scroller = '#list', onCommit }) {
  if (inlineBox) inlineBox.finish(false);
  const r = anchorEl.getBoundingClientRect();
  const inp = document.createElement('input');
  inp.className = 'inline-edit'; inp.value = value; inp.placeholder = placeholder; inp.title = title; inp.spellcheck = false;
  Object.assign(inp.style, { left: `${r.left - 6}px`, top: `${r.top + r.height / 2 - 13}px`, width: `${Math.max(width, r.width + 12)}px` });
  document.body.append(inp);
  let done = false;
  const finish = (save) => {
    if (done) return; done = true; inlineBox = null;
    inp.remove(); $(scroller).removeEventListener('scroll', onScroll); $(scroller).focus();
    if (save && inp.value.trim() !== value.trim()) onCommit(inp.value);
  };
  const onScroll = () => finish(true);
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
  $(scroller).addEventListener('scroll', onScroll);
  inlineBox = { finish };
  inp.focus();
  inp.select();
}
function rowEl(it) {
  const i = S.list.indexOf(it); if (i < 0) return null;
  ensureVisible(i); renderRows();
  return $(`#rows .row[data-i="${i}"]`);
}

async function renameItem(it) {
  if (!it || it.kind !== 'local') return;
  const row = rowEl(it); if (!row) return;
  inlineEdit(row.querySelector('.nm'), it.name, {
    title: `Rename the file (the .${it.ext} stays). Enter to save, Esc to cancel.`, width: 260,
    onCommit: async (name) => {
      const wasCurrent = S.current && S.current.id === it.id, pos = audio.currentTime, playing = !audio.paused;
      if (wasCurrent) { audio.pause(); audio.removeAttribute('src'); audio.load(); } // release the file (Windows won't rename an open one)
      const r = await api.renameFile(it.path, name.trim());
      if (r.error) { toast(r.error, 'err'); if (wasCurrent) { audio.src = it.url; audio.currentTime = pos; if (playing) audio.play().catch(() => {}); } return; }
      S.favorites = new Set(r.favorites); S.tags = r.tags; S.downloadInfo = r.downloadInfo || S.downloadInfo; S.catOverride = r.catOverride || S.catOverride;
      const nf = prepFile(r.entry);
      const k = S.files.indexOf(it); if (k >= 0) S.files[k] = nf; else S.files.push(nf);
      S.byPath.delete(it.path); S.byPath.set(nf.path, nf);
      if (thumbs.has(it.id)) { thumbs.set(nf.id, thumbs.get(it.id)); thumbs.delete(it.id); }
      for (const m of [peakCache, bufCache]) if (m.has(it.id)) { m.set(nf.id, m.get(it.id)); m.delete(it.id); }
      if (wasCurrent) {
        S.current = nf; audio.src = nf.url;
        audio.addEventListener('loadedmetadata', () => { audio.currentTime = pos; if (playing) audio.play().catch(() => {}); }, { once: true });
        $('#nowTitle').textContent = nf.name; $('#nowTitle').title = nf.path;
      }
      refresh({ keepSel: true });
      const i = S.list.indexOf(nf); if (i >= 0) { S.sel = new Set([i]); S.cursor = i; ensureVisible(i); renderRows(); }
      renderTree();
      toast(`Renamed to ${nf.name}.${nf.ext}`, 'ok');
    },
  });
}

// Right-click → Category: file a sound (or the selected ones) under a category of your choice.
// "Automatic" goes back to sorting by name, folders and genre. The audio files are not changed.
function categoryMenu(it) {
  const auto = it.autoCats && it.autoCats.length ? it.autoCats.map((id) => catById(id).name).join(', ') : 'no category';
  const opt = (c) => ({ id: 'cat:' + c.id, label: c.name, checked: it.catSet && it.cats[0] === c.id });
  return [
    { id: 'cat:auto', label: `Automatic (${auto})`, checked: !it.catSet },
    { type: 'separator' },
    { id: 'cat:none', label: 'Sound effects', enabled: false }, // a heading, not a choice
    ...S.categories.filter((c) => c.kind === 'sfx').map(opt),
    { type: 'separator' },
    { id: 'cat:none', label: 'Music', enabled: false },
    ...S.categories.filter((c) => c.kind === 'music').map(opt),
  ];
}
async function setCategory(id) {
  const picked = [...S.sel].map((i) => S.list[i]).filter((x) => x && x.kind === 'local');
  if (!picked.length) return;
  const cat = id === 'auto' ? null : catById(id);
  S.catOverride = await api.setCats(Object.fromEntries(picked.map((f) => [f.path, cat ? cat.id : null])));
  picked.forEach(prepFile);
  const ids = new Set(picked.map((f) => f.id));
  refresh({ keepSel: false });
  const idx = S.list.map((f, i) => (ids.has(f.id) ? i : -1)).filter((i) => i >= 0); // still listed here: keep them selected
  if (idx.length) { S.sel = new Set(idx); S.cursor = idx[0]; renderRows(); renderStatus(); }
  renderTree();
  const what = picked.length > 1 ? `${picked.length} sounds` : `“${picked[0].name}”`;
  toast(cat ? `Moved ${what} to ${cat.name}` : `${what} sorted automatically again`, 'ok');
}

// One sound: edit its tags. Several selected: add tags to all of them.
function editTags() {
  const picked = [...S.sel].map((i) => S.list[i]).filter((x) => x && x.kind === 'local');
  const cur = S.list[S.cursor];
  const items = picked.length ? picked : cur && cur.kind === 'local' ? [cur] : [];
  if (!items.length) return;
  const anchorIt = cur && items.includes(cur) ? cur : items[0];
  const row = rowEl(anchorIt); if (!row) return;
  const many = items.length > 1;
  inlineEdit(row.querySelector('.sub'), many ? '' : anchorIt.utags.join(', '), {
    placeholder: many ? `Add tags to ${items.length} sounds, separated by commas` : 'Tags, separated by commas (e.g. punchy, trailer)',
    title: 'Enter to save, Esc to cancel', width: 320,
    onCommit: async (text) => {
      const typed = text.split(',').map((t) => t.trim()).filter(Boolean);
      const changes = {};
      for (const f of items) changes[f.path] = many ? [...f.utags, ...typed] : typed;
      S.tags = await api.setTags(changes);
      for (const f of items) prepFile(f);
      if (S.view.type === 'tag' && !Object.values(S.tags).some((l) => l.includes(S.view.tag))) S.view = { type: 'all' };
      refresh({ keepSel: true }); renderTree();
      if (many) toast(`Tagged ${items.length} sounds`, 'ok');
    },
  });
}


const REVEAL_LABEL = navigator.platform.startsWith('Mac') ? 'Show in Finder'
  : navigator.platform.startsWith('Win') ? 'Show in File Explorer' : 'Show in folder';
$$('.reveal-label').forEach((b) => (b.textContent = REVEAL_LABEL));

async function revealItem(it) {
  if (!it) return;
  let p = it.kind === 'local' ? it.path : it.localPath;
  if (!p && it.kind === 'online') p = await downloadItem(it); // not saved yet: save first, then show it
  if (p && !(await api.reveal(p))) toast('That file is no longer there. It may have been moved or deleted.', 'err');
}

// Select a row without starting playback (right-click), keeping a multi-selection it belongs to.
function selectQuietly(i) {
  if (!S.sel.has(i)) { S.sel.clear(); S.sel.add(i); S.anchor = i; }
  S.cursor = i;
  renderRows(); renderStatus();
}

$('#rows').addEventListener('contextmenu', async (e) => {
  const row = e.target.closest('.row'); if (!row) return;
  e.preventDefault();
  const i = +row.dataset.i, it = S.list[i]; if (!it) return;
  selectQuietly(i);
  const local = it.kind === 'local';
  const saved = local || !!it.localPath;
  const isCurrentPlaying = S.current && S.current.id === it.id && !audio.paused;
  const multi = S.sel.size > 1 ? ` (${S.sel.size})` : '';
  const items = [
    { id: 'reveal', label: saved ? REVEAL_LABEL : `Save and ${REVEAL_LABEL.toLowerCase()}` },
    { id: 'play', label: isCurrentPlaying ? 'Pause' : 'Play' },
    { type: 'separator' },
    local ? { id: 'fav', label: S.favorites.has(it.path) ? 'Remove from favorites' : 'Add to favorites' }
          : { id: 'download', label: saved ? 'Saved' : 'Save to downloads', enabled: !saved },
    ...(local ? [] : [{ id: 'fav', label: S.onlineFavs.has(it.id) ? 'Remove from favorites' : 'Add to favorites' }]),
    ...(local ? [
      { label: S.sel.size > 1 ? `Category${multi}` : 'Category', submenu: categoryMenu(it) },
      { id: 'rename', label: 'Rename…', enabled: S.sel.size <= 1 },
      { id: 'tags', label: S.sel.size > 1 ? `Add tags to ${S.sel.size} sounds…` : 'Edit tags…' },
    ] : []),
    ...(local ? [] : [
      { id: 'credit', label: 'Copy attribution' },
      { id: 'page', label: 'Open source page', enabled: !!it.pageUrl },
    ]),
    { type: 'separator' },
    ...(curHost().import ? [{ id: 'pool', label: `${curHost().id === 'resolve' ? 'Import to Media Pool' : 'Import to ' + curHost().short}${multi}` }] : []),
    ...(curHost().playhead ? [{ id: 'head', label: `Place at ${curHost().short} playhead${multi}` }] : []),
  ];
  const act = await api.popupMenu(items);
  if (act && act.startsWith('cat:')) { setCategory(act.slice(4)); return; }
  ({
    reveal: () => revealItem(it),
    play: () => { if (S.current && S.current.id === it.id) togglePlay(); else load(it, true).then(renderRows); },
    fav: () => toggleFav(it, { animate: true }),
    rename: () => renameItem(it),
    tags: () => editTags(),
    download: () => downloadItem(it),
    credit: () => copyCredit(it),
    page: () => api.openUrl(it.pageUrl),
    pool: () => sendToHost('import'),
    head: () => sendToHost('playhead'),
  })[act]?.();
});

$('#openDlBtn').addEventListener('click', async (e) => {
  e.stopPropagation(); // don't also switch to the Downloaded view
  const err = await api.openDownloads();
  if (err) toast(`Couldn't open the downloads folder: ${err}`, 'err');
});

// Keyboard: the shortcuts from Settings → Shortcuts, plus a few fixed keys.
function nudge(sec) { if (!audio.duration) return; audio.currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime + sec)); drawWave(); }
const saveVolume = debounce(() => api.setSettings({ volume: audio.volume }), 500);
function volumeBy(dir) {
  const step = clampNum(S.settings.volStep, 1, 50, 10) / 100;
  audio.volume = Math.round(Math.min(1, Math.max(0, audio.volume + dir * step)) * 100) / 100;
  $('#vol').value = audio.volume; saveVolume();
}
const KEY_RUN = {
  playPause: () => togglePlay(), restart: () => restart(),
  back: () => nudge(-stepSmall()), forward: () => nudge(stepSmall()), backBig: () => nudge(-stepBig()), forwardBig: () => nudge(stepBig()),
  volDown: () => volumeBy(-1), volUp: () => volumeBy(1), loop: () => $('#loopBtn').click(),
  next: (extend) => setCursor(Math.min(S.list.length - 1, S.cursor + 1), { extend }),
  prev: (extend) => setCursor(Math.max(0, S.cursor - 1), { extend }),
  search: () => { $('#q').focus(); $('#q').select(); },
  fav: () => toggleFav(S.current),
  download: () => { if (S.current && S.current.kind === 'online') downloadItem(S.current); },
  shortcuts: () => toggleKeys(undefined, true),
  rename: () => { const it = S.list[S.cursor]; if (it && it.kind === 'local') renameItem(it); },
  tags: () => { if (S.list[S.cursor]) editTags(); },
  import: () => sendToHost('import'), playhead: () => sendToHost('playhead'),
  sidebar: () => toggleSidebar(), library: () => (S.tab === 'visuals' ? window.Visuals.mine() : inMine() || showOwn({ type: 'all' })), online: () => (S.tab === 'visuals' ? window.Visuals.browse() : goBrowse()), visuals: () => setTab(S.tab === 'visuals' ? audioTab : 'visuals'),
  settings: () => openSettings({ instant: true }),
};
const FIXED_KEYS = {
  'Mod F': () => KEY_RUN.search(),
  'Mod A': () => { S.sel = new Set(S.list.map((_, i) => i)); renderRows(); renderStatus(); },
  PageDown: () => setCursor(Math.min(S.list.length - 1, S.cursor + 10)), PageUp: () => setCursor(Math.max(0, S.cursor - 10)),
  Home: () => setCursor(0), End: () => setCursor(S.list.length - 1),
};
document.addEventListener('keydown', (e) => {
  // Typing goes to the box you're in. A checkbox or slider only needs its own few keys: shortcuts keep working.
  const small = e.target.matches('input[type="checkbox"], input[type="range"]');
  if ((!small && e.target.matches('input, textarea, select')) || $('#settings').open) return;
  if (small && /^( |Enter|Home|End|Page|Arrow)/.test(e.key)) return;
  const combo = comboFromEvent(e); if (!combo) return;
  const vis = S.tab === 'visuals';
  if (combo === 'Escape') { if (!$('#keysPop').hidden) toggleKeys(false, true); else if (vis) window.Visuals.escape(); else audio.pause(); return; }
  if (combo === 'Enter' && e.target.closest('button, a, [role="button"]')) return; // a focused button: Enter presses it
  if (vis && combo === 'Space' && e.target.closest('button')) return; // a focused button: Space presses it
  if (FIXED_KEYS[combo] && (!vis || combo === 'Mod F')) { e.preventDefault(); FIXED_KEYS[combo](); return; }
  let act = KEY_BY_COMBO.get(combo), extend = false;
  if (!act && combo.startsWith('Shift ')) { const a = KEY_BY_COMBO.get(combo.slice(6)); if (a === 'next' || a === 'prev') { act = a; extend = true; } }
  if (!act) return;
  e.preventDefault();
  if (vis && !['search', 'sidebar', 'library', 'online', 'visuals', 'settings', 'shortcuts'].includes(act)) { window.Visuals.key(act); return; }
  KEY_RUN[act](extend);
});

// Hover texts and lists that name keys follow the shortcuts.
function refreshKeyHints() {
  $('#playBtn').title = `Play / pause${kh('playPause')}`;
  $('#restartBtn').title = `Play from the start${kh('restart')}`;
  $('#keysBtn').title = `Keyboard shortcuts${kh('shortcuts')}`;
  const kb = $('#keysBtn kbd'); kb.textContent = keyLabel(KEYS.shortcuts); kb.hidden = !KEYS.shortcuts;
  const sk = $('.search kbd'); sk.textContent = keyLabel(KEYS.search); sk.hidden = !KEYS.search;
  setSideTitle(); toggleTitles(); renderKeysPop();
  applyHost(); // Import / Playhead hover texts
  renderRows();
}
function renderKeysPop() {
  const row = (acts, what) => (acts.some((a) => KEYS[a]) ? `<dt>${acts.map(kbd).filter(Boolean).join(' ')}</dt><dd>${what}</dd>` : '');
  $('#keysPop').innerHTML = `<dl>${[
    row(['playPause'], 'Play or pause'), row(['restart'], 'Play from the start'), row(['prev', 'next'], 'Previous / next sound'),
    row(['back', 'forward'], `Back / forward ${fmtStep(stepSmall())}`), row(['backBig', 'forwardBig'], `Back / forward ${fmtStep(stepBig())}`),
    row(['volDown', 'volUp'], 'Volume down / up'), row(['search'], 'Search'), row(['sidebar'], 'Collapse / expand the sidebar'), row(['library', 'online'], 'My folders / Browse'), row(['visuals'], 'Audio / Visuals'),
    row(['fav'], 'Favorite'), row(['rename'], 'Rename your own file'), row(['tags'], 'Tag your own file'), row(['loop'], 'Loop'),
    row(['download'], 'Save an online sound'), row(['import'], 'Import into your editor'), row(['playhead'], 'Place at the playhead'),
  ].join('')}<dt>Drag a row</dt><dd>Drop it on your editor's timeline</dd></dl><button type="button" class="linkish keys-edit" data-open-shortcuts>Change shortcuts…</button>`;
}
$('#keysPop').addEventListener('click', (e) => { if (e.target.closest('[data-open-shortcuts]')) { toggleKeys(false, true); openSettings({ tab: 'shortcuts' }); } });

// Background updates from main
// Watched folders changed (Settings → General): rescan, which only reads what's new or changed.
let rescanAgain = false;
api.on('library:changed', async () => {
  if (S.scanning) { rescanAgain = true; return; }
  await rescan();
  if (rescanAgain) { rescanAgain = false; rescan(); }
});
api.on('window:fullscreen', (on) => document.body.classList.toggle('fullscreen', !!on));
api.on('library:progress', (p) => { S.scanning = p; renderStatus(); if (!S.list.length) renderEmpty(); });
api.on('library:meta', (batch) => {
  let regroup = false;
  for (const m of batch) {
    const f = S.byPath.get(m.path); if (!f) continue;
    const g = f.genre; Object.assign(f, m);
    if (m.genre !== g) { prepFile(f); regroup = true; } // its genre tag can make it music
  }
  if (regroup) renderTreeSoon();
  if (S.tab === 'library') { if (S.sort.key === 'duration' || /[<>]\d/.test(S.query)) refresh({ keepSel: true }); else renderRows(); }
  else if (S.tab === 'online' && S.own.list.length) renderRows(); // lengths and formats of your own sounds in the results
  if (S.current && S.current.kind === 'local') $('#nowMeta').textContent = metaLine(S.current);
});

// ---------- boot ----------
(async function boot() {
  if (document.readyState === 'loading') await new Promise((res) => document.addEventListener('DOMContentLoaded', res, { once: true })); // visuals.js is loaded too
  try { await startApp(); } catch (e) {
    console.error('Startup failed:', (e && e.stack) || e); // also written to soundbox.log
    toast(`Soundbox hit a problem while starting: ${e.message}`, 'err');
  }
})();
async function startApp() {
  const cfg = await api.getConfig();
  S.settings = cfg.settings;
  loadKeys();
  // Donate (Settings, bottom left): "Coming soon" until a donation link is set in package.json (funding).
  const donate = $('#donateBtn');
  if (cfg.donateUrl) { donate.classList.remove('soon'); donate.removeAttribute('aria-disabled'); donate.title = 'Support Soundbox'; donate.onclick = () => api.openUrl(cfg.donateUrl); }
  else donate.onclick = (e) => e.preventDefault();
  S.folders = cfg.folders;
  S.favorites = new Set(cfg.favorites);
  S.platform = cfg.platform;
  S.categories = cfg.categories || [];
  S.downloadInfo = cfg.downloadInfo || {};
  S.tags = cfg.tags || {};
  S.catOverride = cfg.catOverride || {};
  S.online.sources = Array.isArray(cfg.settings.sources) && cfg.settings.sources.length ? cfg.settings.sources : 'all';
  if (Array.isArray(S.online.sources) && S.online.sources.includes('openverse')) // saved before the dropdown listed libraries
    S.online.sources = [...new Set(S.online.sources.flatMap((x) => (x === 'openverse' ? ['freesound', 'jamendo', 'wikimedia'] : [x])))];
  buildCatRx();
  setOnlineFavs(cfg.onlineFavorites);
  S.sep = cfg.platform === 'win32' ? '\\' : '/';
  document.body.classList.add('os-' + cfg.platform);
  applyTheme(S.settings.theme);
  applyTimecode();
  loadHosts();
  audio.volume = S.settings.volume ?? 0.8;
  $('#vol').value = audio.volume;
  $('#autoBtn').classList.toggle('on', S.settings.autoplay !== false);
  toggleTitles();
  S.folders.forEach((f) => S.expanded.add(f + '|'));
  setFiles(await api.getLibrary());
  renderTree();
  S.online.commercial = !!S.settings.commercialDefault;
  S.online.mine = S.settings.searchMine !== false;
  const start = startPage();
  if (start === 'mine') showOwn({ type: 'all' });
  else { if (start === 'visuals-mine') window.Visuals.state.view = { type: 'mine' }; setTab(start === 'browse' ? 'online' : 'visuals'); }
  updatePlayerButtons();
  refreshKeyHints();
  rescan(); // pick up changes since last launch
  checkForUpdate();
}

// Installed copies: a quiet button in the top bar when a newer version is out.
async function checkForUpdate() {
  const u = await api.checkUpdate().catch(() => null);
  if (!u) return;
  const b = $('#updateBtn');
  b.textContent = `Update to ${u.version}`;
  b.title = `Soundbox ${u.version} is available. ${u.inApp ? 'Click to download it and restart into the new version; your library and settings stay as they are.' : /\/releases\/download\//.test(u.url) ? 'Downloads the installer for this computer.' : 'Opens the download page.'}`;
  b.onclick = async () => {
    if (!u.inApp || b.disabled) { api.openUrl(u.url); return; }
    b.disabled = true; b.classList.add('busy');
    b.textContent = 'Downloading…';
    const r = await api.installUpdate().catch((e) => ({ error: e.message, open: u.url }));
    if (r && r.ok) { b.dataset.done = '1'; b.textContent = 'Restarting…'; return; }
    b.disabled = false; b.classList.remove('busy'); b.textContent = `Update to ${u.version}`;
    if (r && r.error) toast(`Couldn't update here (${r.error}). The installer opens in your browser instead.`, 'err');
    api.openUrl((r && r.open) || u.url);
  };
  b.hidden = false;
}
api.on('update:progress', (p) => {
  const b = $('#updateBtn'); if (!b.disabled || b.dataset.done) return;
  b.textContent = p.installing ? 'Installing…' : p.total ? `Downloading… ${Math.min(99, Math.floor(p.got / p.total * 100))}%` : 'Downloading…';
});
