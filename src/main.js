// Soundbox — main process
const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage, net, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const store = require('./store');
const online = require('./online');
const { CATEGORIES } = require('./categories');
const hosts = require('./hosts');
const updater = require('./updater');
const visuals = require('./visuals');
const visualLibrary = require('./visual-library');
const { Mp4Writer } = require('./mp4-writer');
const { VISUAL_CATEGORIES, byId: VISUAL_CAT, guess: guessVisual } = require('./visual-categories');
// Donate link: the "funding" url in package.json. Empty: the Donate button stays hidden.
const DONATE_URL = (() => { try { const f = require('../package.json').funding; const u = typeof f === 'string' ? f : f && f.url; return /^https:\/\//.test(u || '') ? u : ''; } catch { return ''; } })();
const os = require('os');

// ---------- log: userData/soundbox.log, so a problem on someone's machine can be diagnosed ----------
let logFile = null;
function log(...parts) {
  const text = parts.map((p) => (p instanceof Error ? p.stack || p.message : typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const line = `[${new Date().toISOString()}] ${text}\n`;
  try { process.stderr.write(line); } catch {}
  if (logFile) try { fs.appendFileSync(logFile, line); } catch {}
}
process.on('uncaughtException', (e) => {
  log('Uncaught error:', e);
  if (!win) try { dialog.showErrorBox('Soundbox ran into a problem', `${e.message}\n\nDetails: ${logFile || 'see the Terminal window'}`); } catch {}
});
process.on('unhandledRejection', (e) => log('Unhandled error:', e));

const AUDIO_EXT = new Set(['.wav', '.bwf', '.mp3', '.aif', '.aiff', '.flac', '.ogg', '.oga', '.m4a', '.aac', '.opus', '.caf', '.wma']);

let win = null;
let index = new Map(); // path -> entry
let scanning = false;
let metaQueue = [];

// ---------- waveform thumbnails for the list (cached on disk) ----------
// Each is 200 min/max pairs (both channels merged) as signed bytes, base64: ~540 bytes.
const THUMB_N = 200;
const thumbs = { map: new Map(), file: null, timer: null, queue: [], busy: false };
function loadThumbs() {
  thumbs.file = path.join(app.getPath('userData'), 'thumbs.json');
  try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(thumbs.file, 'utf8')))) thumbs.map.set(k, v); } catch {}
}
function writeThumbs() {
  clearTimeout(thumbs.timer); thumbs.timer = null; thumbs.dirty = false;
  try { const tmp = thumbs.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(thumbs.map))); fs.renameSync(tmp, thumbs.file); } catch {}
}
function saveThumbs() { // batched; flushed on quit so nothing is lost
  thumbs.dirty = true;
  clearTimeout(thumbs.timer);
  thumbs.timer = setTimeout(writeThumbs, 1500);
}
function encodeThumb(mn, mx) {
  const out = Buffer.alloc(mn.length * 2), q = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
  for (let i = 0; i < mn.length; i++) { out.writeInt8(q(mn[i]), i * 2); out.writeInt8(q(mx[i]), i * 2 + 1); }
  return out.toString('base64');
}
// Reads a WAV straight from disk (no decoding): PCM 8/16/24/32-bit and 32/64-bit float.
async function wavThumb(file, n = THUMB_N) {
  const fh = await fsp.open(file, 'r');
  try {
    const size = (await fh.stat()).size, hb = Buffer.alloc(12);
    await fh.read(hb, 0, 12, 0);
    if (!['RIFF', 'RF64'].includes(hb.toString('ascii', 0, 4)) || hb.toString('ascii', 8, 12) !== 'WAVE') return null;
    let off = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (off + 8 <= size) {
      const ch = Buffer.alloc(8); await fh.read(ch, 0, 8, off);
      const id = ch.toString('ascii', 0, 4), len = ch.readUInt32LE(4);
      if (id === 'fmt ') {
        const fb = Buffer.alloc(Math.min(len, 64)); await fh.read(fb, 0, fb.length, off + 8);
        let format = fb.readUInt16LE(0);
        if (format === 0xfffe && fb.length >= 26) format = fb.readUInt16LE(24); // WAVE_FORMAT_EXTENSIBLE
        fmt = { format, chans: fb.readUInt16LE(2), align: fb.readUInt16LE(12), bits: fb.readUInt16LE(14) };
      } else if (id === 'data') {
        dataOff = off + 8;
        dataLen = len === 0xffffffff || dataOff + len > size ? size - dataOff : len;
        break;
      }
      off += 8 + len + (len & 1);
    }
    if (!fmt || dataOff < 0 || !fmt.align) return null;
    const { format, chans, align, bits } = fmt, bps = bits / 8;
    const read = format === 1 && bits === 16 ? (b, o) => b.readInt16LE(o) / 32768
      : format === 1 && bits === 24 ? (b, o) => b.readIntLE(o, 3) / 8388608
      : format === 1 && bits === 32 ? (b, o) => b.readInt32LE(o) / 2147483648
      : format === 1 && bits === 8 ? (b, o) => (b[o] - 128) / 128
      : format === 3 && bits === 32 ? (b, o) => b.readFloatLE(o)
      : format === 3 && bits === 64 ? (b, o) => b.readDoubleLE(o) : null;
    if (!read) return null;
    const frames = Math.floor(dataLen / align); if (!frames) return null;
    const mn = new Float32Array(n), mx = new Float32Array(n);
    const stride = Math.max(1, Math.floor(frames / (n * 400)));        // long files: sample sparsely
    const chunk = Math.max(stride, Math.floor((1 << 20) / align / stride) * stride);
    const buf = Buffer.alloc(chunk * align), nc = Math.min(chans, 2);
    for (let f0 = 0; f0 < frames; f0 += chunk) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(chunk, frames - f0) * align, dataOff + f0 * align);
      const got = Math.floor(bytesRead / align);
      for (let f = 0; f < got; f += stride) {
        const b = Math.min(n - 1, Math.floor((f0 + f) * n / frames)), base = f * align;
        for (let c = 0; c < nc; c++) { const v = read(buf, base + c * bps); if (v < mn[b]) mn[b] = v; if (v > mx[b]) mx[b] = v; }
      }
    }
    return encodeThumb(mn, mx);
  } finally { await fh.close(); }
}
async function pumpThumbs() {
  if (thumbs.busy) return;
  thumbs.busy = true;
  let ready = {}, count = 0;
  const flush = () => { if (count) send('thumbs:ready', ready); ready = {}; count = 0; };
  while (thumbs.queue.length) {
    const p = thumbs.queue.shift(), e = index.get(p);
    if (!e) continue;
    let d = null;
    try { d = await wavThumb(p); } catch {}
    if (d) { thumbs.map.set(p, { s: e.size, m: e.mtime, d }); ready[p] = d; }
    else ready[p] = null; // the renderer decodes it instead
    if (++count >= 25) flush();
  }
  flush();
  saveThumbs();
  thumbs.busy = false;
}
let metaRunning = false;

// ---------- helpers ----------
function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function toEntry(p, st, root, prev) {
  const ext = path.extname(p).toLowerCase();
  const same = prev && prev.size === st.size && prev.mtime === st.mtimeMs;
  return {
    path: p,
    url: pathToFileURL(p).href,
    name: path.basename(p, path.extname(p)),
    ext: ext.slice(1),
    dir: path.dirname(p),
    root,
    rel: path.relative(root, path.dirname(p)),
    size: st.size,
    mtime: st.mtimeMs,
    duration: same ? prev.duration : null,
    channels: same ? prev.channels : null,
    sampleRate: same ? prev.sampleRate : null,
    bits: same ? prev.bits : undefined,
    genre: same ? prev.genre : undefined, // from the file's tags: tells music from sound effects
  };
}

async function walk(root, dir, out, onProgress) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walk(root, full, out, onProgress);
    } else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
      try {
        const st = await fsp.stat(full);
        out.push(toEntry(full, st, root, index.get(full)));
        if (out.length % 500 === 0) onProgress(out.length);
      } catch { /* unreadable */ }
    }
  }
}

// Is p inside folder root? (Mac and Windows ignore upper/lower case in names.)
const samePathCase = (p) => (process.platform === 'linux' ? p : p.toLowerCase());
function isInside(p, root) {
  const r = path.relative(samePathCase(root), samePathCase(p));
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
}
// Your folders, plus the downloads folder when it isn't one of them or inside one of them
// (then it's scanned with that folder: scanning it again listed every download twice).
function allRoots() {
  const s = store.get();
  const roots = [...s.folders];
  const dl = s.settings.downloadDir;
  if (dl && !roots.some((r) => samePathCase(r) === samePathCase(dl) || isInside(dl, r))) roots.push(dl);
  return roots;
}

async function scanLibrary() {
  if (scanning) return [...index.values()];
  scanning = true;
  const out = [];
  try {
    for (const root of allRoots()) {
      send('library:progress', { root, count: out.length });
      await walk(root, root, out, (n) => send('library:progress', { root, count: n }));
    }
    // A file reached through two of your folders (one inside the other) is listed once.
    const seen = new Set();
    const once = out.filter((e) => { const k = samePathCase(e.path); return seen.has(k) ? false : seen.add(k); });
    out.length = 0; out.push(...once);
    index = new Map(out.map((e) => [e.path, e]));
    store.saveIndex(index);
    for (const k of thumbs.map.keys()) if (!k.startsWith('online:') && !index.has(k)) thumbs.map.delete(k);
    saveThumbs();
    queueMeta(out.filter((e) => e.duration == null || e.bits === undefined || e.genre === undefined)); // bits, genre: added later, filled in once
  } finally {
    scanning = false;
    send('library:progress', null);
  }
  return out;
}

// Read durations in the background so sorting by length works.
function queueMeta(entries) {
  metaQueue.push(...entries);
  if (!metaRunning) runMeta();
}

async function runMeta() {
  metaRunning = true;
  let mm;
  try { mm = require('music-metadata'); } catch { metaRunning = false; return; }
  let batch = [];
  while (metaQueue.length) {
    const e = metaQueue.shift();
    if (!index.has(e.path)) continue;
    try {
      const meta = await mm.parseFile(e.path, { duration: e.ext === 'mp3' ? false : true, skipCovers: true });
      e.duration = meta.format.duration || 0;
      e.channels = meta.format.numberOfChannels || null;
      e.bits = meta.format.bitsPerSample || null; // null for MP3 & co. (no fixed bit depth)
      e.sampleRate = meta.format.sampleRate || null;
      e.genre = (meta.common.genre && meta.common.genre.filter(Boolean).join(', ').slice(0, 80)) || null;
    } catch {
      e.duration = 0;
      e.genre = null;
    }
    batch.push({ path: e.path, duration: e.duration, channels: e.channels, sampleRate: e.sampleRate, bits: e.bits, genre: e.genre });
    if (batch.length >= 150) { send('library:meta', batch); batch = []; await new Promise((r) => setImmediate(r)); }
  }
  if (batch.length) send('library:meta', batch);
  store.saveIndex(index);
  metaRunning = false;
}

function dragIcon() {
  // Small orange waveform glyph, generated so we ship no binary assets.
  const w = 32, h = 32, buf = Buffer.alloc(w * h * 4);
  const bars = [6, 12, 20, 26, 16, 22, 10, 18, 24, 8];
  for (let i = 0; i < bars.length; i++) {
    const x0 = 2 + i * 3, bh = bars[i];
    for (let x = x0; x < x0 + 2; x++) for (let y = (h - bh) / 2; y < (h + bh) / 2; y++) {
      const o = (Math.floor(y) * w + x) * 4;
      buf[o] = 0x3a; buf[o + 1] = 0x8f; buf[o + 2] = 0xf0; buf[o + 3] = 0xff; // BGRA
    }
  }
  return nativeImage.createFromBitmap(buf, { width: w, height: h });
}

function bridgeScriptPath() {
  const packaged = path.join(process.resourcesPath || '', 'resolve', 'resolve_bridge.py');
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, '..', 'resolve', 'resolve_bridge.py');
}

function runBridge(payload) {
  const s = store.get().settings;
  const py = s.pythonPath || (process.platform === 'win32' ? 'python' : 'python3');
  return new Promise((resolve) => {
    let out = '', err = '';
    let child;
    try {
      child = spawn(py, [bridgeScriptPath()], { windowsHide: true });
    } catch (e) {
      return resolve({ ok: false, error: `Could not start Python (${py}): ${e.message}` });
    }
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, error: 'Timed out talking to DaVinci Resolve.' }); }, 45000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, error: `Could not start Python (${py}). Set the Python path in Settings. ${e.message}` }); });
    child.on('close', () => {
      clearTimeout(timer);
      const line = out.trim().split('\n').pop();
      try { resolve(JSON.parse(line)); } catch { resolve({ ok: false, error: (err || out || 'No response from bridge script').trim().slice(-600) }); }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

// ---------- window ----------
function createWindow() {
  const s = store.get();
  win = new BrowserWindow({
    width: s.window?.width || 1280,
    height: s.window?.height || 800,
    minWidth: 820,
    minHeight: 520,
    backgroundColor: '#18181b',
    title: 'Soundbox',
    // macOS: no separate title bar; Soundbox's own top bar is the title bar, with the
    // close / minimise / full-screen buttons at its left, centred in its 48 px height.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 17 } } : {}),
    alwaysOnTop: !!s.settings.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  // Full screen hides the window buttons: the top bar then takes their space.
  win.on('enter-full-screen', () => send('window:fullscreen', true));
  win.on('leave-full-screen', () => send('window:fullscreen', false));
  const wc = win.webContents;
  let reloaded = false;
  wc.on('render-process-gone', (_e, d) => {
    log('Window contents stopped:', d.reason, `exit code ${d.exitCode}`);
    if (d.reason !== 'clean-exit' && !reloaded && win && !win.isDestroyed()) { reloaded = true; setTimeout(() => win && !win.isDestroyed() && win.reload(), 500); }
  });
  wc.on('did-fail-load', (_e, code, desc, url) => log('Window failed to load:', code, desc, url));
  wc.on('console-message', (e, lvl, msg, line, src) => { // renderer errors end up in the log too
    const level = e.level ?? lvl;
    if (level === 'error' || level === 3) log('Window error:', String(e.message ?? msg), `(${path.basename(String(e.sourceId ?? src ?? ''))}:${e.lineNumber ?? line})`);
  });
  // Launched from Terminal, macOS can leave the new window behind it: bring it forward.
  win.once('ready-to-show', () => { if (process.platform === 'darwin') app.focus({ steal: true }); });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.on('close', () => { const [width, height] = win.getSize(); store.update({ window: { width, height } }); });
  win.webContents.on('will-navigate', (e) => e.preventDefault()); // the window only ever shows the app: a dropped link or file can't take its place
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

// Test hooks: isolated profile + stubbed network (used by the automated UI tests only).
if (process.env.SB_USER_DATA) app.setPath('userData', process.env.SB_USER_DATA);
else migrateOldSettings();

try { // after the settings-folder migration, which may replace the folder
  const ud = app.getPath('userData');
  fs.mkdirSync(ud, { recursive: true });
  logFile = path.join(ud, 'soundbox.log');
  try { if (fs.statSync(logFile).size > 512 * 1024) fs.renameSync(logFile, path.join(ud, 'soundbox.old.log')); } catch {}
  log(`Starting Soundbox (Electron ${process.versions.electron}, ${process.platform} ${os.release()} ${process.arch})`);
} catch {}
// The built-in web cache: every online preview the player streams and every sound file fetched for
// its waveform passes through it. Without a limit it grew without end (one user found 142 GB).
// Capped here; anything bigger left by older versions is cleared at start (see trimCache).
const CACHE_LIMIT = +process.env.SB_CACHE_LIMIT || 300 * 1024 * 1024; // (SB_CACHE_LIMIT: tests)
app.commandLine.appendSwitch('disk-cache-size', String(CACHE_LIMIT));
if (process.env.SB_SAFE_MODE) { app.disableHardwareAcceleration(); log('Graphics acceleration is off (safe mode).'); }

// The app used to be called "Sound Browser for Resolve", and Electron names the settings
// folder after the app. Move the old folder over once so folders, favorites and keys carry on.
function migrateOldSettings() {
  try {
    const now = app.getPath('userData');
    const old = path.join(app.getPath('appData'), 'Sound Browser for Resolve');
    const hasConfig = (d) => fs.existsSync(path.join(d, 'config.json'));
    if (now === old || hasConfig(now) || !hasConfig(old)) return;
    try {
      fs.rmSync(now, { recursive: true, force: true });
      fs.renameSync(old, now);
    } catch {
      fs.mkdirSync(now, { recursive: true });
      for (const f of ['config.json', 'index.json']) {
        if (fs.existsSync(path.join(old, f))) fs.copyFileSync(path.join(old, f), path.join(now, f));
      }
    }
  } catch { /* never block startup over this */ }
}

// At start: clear a web cache over the limit (older versions had none), and leftovers from
// updates and Final Cut imports more than a day old.
async function trimCache() {
  const ses = session.defaultSession, n = await ses.getCacheSize();
  if (n > CACHE_LIMIT) { await ses.clearCache(); log(`Cleared the cache (${(n / 1e9).toFixed(1)} GB)`); }
  const old = Date.now() - 86400e3;
  const tmp = os.tmpdir();
  for (const name of await fsp.readdir(tmp).catch(() => [])) {
    if (!/^soundbox-(update|dmg)-/.test(name)) continue;
    const p = path.join(tmp, name);
    try { if ((await fsp.stat(p)).mtimeMs < old) await fsp.rm(p, { recursive: true, force: true }); } catch {}
  }
  const fcp = path.join(app.getPath('temp'), 'soundbox');
  for (const name of await fsp.readdir(fcp).catch(() => [])) {
    const p = path.join(fcp, name);
    try { if (name.endsWith('.fcpxml') && (await fsp.stat(p)).mtimeMs < old) await fsp.rm(p, { force: true }); } catch {}
  }
}
// Settings → General → Storage: how big the cache is, and a button to empty it.
ipcMain.handle('cache:size', () => session.defaultSession.getCacheSize());
ipcMain.handle('cache:clear', async () => { await session.defaultSession.clearCache(); return session.defaultSession.getCacheSize(); });

// The local connection the Premiere panel talks to: only opened once Premiere is the chosen editor.
const startPremiereBridge = () => hosts.startPremiereBridge(path.join(app.getPath('userData'), 'premiere-token'));

app.whenReady().then(() => {
  try {
    store.init(app.getPath('userData'), process.env.SB_DOCUMENTS || app.getPath('documents'));
  } catch (e) {
    log('Could not read or create the settings folder:', e);
    dialog.showErrorBox('Soundbox could not start', `It couldn't read or create its settings folder:\n${app.getPath('userData')}\n\n${e.message}`);
    return app.quit();
  }
  // Nothing optional may keep the window from opening: a failed step is logged and skipped.
  const step = (name, fn) => { try { fn(); } catch (e) { log(`Startup step "${name}" failed:`, e); } };
  step('library index', () => { index = store.loadIndex(); });
  step('waveform cache', loadThumbs);
  trimCache().catch((e) => log('Cache cleanup failed:', e.message));
  step('online sources', () => {
    const go = process.env.SB_TEST_FETCH ? require(process.env.SB_TEST_FETCH) : (url, opts) => net.fetch(url, opts);
    // Wikimedia asks apps to say who they are, with a page where they can be reached. Nobody else gets this.
    const page = String((require('../package.json').repository || {}).url || '').replace(/\.git$/, ''), me = `Soundbox/${app.getVersion()}${page ? ` (${page})` : ''}`;
    online.setFetch((url, opts = {}) => go(url, /^https:\/\/([a-z0-9-]+\.)*wikimedia\.org\//i.test(url) ? { ...opts, headers: { ...opts.headers, 'User-Agent': me } } : opts));
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://*.wikimedia.org/*'] }, (d, next) => next({ requestHeaders: { ...d.requestHeaders, 'User-Agent': me } })); // pictures and sounds the window loads
  });
  if (store.get().settings.host === 'premiere') step('Premiere connection', startPremiereBridge);
  hosts.refreshPremierePanel(path.join(resourceDir('hosts'), 'premiere-panel')).then((did) => did && log('Updated the Premiere panel.')).catch((e) => log('Premiere panel update failed:', e.message));
  createWindow();
  startWatchers();
  win.webContents.on('did-finish-load', () => applyZoom(store.get().settings.uiScale));
  log('Window opened.');
  // In the background: a downloads folder on a disconnected drive mustn't hold up the window.
  fsp.mkdir(store.get().settings.downloadDir, { recursive: true }).catch((e) => log('Could not create the downloads folder:', e.message));
}).catch((e) => log('Startup failed:', e));
app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') log('Helper process stopped:', d.type, d.reason, `exit code ${d.exitCode}`); });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { for (const m of making.values()) try { fs.rmSync(m.part, { force: true }); } catch {} // an overlay that wasn't finished
  if (thumbs.dirty && thumbs.file) writeThumbs(); });

// ---------- IPC ----------
ipcMain.handle('config:get', () => {
  const s = store.get();
  return { settings: s.settings, folders: s.folders, favorites: s.favorites, downloads: s.downloads, downloadInfo: s.downloadInfo || {}, tags: s.tags || {}, catOverride: s.catOverride || {}, onlineFavorites: onlineFavs(), platform: process.platform, categories: CATEGORIES, donateUrl: DONATE_URL };
});

// Interface size (Settings → General): zooms the whole window, text, icons and spacing alike.
const ZOOMS = [0.9, 1, 1.1, 1.25, 1.4, 1.6];
const zoomOf = (v) => (ZOOMS.includes(+v) ? +v : 1);
function applyZoom(v) { if (win && !win.isDestroyed()) win.webContents.setZoomFactor(zoomOf(v)); }
ipcMain.handle('ui:zoom', (_e, v) => applyZoom(v)); // a preview while Settings is open
ipcMain.handle('settings:set', async (_e, patch) => {
  const s = store.get();
  const settings = { ...s.settings, ...patch };
  store.update({ settings });
  if ('alwaysOnTop' in patch && win) win.setAlwaysOnTop(!!patch.alwaysOnTop);
  if ('watchFolders' in patch) startWatchers();
  if ('uiScale' in patch) applyZoom(patch.uiScale);
  if (patch.host === 'premiere') { try { startPremiereBridge(); } catch (e) { log('Premiere connection failed:', e); } }
  for (const k of ['downloadDir', 'visualDir']) if (patch[k] && patch[k] !== s.settings[k]) {
    try { await fsp.mkdir(patch[k], { recursive: true }); } catch {}
  }
  return settings;
});

// Watch the library folders (Settings → General): when audio files appear, change or go, the
// window is told once things have settled, and rescans (which only reads what changed).
let watchers = [], watchTimer = null, visualTimer = null;
function startWatchers() {
  for (const w of watchers) { try { w.close(); } catch {} }
  watchers = [];
  const s = store.get();
  if (s.settings.watchFolders === false) return;
  for (const dir of s.folders || []) {
    try {
      const w = fs.watch(dir, { recursive: true }, (_ev, name) => {
        if (name && !AUDIO_EXT.has(path.extname(String(name)).toLowerCase()) && path.extname(String(name))) return; // other files (a folder change has no extension)
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send('library:changed'); }, 1500);
      });
      w.on('error', () => {});
      watchers.push(w);
    } catch (e) { log('Could not watch', dir, e.message); }
  }
  for (const dir of s.visualFolders || []) { // the folders with visuals, the same way
    try {
      const w = fs.watch(dir, { recursive: true }, (_ev, name) => {
        const ext = path.extname(String(name || '')).toLowerCase();
        if (ext && !visualLibrary.isVisual(ext)) return;
        clearTimeout(visualTimer);
        visualTimer = setTimeout(() => send('visuals:changed'), 1500);
      });
      w.on('error', () => {});
      watchers.push(w);
    } catch (e) { log('Could not watch', dir, e.message); }
  }
}

// Settings → General → Back up: a JSON file with the settings (API keys and shortcuts included) and
// the online favorites. Paths that only make sense on this computer are not carried over on import.
ipcMain.handle('settings:export', async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'Soundbox settings.json'), filters: [{ name: 'Soundbox settings', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  const s = store.get();
  const data = { app: 'Soundbox', version: app.getVersion(), exported: new Date().toISOString(), settings: s.settings, onlineFavorites: s.onlineFavorites || [] };
  await fsp.writeFile(r.filePath, JSON.stringify(data, null, 2), 'utf8');
  return r.filePath;
});
ipcMain.handle('settings:import', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Soundbox settings', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  let data;
  try { data = JSON.parse(await fsp.readFile(r.filePaths[0], 'utf8')); } catch { return { error: "That file isn't a Soundbox settings file." }; }
  if (!data || data.app !== 'Soundbox' || typeof data.settings !== 'object') return { error: "That file isn't a Soundbox settings file." };
  const s = store.get(), cur = s.settings, inc = { ...data.settings };
  for (const k of ['downloadDir', 'visualDir']) if (!inc[k] || !fs.existsSync(inc[k])) delete inc[k]; // a folder from another computer
  if (inc.pythonPath && !fs.existsSync(inc.pythonPath) && /[\\/]/.test(inc.pythonPath)) delete inc.pythonPath;
  const settings = { ...cur, ...Object.fromEntries(Object.entries(inc).filter(([k]) => k in cur || ['shortcuts', 'nudge', 'nudgeBig', 'volStep'].includes(k))) };
  const favs = s.onlineFavorites || [], ids = new Set(favs.map((f) => f.id));
  const onlineFavorites = [...favs, ...(Array.isArray(data.onlineFavorites) ? data.onlineFavorites.filter((f) => f && typeof f.id === 'string' && !ids.has(f.id)) : [])];
  store.update({ settings, onlineFavorites });
  if (win) win.setAlwaysOnTop(!!settings.alwaysOnTop);
  startWatchers();
  return { settings, onlineFavorites: onlineFavs() };
});

ipcMain.handle('dialog:pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('folders:add', async (_e, dir) => {
  let p = dir;
  if (!p) {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections'] });
    if (r.canceled) return store.get().folders;
    p = r.filePaths;
  }
  const list = Array.isArray(p) ? p : [p];
  const folders = [...new Set([...store.get().folders, ...list])];
  store.update({ folders });
  startWatchers();
  return folders;
});

ipcMain.handle('folders:remove', (_e, dir) => {
  const folders = store.get().folders.filter((f) => f !== dir);
  store.update({ folders });
  startWatchers();
  return folders;
});

ipcMain.handle('library:get', () => [...index.values()]);
ipcMain.handle('library:scan', () => scanLibrary());

// Online favorites: the search result itself, newest first, with "saved" filled in from your downloads.
function onlineFavs() {
  const dls = store.get().downloads || {};
  return (store.get().onlineFavorites || []).map((it) => {
    const p = dls[it.id];
    return p && fs.existsSync(p) ? { ...it, localPath: p, localUrl: pathToFileURL(p).href } : it;
  });
}
ipcMain.handle('fav:online', (_e, item) => {
  if (!item || typeof item.id !== 'string') return onlineFavs();
  const list = store.get().onlineFavorites || [];
  const next = list.some((x) => x.id === item.id) ? list.filter((x) => x.id !== item.id) : [item, ...list].slice(0, 5000);
  store.update({ onlineFavorites: next });
  return onlineFavs();
});
// ---------- rename & tags (your own sounds, clips and images) ----------
// Renames the file on disk (its extension stays) and carries everything that's keyed by its path:
// favorites, tags, download records, the cached waveform, and its .license.txt.
const BAD_NAME = /[\\/:*?"<>|\u0000-\u001f]/;
async function renameOnDisk(p, name) { // → { path } or { error }
  const clean = String(name || '').trim();
  if (!clean) return { error: 'The name can\'t be empty.' };
  if (BAD_NAME.test(clean) || clean === '.' || clean === '..') return { error: 'A name can\'t contain any of these: / \\ : * ? " < > |' };
  if (clean.length > 200) return { error: 'That name is too long.' };
  const np = path.join(path.dirname(p), clean + path.extname(p));
  if (np === p) return { path: p };
  if (fs.existsSync(np) && np.toLowerCase() !== p.toLowerCase()) return { error: `There's already a file called "${path.basename(np)}" in that folder.` };
  try { await fsp.rename(p, np); } catch (err) {
    return { error: err.code === 'ENOENT' ? 'That file is no longer there. It may have been moved or deleted.'
      : err.code === 'EACCES' || err.code === 'EPERM' || err.code === 'EBUSY' ? 'Soundbox isn\'t allowed to rename that file (it may be read-only, or open in another app).'
      : `Couldn't rename it: ${err.message}` };
  }
  const side = p.replace(/\.[^.]+$/, '.license.txt');
  if (fs.existsSync(side)) await fsp.rename(side, np.replace(/\.[^.]+$/, '.license.txt')).catch(() => {});
  const s = store.get(), move = (x) => (x === p ? np : x);
  const moveKey = (obj) => { if (!obj || !(p in obj)) return obj || {}; const o = { ...obj }; o[np] = o[p]; delete o[p]; return o; };
  store.update({
    favorites: (s.favorites || []).map(move), tags: moveKey(s.tags), downloadInfo: moveKey(s.downloadInfo), catOverride: moveKey(s.catOverride), visualCats: moveKey(s.visualCats), converted: moveKey(s.converted),
    downloads: Object.fromEntries(Object.entries(s.downloads || {}).map(([k, v]) => [k, move(v)])),
    visualFavorites: (s.visualFavorites || []).map((x) => (x.kind === 'local' && x.path === p ? { ...x, id: np, path: np, url: pathToFileURL(np).href, title: clean } : x)),
  });
  return { path: np };
}
ipcMain.handle('file:rename', async (_e, { path: p, name }) => {
  const e = index.get(p);
  if (!e) return { error: 'This sound is no longer in your folders. Rescan them and try again.' };
  const r = await renameOnDisk(p, name), np = r.path;
  if (r.error || np === p) return r.error ? r : { entry: e };
  const st = await fsp.stat(np);
  const ne = toEntry(np, st, e.root, e); // same size & date: keeps duration, format and genre
  if (ne.duration == null) Object.assign(ne, { duration: e.duration, channels: e.channels, sampleRate: e.sampleRate, bits: e.bits, genre: e.genre });
  index.delete(p); index.set(np, ne); store.saveIndex(index);
  if (thumbs.map.has(p)) { thumbs.map.set(np, thumbs.map.get(p)); thumbs.map.delete(p); saveThumbs(); }
  const { favorites, tags, downloadInfo, catOverride } = store.get();
  return { entry: ne, favorites, tags, downloadInfo, catOverride };
});
// Your own tags, kept by Soundbox (the audio files themselves are never changed). changes: { path: [tags] }
ipcMain.handle('tags:set', (_e, changes) => {
  const t = { ...(store.get().tags || {}) };
  for (const [p, list] of Object.entries(changes || {})) {
    const clean = [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))].slice(0, 30);
    if (clean.length) t[p] = clean; else delete t[p];
  }
  store.update({ tags: t });
  return t;
});
// Categories you chose yourself, kept by Soundbox. changes: { path: categoryId, or null for automatic }
ipcMain.handle('cats:set', (_e, changes) => {
  const o = { ...(store.get().catOverride || {}) };
  for (const [p, id] of Object.entries(changes || {})) {
    if (id && CATEGORIES.some((c) => c.id === id)) o[p] = id; else delete o[p];
  }
  store.update({ catOverride: o });
  return o;
});
ipcMain.handle('fav:toggle', (_e, id) => {
  const fav = new Set(store.get().favorites);
  fav.has(id) ? fav.delete(id) : fav.add(id);
  store.update({ favorites: [...fav] });
  return [...fav];
});

const MAX_DECODE = 80 * 1024 * 1024;
ipcMain.handle('audio:bytes', async (_e, src) => {
  if (src.path) {
    const st = await fsp.stat(src.path);
    if (st.size > MAX_DECODE) return null;
    const b = await fsp.readFile(src.path);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  if (src.url && /^https?:/.test(src.url)) {
    // The player's copy (for its waveform, meters and scrubbing) is cancelled as soon as you
    // move on: abandoned downloads used to pile up and hold every connection to the server,
    // so the next sound couldn't even start playing.
    const ctrl = new AbortController();
    if (src.slot === 'player') { if (playerDownload) playerDownload.abort(); playerDownload = ctrl; }
    const max = src.max || MAX_DECODE;
    try {
      const r = await online.fetch(src.url, { signal: ctrl.signal });
      if (!r.ok) return null;
      const len = +(r.headers.get('content-length') || 0);
      if (len > max) { ctrl.abort(); return null; } // e.g. a long recording, only wanted for its waveform
      if (!r.body || !r.body.getReader) { const buf = await r.arrayBuffer(); return buf.byteLength > max ? null : buf; }
      const reader = r.body.getReader(), parts = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.byteLength;
        if (got > max) { ctrl.abort(); return null; } // no length given: stop once it's too big
        parts.push(value);
      }
      const b = Buffer.concat(parts.map((u) => Buffer.from(u.buffer, u.byteOffset, u.byteLength)), got);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    } catch (e) {
      if (ctrl.signal.aborted) return null;
      throw e;
    } finally {
      if (playerDownload === ctrl) playerDownload = null;
    }
  }
  return null;
});
let playerDownload = null;
ipcMain.handle('audio:cancel', () => { if (playerDownload) playerDownload.abort(); playerDownload = null; });

ipcMain.on('drag:start', (e, files) => {
  const valid = (files || []).filter((f) => typeof f === 'string' && fs.existsSync(f));
  if (!valid.length) return;
  e.sender.startDrag({ files: valid, file: valid[0], icon: dragIcon() });
});

ipcMain.handle('shell:reveal', (_e, p) => {
  if (typeof p !== 'string' || !fs.existsSync(p)) return false;
  shell.showItemInFolder(p);
  return true;
});
ipcMain.handle('downloads:open', async (_e, sub) => {
  const dir = sub === 'Visuals' ? visualDir() : store.get().settings.downloadDir;
  await fsp.mkdir(dir, { recursive: true }).catch(() => {});
  return shell.openPath(dir);
});

// Native right-click menu. Resolves with the id of the chosen item, or null.
ipcMain.handle('menu:popup', (e, items) => new Promise((resolve) => {
  let chosen = null;
  const build = (list) => list.map((it) => (it.type === 'separator' ? { type: 'separator' }
    : it.submenu ? { label: it.label, enabled: it.enabled !== false, submenu: build(it.submenu) }
    : { label: it.label, enabled: it.enabled !== false, ...(it.checked != null ? { type: 'radio', checked: !!it.checked } : {}), click: () => { chosen = it.id; } }));
  Menu.buildFromTemplate(build(items)).popup({
    window: BrowserWindow.fromWebContents(e.sender),
    callback: () => setTimeout(() => resolve(chosen), 0), // click handlers run before this on all platforms
  });
}));
ipcMain.handle('shell:open', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

// ---------- updates for installed copies ----------
// Copies run with `npm start` update themselves through git. Installed ones (from the
// Releases page) ask GitHub whether there's a newer release and offer the download.
const RELEASES_API = 'https://api.github.com/repos/ImProjectz/SoundBox/releases/latest';
const newer = (a, b) => { // is version a newer than b?
  const pa = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0), pb = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
// ---------- updating from inside the app ----------
// The Update button downloads this computer's installer from the release and puts the new version
// in place: Windows runs the installer (it closes Soundbox, installs, and opens the new version);
// a Mac copies the new Soundbox.app over this one once Soundbox has quit, then opens it.
// Anything in the way (no installer for this computer, a folder Soundbox can't write to, a failed
// download or check): the installer opens in the browser instead, as before.
let pendingUpdate = null;
const macBundle = () => { const b = path.resolve(process.execPath, '../../..'); return b.endsWith('.app') ? b : null; };
function canInstallHere() {
  if (process.env.SB_UPDATE_TEST) return true;
  if (process.platform === 'win32') return true;
  if (process.platform !== 'darwin') return false;
  const b = macBundle();
  if (!b || /AppTranslocation|^\/Volumes\//.test(b)) return false; // opened from the disk image, or not yet moved to Applications
  try { fs.accessSync(path.dirname(b), fs.constants.W_OK); fs.accessSync(b, fs.constants.W_OK); return true; } catch { return false; }
}
// A download straight to disk, without holding it in memory; tells how far it is a few times a second.
// Fails when the disk is full or the connection stops before the announced length.
async function streamToFile(r, file, onProgress) {
  const total = +((r.headers && r.headers.get('content-length')) || 0), encoded = !!(r.headers && r.headers.get('content-encoding'));
  let got = 0, last = 0;
  const source = async function* () {
    if (!r.body || !r.body.getReader) { const b = Buffer.from(await r.arrayBuffer()); got = b.length; yield b; return; }
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.byteLength;
      yield Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      if (Date.now() - last > 150) { last = Date.now(); onProgress(got, total); }
    }
  };
  await pipeline(source, fs.createWriteStream(file));
  onProgress(got, total);
  if (total && !encoded && got !== total) throw new Error('the download was incomplete');
  return got;
}
async function downloadUpdate(u) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soundbox-update-'));
  const file = path.join(dir, u.name);
  const r = await (process.env.SB_UPDATE_TEST ? online.fetch : net.fetch)(u.url, { headers: { 'user-agent': 'Soundbox' } });
  if (!r.ok || !r.body) throw new Error(`the download failed (HTTP ${r.status})`);
  const got = await streamToFile(r, file, (n, total) => send('update:progress', { got: n, total: total || u.size }));
  if (u.size && got !== u.size) throw new Error('the download was incomplete');
  return file;
}
ipcMain.handle('update:install', async () => {
  const u = pendingUpdate;
  if (!u || !canInstallHere()) return { open: u ? u.url : null };
  try {
    const file = await downloadUpdate(u);
    send('update:progress', { installing: true });
    if (process.env.SB_UPDATE_TEST) return { ok: true, file };
    if (process.platform === 'win32') {
      // The one-click installer waits for Soundbox to close, installs, then opens the new version.
      updater.installWindows(file);
    } else {
      await updater.installMac(file, macBundle(), process.pid);
    }
    setTimeout(() => app.quit(), 300);
    return { ok: true };
  } catch (e) {
    log('Update failed:', e.message);
    return { error: e.message, open: u.url };
  }
});

ipcMain.handle('update:check', async () => {
  if (!app.isPackaged && !process.env.SB_UPDATE_TEST) return null;
  try {
    const r = await (process.env.SB_UPDATE_TEST ? online.fetch : net.fetch)(RELEASES_API, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Soundbox' } });
    if (!r.ok) return null;
    const rel = await r.json();
    const version = String(rel.tag_name || '').replace(/^v/, '');
    const current = process.env.SB_UPDATE_TEST || app.getVersion();
    if (!(version && !rel.draft && !rel.prerelease && newer(version, current) && /^https:\/\/github\.com\//.test(rel.html_url || ''))) return null;
    // Straight to this computer's installer when the release has one: the Mac file for this chip
    // (an Intel copy running on Apple Silicon gets the Apple Silicon one), otherwise the release page.
    const want = process.env.SB_UPDATE_TEST && process.env.SB_UPDATE_ASSET ? process.env.SB_UPDATE_ASSET : process.platform === 'win32' ? 'Soundbox-Windows-Setup.exe'
      : process.platform === 'darwin' ? (process.arch === 'arm64' || app.runningUnderARM64Translation ? 'Soundbox-mac-AppleSilicon.dmg' : 'Soundbox-mac-Intel.dmg') : null;
    const asset = (rel.assets || []).find((x) => x.name === want && /^https:\/\/github\.com\//.test(x.browser_download_url || ''));
    pendingUpdate = asset ? { version, name: asset.name, url: asset.browser_download_url, size: asset.size || 0, page: rel.html_url } : null;
    return { version, url: asset ? asset.browser_download_url : rel.html_url, inApp: !!(asset && canInstallHere()) };
  } catch (e) { log('Update check failed:', e.message); return null; }
});

// Thumbnails: return cached ones; WAVs are read here in the background, other formats
// are handed back to the renderer to decode with Web Audio.
ipcMain.handle('thumbs:get', (_e, paths) => {
  const ready = {}, decode = [];
  for (const p of paths || []) {
    const e = index.get(p); if (!e) continue;
    const c = thumbs.map.get(p);
    if (c && c.s === e.size && c.m === e.mtime) ready[p] = c.d;
    else if (['wav', 'bwf'].includes(e.ext)) { if (!thumbs.queue.includes(p)) thumbs.queue.push(p); }
    else decode.push(p);
  }
  pumpThumbs();
  return { ready, decode };
});
ipcMain.handle('thumbs:put', (_e, { path: p, data }) => {
  const e = index.get(p);
  if (e && typeof data === 'string' && data.length < 2000) { thumbs.map.set(p, { s: e.size, m: e.mtime, d: data }); saveThumbs(); }
});
// Online results' waveforms are cached too (keyed by result id), keeping the newest 5,000.
ipcMain.handle('thumbs:getOnline', (_e, ids) => {
  const out = {};
  for (const id of ids || []) { const c = thumbs.map.get('online:' + id); if (c) out[id] = c.d; }
  return out;
});
ipcMain.handle('thumbs:putOnline', (_e, { id, data }) => {
  if (typeof id !== 'string' || typeof data !== 'string' || data.length > 2000) return;
  const key = 'online:' + id;
  thumbs.map.delete(key); thumbs.map.set(key, { d: data });
  const online = [...thumbs.map.keys()].filter((k) => k.startsWith('online:'));
  for (const k of online.slice(0, Math.max(0, online.length - 5000))) thumbs.map.delete(k);
  saveThumbs();
});
ipcMain.handle('online:waveform', async (_e, id) => {
  try { return { points: await online.openverseWaveform(id) }; }
  catch (err) { return { error: err.message, limited: err.status === 429 }; }
});

// Waveform images that come with Freesound results (fetched here: the CDN may not allow CORS).
ipcMain.handle('image:bytes', async (_e, url) => {
  if (!/^https:\/\/([a-z0-9-]+\.)*(freesound|xeno-canto)\.org\//.test(url)) return null;
  try { const r = await online.fetch(url); return r.ok ? await r.arrayBuffer() : null; } catch { return null; }
});

ipcMain.handle('sources:check', async (_e, { id, key }) => (id === 'pixabay' ? visuals.checkPixabay(key) : online.checkSource(id, key)));

const sourceKeys = (s) => ({ freesound: s.settings.freesoundKey, jamendo: s.settings.jamendoClientId, europeana: s.settings.europeanaKey, xenocanto: s.settings.xenocantoKey });
ipcMain.handle('online:plan', (_e, q) => online.plan({ ...q, keys: sourceKeys(store.get()) }));
ipcMain.handle('online:search', async (_e, q) => {
  const s = store.get();
  try {
    const res = await online.search({ ...q, keys: sourceKeys(s) });
    const dls = s.downloads || {};
    for (const it of res.items) {
      const p = dls[it.id];
      if (p && fs.existsSync(p)) { it.localPath = p; it.localUrl = pathToFileURL(p).href; }
    }
    return res;
  } catch (err) {
    return { items: [], hasMore: false, error: err.message || String(err) };
  }
});

function safeName(s) {
  return String(s || 'sound').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'sound';
}

// File names for saved sounds: a template of text and {tags} (Settings → General).
const NAME_PRESETS = { 'title-creator-library': '{title} - {creator} - {library}', 'title-creator-id': '{title} - {creator} [{number}]', 'title-creator': '{title} - {creator}', 'creator-title': '{creator} - {title}', title: '{title}' };
const fileTemplate = (settings) => (settings.fileTemplate && settings.fileTemplate.trim()) || NAME_PRESETS[settings.fileNaming] || NAME_PRESETS['title-creator-library'];
function fileNameFrom(tpl, item) {
  const d = item.duration, cat = item.catName ? { name: item.catName } : item.sbCat && CATEGORIES.find((c) => c.id === item.sbCat);
  const len = d == null ? '' : d >= 60 ? `${Math.floor(d / 60)}m${String(Math.round(d % 60)).padStart(2, '0')}s` : `${Math.round(d)}s`;
  const v = {
    title: item.title || '', creator: item.creator || '', library: (item.sourceLabel || item.source || '').replace(/^Openverse · /, ''),
    category: cat ? cat.name : '', licence: item.license || '', length: len, date: new Date().toISOString().slice(0, 10),
    number: String(item.id || '').replace(/[^a-z0-9_-]/gi, '_'),
  };
  // An empty tag takes one separator with it (the one before it, or else the one after), and empty
  // brackets go, so a missing creator doesn't leave "Title - " or "[]" behind.
  let out = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? (v[k] || '\u0000') : m));
  out = out.replace(/(\s*[-_–·,]\s*)\u0000|\u0000(\s*[-_–·,]\s*)/g, '\u0000').replace(/\u0000/g, '');
  out = out.replace(/\(\s*\)|\[\s*\]/g, '');
  return out.replace(/^[\s\-_–·,]+|[\s\-_–·,]+$/g, '').replace(/\s{2,}/g, ' ');
}

ipcMain.handle('online:download', async (_e, item) => {
  const s = store.get();
  // Settings → General: a folder per library (the default), per category, or everything in one folder.
  const lib = safeName((item.sourceLabel || item.source).replace(/^Openverse · /, ''));
  const catName = item.sbCat && CATEGORIES.find((c) => c.id === item.sbCat);
  const sub = s.settings.dlFolders === 'none' ? '' : s.settings.dlFolders === 'library' ? lib : safeName(catName ? catName.name : 'Other');
  const dir = path.join(s.settings.downloadDir, sub);
  await fsp.mkdir(dir, { recursive: true });
  const url = item.downloadUrl || item.previewUrl;
  if (!/^https?:/.test(url)) throw new Error('No downloadable file for this result.');
  const r = await online.fetch(url);
  if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
  let ext = (item.ext || '').toLowerCase();
  if (!ext) {
    const ct = r.headers.get('content-type') || '';
    ext = ct.includes('wav') ? 'wav' : ct.includes('ogg') ? 'ogg' : ct.includes('flac') ? 'flac' : 'mp3';
  }
  // File name from the template in Settings → General. A taken name gets " (2)", " (3)"…
  const base = safeName(fileNameFrom(fileTemplate(s.settings), item)) || safeName(item.title) || 'Sound';
  let file = path.join(dir, `${base}.${ext}`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base} (${n}).${ext}`);
  const buf = Buffer.from(await r.arrayBuffer());
  await fsp.writeFile(file, buf);
  // License sidecar so attribution is never lost.
  await fsp.writeFile(file.replace(/\.[^.]+$/, '.license.txt'), licenseText(item), 'utf8');
  await appendCredits(s.settings.downloadDir, item);

  const downloads = { ...(s.downloads || {}), [item.id]: file };
  // Remember what it was online (music or sound effect, and its category) for your own folders.
  const info = { kind: item.category === 'music' ? 'music' : 'sfx', cat: typeof item.sbCat === 'string' ? item.sbCat.slice(0, 40) : null };
  store.update({ downloads, downloadInfo: { ...(s.downloadInfo || {}), [file]: info } });
  const st = await fsp.stat(file);
  const entry = toEntry(file, st, s.settings.downloadDir, null);
  entry.duration = item.duration || null;
  index.set(file, entry);
  store.saveIndex(index);
  if (entry.duration == null) queueMeta([entry]);
  return entry;
});

async function appendCredits(dir, item) {
  const f = path.join(dir, 'CREDITS.txt');
  const line = `${item.attribution}\n`;
  try {
    const cur = await fsp.readFile(f, 'utf8').catch(() => '');
    if (!cur.includes(line)) await fsp.appendFile(f, line, 'utf8');
  } catch {}
}

// The small text file next to a saved sound or clip, so its credit is never lost.
const licenseText = (item) => [
  `Title: ${item.title}`,
  `Creator: ${item.creator || 'Unknown'}`,
  `Source: ${item.sourceLabel} (${item.pageUrl || ''})`,
  `License: ${item.license}${item.licenseUrl ? ' — ' + item.licenseUrl : ''}`,
  '',
  `Attribution: ${item.attribution}`,
  `Downloaded: ${new Date().toISOString()}`,
].join('\n');

// ---------- Visuals: overlays, effects and footage (src/visuals.js, src/visual-library.js) ----------
const visualDir = () => store.get().settings.visualDir; // saved clips and made overlays, apart from the saved sounds
const oldVisualDir = () => path.join(store.get().settings.downloadDir, 'Visuals'); // where they went before they had their own folder: still listed
const isSavedVisual = (p) => isInside(p, visualDir()) || isInside(p, oldVisualDir());
const visualKeys = () => ({ pixabay: store.get().settings.pixabayKey });
const VISUAL_HOST = /^https:\/\/([a-z0-9-]+\.)*(pixabay\.com|archive\.org|nasa\.gov|fonts\.gstatic\.com|upload\.wikimedia\.org)\//i;
// Pixabay asks for its answers to be kept for a day; kept on disk, so a restart doesn't ask again.
const pixCache = (() => {
  const max = 150; let map = null, timer = null;
  const file = () => path.join(app.getPath('userData'), 'visuals-cache.json');
  const load = () => { if (!map) { map = new Map(); try { for (const [k, v] of JSON.parse(fs.readFileSync(file(), 'utf8'))) if (Date.now() - v.at < 86400e3) map.set(k, v); } catch {} } return map; };
  return { get: (k) => load().get(k), set: (k, v) => {
    load().delete(k); map.set(k, v); while (map.size > max) map.delete(map.keys().next().value);
    clearTimeout(timer); timer = setTimeout(() => fsp.writeFile(file(), JSON.stringify([...map])).catch(() => {}), 800);
  } };
})();
visuals.setCache(pixCache);
const withSaved = (items) => { // results you already saved play and drag from your disk
  const dls = store.get().downloads || {};
  for (const it of items) { const p = dls[it.id]; if (p && fs.existsSync(p)) { it.localPath = p; it.localUrl = pathToFileURL(p).href; } else { delete it.localPath; delete it.localUrl; } }
  return items;
};
const visualFavs = () => withSaved((store.get().visualFavorites || []).filter((it) => it.kind === 'online' || fs.existsSync(it.path)).map((it) => ({ ...it })));
function visualRoots() {
  const roots = [...(store.get().visualFolders || [])];
  for (const dl of [visualDir(), oldVisualDir()]) if (fs.existsSync(dl) && !roots.some((r) => samePathCase(r) === samePathCase(dl) || isInside(dl, r))) roots.push(dl);
  return roots;
}
let visualScan = null; // one scan at a time; asking again while it runs gets the same answer
function scanVisuals() {
  visualScan = visualScan || visualLibrary.scan(visualRoots(), path.join(app.getPath('userData'), 'visuals-index.json'))
    .then((list) => { // what Soundbox keeps about them: saved from online, your tags, and a category you picked
      const { tags = {}, visualCats = {}, converted = {} } = store.get(), hide = new Set();
      for (const e of list) { // a GIF and the clip made from it are one thing: the GIF is listed, your editor gets the clip
        const own = e.anim && (converted[e.path] || []).filter((c) => c.mtime === e.mtime && fs.existsSync(c.path));
        if (own && own.length) { e.clips = own.map(({ path: p, key }) => ({ path: p, key })); own.forEach((c) => hide.add(c.path)); }
        e.unclear = isInside(e.path, gifDir()); // you brought it in yourself: nobody says whether you may use it
      }
      if (hide.size) list = list.filter((e) => !hide.has(e.path));
      for (const e of list) { const own = VISUAL_CAT[visualCats[e.path]]; Object.assign(e, { saved: isSavedVisual(e.path), utags: tags[e.path] || [], autoCats: e.cats, catSet: !!own }, own ? { cats: [own.id] } : null); }
      return list;
    })
    .finally(() => { visualScan = null; });
  return visualScan;
}
ipcMain.handle('visuals:get', () => ({ folders: store.get().visualFolders || [], favorites: visualFavs(), categories: VISUAL_CATEGORIES.map(({ id, name, hint, color }) => ({ id, name, hint, color })), dir: visualDir() }));
ipcMain.handle('visuals:scan', () => scanVisuals());
ipcMain.handle('visuals:addFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections'], title: 'Add folders with overlays, clips or images' });
  if (!r.canceled) store.update({ visualFolders: [...new Set([...(store.get().visualFolders || []), ...r.filePaths])] });
  startWatchers();
  return store.get().visualFolders || [];
});
ipcMain.handle('visuals:removeFolder', (_e, dir) => {
  store.update({ visualFolders: (store.get().visualFolders || []).filter((d) => d !== dir) });
  startWatchers();
  return store.get().visualFolders;
});
ipcMain.handle('visuals:rename', async (_e, { path: p, name }) => {
  if (typeof p !== 'string' || !visualLibrary.isVisual(path.extname(p).toLowerCase()) || !visualRoots().some((r) => isInside(p, r))) return { error: 'This file is no longer in your folders. Rescan them and try again.' };
  const r = await renameOnDisk(p, name);
  return r.error ? r : { path: r.path, favorites: visualFavs() };
});
// Categories you picked for your own clips. changes: { path: categoryId, or null for automatic }
ipcMain.handle('visuals:cats', (_e, changes) => {
  const o = { ...(store.get().visualCats || {}) };
  for (const [p, id] of Object.entries(changes || {})) { if (id && VISUAL_CAT[id]) o[p] = id; else delete o[p]; }
  store.update({ visualCats: o });
});
ipcMain.handle('visuals:plan', (_e, q) => visuals.plan({ ...q, keys: visualKeys() }));
ipcMain.handle('visuals:search', async (_e, q) => {
  try { const res = await visuals.search({ ...q, keys: visualKeys() }); withSaved(res.items); return res; }
  catch (err) { return { items: [], hasMore: false, error: err.message || String(err), needsKey: !!err.needsKey }; }
});
ipcMain.handle('visuals:pack', async (_e, id) => {
  try { const r = await visuals.pack(id); withSaved(r.items); return r; } catch (err) { return { items: [], error: err.message || String(err) }; }
});
// What's behind the subject, read from the picture: mostly green (green screen), a black surround
// (blend it with Screen), or neither. src: a preview picture online, or one of your files.
function backgroundOf(img) {
  if (!img || img.isEmpty()) return null;
  const w = 32, h = 18, b = img.resize({ width: w, height: h, quality: 'good' }).toBitmap(); // BGRA
  if (b.length < w * h * 4) return null;
  let green = 0, dark = 0, edge = 0, edgeDark = 0, edgeGreen = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, B = b[i], G = b[i + 1], R = b[i + 2];
    const isGreen = G > 80 && G > R * 1.35 && G > B * 1.35, isDark = 0.3 * R + 0.59 * G + 0.11 * B < 26;
    green += isGreen; dark += isDark;
    if (x < 2 || y < 1 || x >= w - 2 || y >= h - 1) { edge++; edgeDark += isDark; edgeGreen += isGreen; }
  }
  const n = w * h;
  if (green / n > 0.35 && edgeGreen / edge > 0.55) return 'green';
  if (edgeDark / edge > 0.8 && dark / n > 0.4 && dark / n < 0.995) return 'black';
  return null;
}
const thumbOf = (p) => (process.platform === 'linux' ? Promise.resolve(null) : nativeImage.createThumbnailFromPath(p, { width: 480, height: 270 }).catch(() => null));
ipcMain.handle('visuals:background', async (_e, src) => {
  try {
    if (src.path) return backgroundOf(/\.(png|jpe?g)$/i.test(src.path) ? nativeImage.createFromPath(src.path) : await thumbOf(src.path));
    if (!VISUAL_HOST.test(src.url || '')) return null;
    const r = await online.fetch(src.url); if (!r.ok) return null;
    return backgroundOf(nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer())));
  } catch { return null; }
});
// A still for your own clips, made by the system (it also knows ProRes, which the window can't play).
ipcMain.handle('visuals:poster', async (_e, p) => {
  if (typeof p !== 'string' || !fs.existsSync(p)) return null;
  const img = await thumbOf(p);
  return img && !img.isEmpty() ? img.toDataURL() : null;
});
ipcMain.handle('visuals:fav', (_e, item) => {
  const id = item && (item.id || item.path);
  const list = store.get().visualFavorites || [];
  if (typeof id === 'string') {
    const { localPath, localUrl, ...keep } = item;
    store.update({ visualFavorites: list.some((x) => x.id === id) ? list.filter((x) => x.id !== id) : [keep, ...list].slice(0, 5000) });
  }
  return visualFavs();
});
// ---------- overlays Soundbox makes itself (renderer/overlays.js): the window sends encoded frames ----------
const making = new Map(); // id → { writer, part, name }
const whole = (v, lo, hi) => { const n = Math.round(+v); if (!(n >= lo && n <= hi)) throw new Error('Unexpected overlay settings.'); return n; };
ipcMain.handle('overlay:start', async (_e, o) => {
  const info = { width: whole(o.width, 16, 8192), height: whole(o.height, 16, 8192), num: whole(o.num, 1, 240000), den: whole(o.den, 1, 2000), info: { v: 1, bg: ['black', 'grey'].includes(o.bg) ? o.bg : null, opts: o.opts } };
  if (JSON.stringify(info.info).length > 3000) throw new Error('Unexpected overlay settings.');
  const dir = path.join(visualDir(), 'My overlays'), id = crypto.randomBytes(6).toString('hex');
  await fsp.mkdir(dir, { recursive: true });
  const part = path.join(dir, `.${id}.part`);
  making.set(id, { writer: await Mp4Writer.open(part, info), part, dir, name: safeName(o.name) });
  return id;
});
const bytes = (d) => Buffer.from(d.buffer || d, d.byteOffset || 0, d.byteLength);
ipcMain.handle('overlay:frame', async (_e, id, data, info) => {
  const m = making.get(id), b = bytes(data), at = whole(info.frame, 0, 1e6); if (!m) return;
  for (let k = 0; k < whole(info.copies || 1, 1, 1e5); k++) await m.writer.add(b, { frame: at + k, key: info.key });
});
const freeName = (dir, base, ext) => { let f = path.join(dir, `${base}.${ext}`); for (let n = 2; fs.existsSync(f); n++) f = path.join(dir, `${base} (${n}).${ext}`); return f; };
ipcMain.handle('overlay:finish', async (_e, id, avcC) => {
  const m = making.get(id); if (!m) throw new Error('This overlay was cancelled.');
  making.delete(id);
  try {
    await m.writer.finish(avcC);
    const file = freeName(m.dir, m.name, 'mp4');
    await fsp.rename(m.part, file);
    return { path: file, url: pathToFileURL(file).href };
  } catch (e) { await m.writer.abort(); throw e; }
});
const cancelOverlay = async (id) => { const m = making.get(id); if (m) { making.delete(id); await m.writer.abort(); } };
ipcMain.handle('overlay:cancel', (_e, id) => cancelOverlay(id));

// ---------- GIFs, stickers and other moving pictures (renderer/convert-worker.js) ----------
// The window turns them into ProRes clips with transparency; here they are read, and written to disk.
const gifDir = () => path.join(visualDir(), 'My GIFs'); // the ones you add yourself, and clips made from GIFs in your folders
const listedVisual = (p) => typeof p === 'string' && visualRoots().some((r) => isInside(p, r)) && fs.existsSync(p);
// The bytes of a picture: { item } online, { path } in your folders (of a clip Soundbox made: the GIF it was made from).
ipcMain.handle('gif:read', async (_e, { item, path: p }) => {
  if (item) {
    if (!VISUAL_HOST.test(item.downloadUrl || '')) throw new Error('No downloadable file for this result.');
    const r = await online.fetch(item.downloadUrl), pause = Math.ceil((+(r.headers && r.headers.get('retry-after')) || 60) / 60);
    if (r.status === 429) throw new Error(`${item.sourceLabel} is getting too many requests. Try again in ${pause > 1 ? `${pause} minutes` : 'a minute'}.`);
    if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
    if (/text\/html|application\/json/i.test(String((r.headers && r.headers.get('content-type')) || ''))) throw new Error(`${item.sourceLabel} sent a web page instead of the picture. Try again in a minute.`);
    return { data: Buffer.from(await r.arrayBuffer()), type: item.anim };
  }
  if (!listedVisual(p)) throw new Error('This file is no longer in your folders.');
  const ext = path.extname(p).toLowerCase(), size = fs.statSync(p).size, info = (await visualLibrary.probe(p, ext, size)) || {};
  if (info.anim) return { data: await fsp.readFile(p), type: info.anim };
  if (!info.src) throw new Error('This isn\'t a GIF.');
  const fh = await fsp.open(p, 'r');
  try { const b = Buffer.alloc(info.src.size); await fh.read(b, 0, b.length, info.src.at); return { data: b, type: info.src.type }; } finally { await fh.close(); }
});
// Where it goes. { item } from online: like any saved clip. { from } a GIF in your folders, or { name } one you dropped: My GIFs.
async function gifPlace({ item, from, name }) {
  if (item) return visualPlace(item);
  if (from && !listedVisual(from)) throw new Error('This file is no longer in your folders.');
  await fsp.mkdir(gifDir(), { recursive: true });
  return { dir: gifDir(), base: safeName(from ? path.basename(from, path.extname(from)) : String(name || '')) || 'GIF' };
}
async function gifDone({ item, from, key }, file) {
  if (item) await visualSaved(item, file);
  if (from) {
    const all = store.get().converted || {}, mtime = fs.statSync(from).mtimeMs;
    store.update({ converted: { ...all, [from]: [...(all[from] || []).filter((c) => c.mtime === mtime && c.key !== key && fs.existsSync(c.path)), { path: file, mtime, key: String(key) }] } });
  }
  return { path: file, url: pathToFileURL(file).href };
}
ipcMain.handle('gif:start', async (_e, o) => {
  const type = String((o.source || {}).type), data = bytes(o.source.data);
  if (!/^image\/[a-z]+$/.test(type) || data.length > 200e6) throw new Error('This picture is too large.');
  const { dir, base } = await gifPlace(o), id = crypto.randomBytes(6).toString('hex'), part = path.join(dir, `.${id}.part`);
  making.set(id, { writer: await Mp4Writer.open(part, { width: whole(o.width, 1, 8192), height: whole(o.height, 1, 8192), num: whole(o.num, 1, 240000), den: whole(o.den, 1, 2000), info: { v: 1 }, codec: 'prores', alpha: !!o.alpha, source: { type, data } }), part, dir, name: base, from: { item: o.item, from: o.from, key: o.key } });
  return id;
});
ipcMain.handle('gif:finish', async (_e, id, times) => {
  const m = making.get(id); if (!m) throw new Error('stopped');
  making.delete(id);
  try {
    const most = Math.max(1, Math.floor(2e9 / m.writer.samples.reduce((n, s) => n + s.size, 1))); // never more than 2 GB of the same loop
    await m.writer.repeat(Math.min(whole(times, 1, 10000), most)); await m.writer.finish();
    const file = freeName(m.dir, m.name, 'mov'); await fsp.rename(m.part, file);
    return await gifDone(m.from, file);
  } catch (e) { await m.writer.abort(); throw e; }
});
// One that doesn't move: a PNG (or the JPEG it was) is all an editor needs.
ipcMain.handle('gif:still', async (_e, o) => {
  const { dir, base } = await gifPlace(o), b = bytes(o.data), file = freeName(dir, base, b[0] === 0xff ? 'jpg' : 'png');
  await fsp.writeFile(file, b);
  return gifDone(o, file);
});

const visualJobs = new Map(); // id → the save that's running
ipcMain.handle('visuals:download', (_e, item) => {
  if (!item || typeof item.id !== 'string' || !VISUAL_HOST.test(item.downloadUrl || '')) throw new Error('No downloadable file for this result.');
  if (!visualJobs.has(item.id)) visualJobs.set(item.id, saveVisual(item).finally(() => visualJobs.delete(item.id)));
  return visualJobs.get(item.id);
});
// The folder and the name a saved clip gets.
async function visualPlace(item) {
  const s = store.get();
  const cat = VISUAL_CAT[(item.cats || [])[0]] || VISUAL_CAT[guessVisual(item.title, (item.tags || []).join(' '))[0]];
  const catName = cat ? cat.name : 'Other';
  // The same choices as for sounds (Settings → General): a folder per category, per library or none, and your name pattern.
  const sub = s.settings.dlFolders === 'none' ? '' : safeName(s.settings.dlFolders === 'library' ? item.sourceLabel : catName);
  const dir = path.join(visualDir(), sub);
  await fsp.mkdir(dir, { recursive: true });
  return { dir, base: safeName(fileNameFrom(fileTemplate(s.settings), { ...item, id: item.id.replace(/^v:/, ''), catName })) || safeName(item.title) || 'Clip' };
}
// …and what's kept about it: the licence next to it, the credit, and that you have it.
async function visualSaved(item, file) {
  await fsp.writeFile(file.replace(/\.[^.]+$/, '.license.txt'), licenseText(item), 'utf8').catch(() => {});
  await appendCredits(visualDir(), item);
  store.update({ downloads: { ...(store.get().downloads || {}), [item.id]: file } });
}
async function saveVisual(item) {
  const { dir, base } = await visualPlace(item);
  const r = await online.fetch(item.downloadUrl);
  if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
  const type = String((r.headers && r.headers.get('content-type')) || '');
  if (/text\/html|application\/json/i.test(type)) throw new Error(`${item.sourceLabel} sent a web page instead of the clip. Try again in a minute.`);
  const ext = visualLibrary.isVisual('.' + String(item.ext || '').toLowerCase()) ? String(item.ext).toLowerCase() : 'mp4';
  // Written next to its final place and renamed at the end: a half-finished clip never looks like a whole one.
  const part = path.join(dir, `.${crypto.randomBytes(6).toString('hex')}.part`);
  try {
    await streamToFile(r, part, (got, total) => send('visuals:progress', { id: item.id, got, total: total || item.size || 0 }));
    const file = freeName(dir, base, ext); await fsp.rename(part, file);
    await visualSaved(item, file);
    return { path: file, url: pathToFileURL(file).href };
  } catch (e) { await fsp.rm(part, { force: true }).catch(() => {}); throw e; }
}

ipcMain.handle('resolve:send', (_e, payload) => {
  const s = store.get().settings;
  return runBridge({ ...payload, bin: s.resolveBin || 'Soundbox' });
});

// ---------- editing software (see src/hosts.js) ----------
const resourceDir = (name) => {
  const packaged = path.join(process.resourcesPath || '', name);
  return app.isPackaged && fs.existsSync(packaged) ? packaged : path.join(__dirname, '..', name);
};
ipcMain.handle('hosts:list', async () => ({
  hosts: await hosts.detect({
    icons: !process.env.SB_SAFE_MODE, // safe mode: no app icons, just initials
    getFileIcon: (p, o) => app.getFileIcon(p, o), // Windows (macOS reads the icon files itself)
    cacheDir: path.join(app.getPath('userData'), 'editor-icons'),
  }),
  premiereConnected: hosts.premiereConnected(),
}));
ipcMain.handle('host:send', async (_e, { host, action, files, blend }) => {
  const bin = store.get().settings.resolveBin || 'Soundbox';
  let valid = (files || []).filter((f) => f && typeof f.path === 'string' && fs.existsSync(f.path));
  if (!valid.length) return { ok: false, error: 'No files to send (are they downloaded?).' };
  // Clips and pictures from the visuals browser: the facts come from the file itself (the download can differ from the preview).
  valid = await Promise.all(valid.map(async (f) => {
    if (f.kind !== 'video' && f.kind !== 'image') return f;
    const p = (await visualLibrary.probe(f.path, path.extname(f.path).toLowerCase(), fs.statSync(f.path).size)) || {};
    return { path: f.path, kind: f.kind, duration: p.duration || f.duration || null, width: p.width || null, height: p.height || null, fps: p.fps || null, ...(p.src && p.alpha ? { alpha: 'straight' } : {}), ...(p.hasAudio === undefined ? {} : { hasAudio: p.hasAudio }) };
  }));
  const extra = blend === 'screen' || blend === 'overlay' ? { blend } : {};
  if (host === 'resolve') return runBridge({ action, files: valid, bin, ...extra });
  if (host === 'premiere') { startPremiereBridge(); return hosts.sendToPremiere({ action, files: valid, bin, ...extra }); }
  if (host === 'fcp' && action === 'import') return hosts.sendToFinalCut(valid, bin, path.join(app.getPath('temp'), 'soundbox'));
  return { ok: false, error: 'This editor only accepts files by drag and drop.' };
});
ipcMain.handle('premiere:install', async () => {
  try { startPremiereBridge(); return await hosts.installPremierePanel(path.join(resourceDir('hosts'), 'premiere-panel')); }
  catch (e) { return { ok: false, error: `Couldn't install the panel: ${e.message}` }; }
});
ipcMain.handle('premiere:status', () => hosts.premiereConnected());
