// Tiny JSON persistence for settings, folders, favorites and the file index.
const fs = require('fs');
const path = require('path');

let dir = null;
let state = null;
let indexTimer = null;

const defaults = (docs) => ({
  folders: [],
  favorites: [],
  downloads: {},
  visualFolders: [],          // Visuals: your own folders with overlays, clips and images
  visualFavorites: [],        // …and its favorites (online results as they were found, or your files)
  visualCats: {},             // …and the categories you picked yourself, by path
  converted: {},              // GIFs in your folders → the clips made from them: [{ path, mtime, key }]
  settings: {
    freesoundKey: '',
    jamendoClientId: '',
    europeanaKey: '',
    pixabayKey: '',
    visualBlend: true,        // Visuals: the Playhead button blends clips on black with Screen
    xenocantoKey: '',
    downloadDir: path.join(docs, 'Soundbox Downloads'), // saved sounds
    visualDir: path.join(docs, 'Soundbox Visuals'),     // saved clips and the overlays you make
    pythonPath: '',
    resolveBin: 'Soundbox',
    autoplay: true,
    volume: 0.8,
    alwaysOnTop: false,
    theme: 'dark',
    hideEmptyCats: false,
    fps: '24',
    showTimecode: true,
    host: 'resolve',
    sources: 'all',
    searchMine: true,         // Browse also looks in your own folders (the sources menu)
    startTab: 'browse',       // where Soundbox opens: browse, mine (My folders), visuals or visuals-mine
    uiScale: 1,               // interface size (zoom of the whole window)
    commercialDefault: false, // Commercial-safe switched on at start
    fileNaming: 'title-creator-library',
    fileTemplate: '',         // file name template for saved sounds, e.g. "{title} - {creator}" (empty: from fileNaming)
    dlFolders: 'category',    // saved sounds: a folder per category (the default), per library, or one folder
    watchFolders: true,       // pick up new sounds in your folders by themselves
  },
});

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJSON(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

module.exports = {
  init(userData, docs) {
    dir = userData;
    fs.mkdirSync(dir, { recursive: true });
    const d = defaults(docs);
    const saved = readJSON(path.join(dir, 'config.json'), {});
    state = { ...d, ...saved, settings: { ...d.settings, ...(saved.settings || {}) } };
  },
  get() { return state; },
  update(patch) {
    state = { ...state, ...patch };
    writeJSON(path.join(dir, 'config.json'), state);
    return state;
  },
  loadIndex() {
    const arr = readJSON(path.join(dir, 'index.json'), []);
    return new Map(arr.map((e) => [e.path, e]));
  },
  saveIndex(map) {
    clearTimeout(indexTimer);
    indexTimer = setTimeout(() => {
      try { writeJSON(path.join(dir, 'index.json'), [...map.values()]); } catch {}
    }, 500);
  },
};
