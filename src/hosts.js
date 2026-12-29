// Editing software Soundbox can send sounds to.
//
// Drag & drop works with every editor. Beyond that:
//   DaVinci Resolve  Import (Media Pool) + At Playhead, via Resolve's scripting API (Studio) — see resolve/
//   Premiere Pro     Import + At Playhead, via a small Soundbox panel inside Premiere — see hosts/premiere-panel/
//   Final Cut Pro    Import into an event, by opening a generated FCPXML file (macOS)
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');

const MAC = process.platform === 'darwin', WIN = process.platform === 'win32';
const PF = process.env.ProgramFiles || 'C:\\Program Files';
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

const HOSTS = [
  { id: 'resolve', name: 'DaVinci Resolve', short: 'Resolve', initials: 'DR', import: 'Import', playhead: true,
    note: 'Import (into the Media Pool) and At Playhead need Resolve Studio with external scripting set to Local.',
    mac: ['/Applications/DaVinci Resolve/DaVinci Resolve.app'], win: [path.join(PF, 'Blackmagic Design', 'DaVinci Resolve', 'Resolve.exe')] },
  { id: 'premiere', name: 'Adobe Premiere Pro', short: 'Premiere', initials: 'Pr', import: 'Import', playhead: true,
    note: 'Import and At Playhead use the Soundbox panel inside Premiere (Settings → Install Premiere panel).',
    mac: ['/Applications/Adobe Premiere Pro */Adobe Premiere Pro *.app'], win: [path.join(PF, 'Adobe', 'Adobe Premiere Pro *', 'Adobe Premiere Pro.exe')] },
  { id: 'fcp', name: 'Final Cut Pro', short: 'Final Cut', initials: 'FC', import: 'Import', playhead: false, macOnly: true,
    note: 'Import adds the sounds to an event in Final Cut. To place one at the playhead, drag it onto the timeline.',
    mac: ['/Applications/Final Cut Pro.app'], win: [] },
];

// Tiny glob: '*' within a single path segment.
function expand(pattern) {
  const parts = pattern.split(/[\\/]/);
  let found = [parts[0] === '' ? path.sep : parts[0] + path.sep];
  for (const seg of parts.slice(1)) {
    const next = [];
    for (const dir of found) {
      if (!seg.includes('*')) { next.push(path.join(dir, seg)); continue; }
      const rx = new RegExp('^' + seg.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
      let names = []; try { names = fs.readdirSync(dir); } catch {}
      for (const n of names.sort().reverse()) if (rx.test(n)) next.push(path.join(dir, n)); // newest version first
    }
    found = next;
  }
  return found.filter((p) => fs.existsSync(p));
}

// macOS: the app's own .icns file, converted to PNG by `sips` in a separate process.
// Not app.getFileIcon: on macOS 26 that crashes the whole app (SIGTRAP), and a crash in
// a separate `sips` process can't take Soundbox down. Converted icons are cached.
const BIN = { plutil: '/usr/bin/plutil', defaults: '/usr/bin/defaults', sips: '/usr/bin/sips' };
const runOut = (cmd, args) => new Promise((resolve) => {
  try { execFile(cmd, args, { timeout: 10000 }, (err, stdout) => resolve(err ? null : String(stdout).trim())); }
  catch { resolve(null); }
});
async function macAppIcon(appPath, cacheDir) {
  const contents = path.join(appPath, 'Contents');
  const name = (await runOut(BIN.plutil, ['-extract', 'CFBundleIconFile', 'raw', '-o', '-', path.join(contents, 'Info.plist')]))
    || (await runOut(BIN.defaults, ['read', path.join(contents, 'Info'), 'CFBundleIconFile']));
  const icns = [name && (path.extname(name) ? name : name + '.icns'), 'AppIcon.icns']
    .filter(Boolean).map((n) => path.join(contents, 'Resources', n)).find((p) => fs.existsSync(p));
  if (!icns) return null; // icon only in an asset catalog: the menu shows initials instead
  const key = crypto.createHash('sha1').update(icns + (await fsp.stat(icns)).mtimeMs).digest('hex').slice(0, 16);
  const png = path.join(cacheDir, key + '.png');
  if (!fs.existsSync(png)) {
    await fsp.mkdir(cacheDir, { recursive: true });
    await runOut(BIN.sips, ['-s', 'format', 'png', '-Z', '64', icns, '--out', png]);
    if (!fs.existsSync(png)) return null;
  }
  return 'data:image/png;base64,' + (await fsp.readFile(png)).toString('base64');
}

// Which editors are installed here, with their real icons (from the apps themselves).
// icons: false skips them (safe mode); the menu then shows initials.
async function detect({ getFileIcon, cacheDir, icons = true }) {
  const override = process.env.SB_HOST_PATHS ? JSON.parse(process.env.SB_HOST_PATHS) : {}; // tests
  const out = [];
  for (const h of HOSTS) {
    const patterns = override[h.id] ? [override[h.id]] : MAC ? h.mac : WIN ? h.win : [];
    const appPath = patterns.flatMap(expand)[0] || null;
    let icon = null;
    if (appPath && icons) {
      try { icon = MAC ? await macAppIcon(appPath, cacheDir) : (await getFileIcon(appPath, { size: 'large' })).toDataURL(); } catch {}
    }
    const unavailable = (h.macOnly && !MAC && !override[h.id]) ? 'macOS only' : (h.winOnly && !WIN && !override[h.id]) ? 'Windows only' : null;
    const { mac, win, ...pub } = h;
    out.push({ ...pub, installed: !!appPath, appPath, icon, unavailable });
  }
  return out;
}

// ---------- Final Cut Pro: import via FCPXML ----------
const RATES = { 32000: '32k', 44100: '44.1k', 48000: '48k', 88200: '88.2k', 96000: '96k', 176400: '176.4k', 192000: '192k' };
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// One frame as a fraction of a second, the way Final Cut writes it: 23.98 → 1001/24000, 25 → 100/2500.
function frameTime(fps) {
  const f = fps > 1 && fps < 241 ? fps : 25, whole = Math.round(f);
  return Math.abs(f - whole * 1000 / 1001) < Math.abs(f - whole) ? [1001, whole * 1000] : [100, whole * 100];
}
const frames = (f) => { const [n, d] = frameTime(f.fps); return `${Math.max(1, Math.floor((f.duration || 1) * d / n + 0.02)) * n}/${d}s`; }; // whole frames only
function fcpxml(files, eventName) {
  const t = (sec) => `${Math.max(1, Math.round((sec || 1) * 48000))}/48000s`;
  const name = (f) => xmlEsc(path.basename(f.path, path.extname(f.path)));
  const formats = [];
  const assets = files.map((f, i) => {
    if (f.kind === 'video' || f.kind === 'image') { // picture: its size, and for video its frame rate
      const still = f.kind === 'image', [num, den] = frameTime(f.fps), size = f.width && f.height ? ` width="${f.width}" height="${f.height}"` : '';
      formats.push(`    <format id="f${i + 1}"${still ? ' name="FFVideoFormatRateUndefined"' : ` frameDuration="${num}/${den}s"`}${size}/>`);
      const sound = !still && f.hasAudio ? ' hasAudio="1" audioSources="1" audioChannels="2"' : '';
      return `    <asset id="a${i + 1}" name="${name(f)}" start="0s" duration="${still ? '0s' : frames(f)}" hasVideo="1" videoSources="1" format="f${i + 1}"${sound}>\n` +
        `      <media-rep kind="original-media" src="${xmlEsc(pathToFileURL(f.path).href)}"/>\n    </asset>`;
    }
    const rate = RATES[f.sampleRate] ? ` audioRate="${RATES[f.sampleRate]}"` : '';
    return `    <asset id="a${i + 1}" name="${name(f)}" start="0s" duration="${t(f.duration)}" hasAudio="1" audioSources="1" audioChannels="${f.channels || 2}"${rate}>\n` +
      `      <media-rep kind="original-media" src="${xmlEsc(pathToFileURL(f.path).href)}"/>\n    </asset>`;
  }).join('\n');
  const clips = files.map((f, i) => f.kind === 'image' ? `    <clip name="${name(f)}" duration="5s" format="f${i + 1}">\n      <video ref="a${i + 1}" name="${name(f)}" offset="0s" duration="5s"/>\n    </clip>`
    : f.kind === 'video' ? `    <asset-clip ref="a${i + 1}" name="${name(f)}" duration="${frames(f)}" format="f${i + 1}"/>`
    : `    <asset-clip ref="a${i + 1}" name="${name(f)}" duration="${t(f.duration)}" audioRole="${f.music ? 'music' : 'effects'}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.9">\n  <resources>\n${formats.length ? formats.join('\n') + '\n' : ''}${assets}\n  </resources>\n` +
    `  <event name="${xmlEsc(eventName)}">\n${clips}\n  </event>\n</fcpxml>\n`;
}
async function sendToFinalCut(files, eventName, tmpDir) {
  if (!MAC) return { ok: false, error: 'Final Cut Pro is only available on macOS.' };
  const file = path.join(tmpDir, `soundbox-${Date.now()}.fcpxml`);
  await fsp.mkdir(tmpDir, { recursive: true });
  await fsp.writeFile(file, fcpxml(files, eventName), 'utf8');
  return new Promise((resolve) => {
    const p = spawn('open', ['-a', 'Final Cut Pro', file]);
    p.on('error', (e) => resolve({ ok: false, error: `Could not open Final Cut Pro: ${e.message}` }));
    p.on('close', (code) => resolve(code === 0
      ? { ok: true, message: `Sent ${files.length} ${files.some((f) => f.kind === 'video' || f.kind === 'image') ? 'clip' : 'sound'}${files.length > 1 ? 's' : ''} to Final Cut Pro. Pick a library if it asks; ${files.length > 1 ? 'they go' : 'it goes'} into the event "${eventName}".` }
      : { ok: false, error: 'Final Cut Pro did not open. Is it installed in Applications?' }));
  });
}

// ---------- Premiere Pro: talk to the Soundbox panel over localhost ----------
// The panel (hosts/premiere-panel) polls /next for commands and posts back to /result.
const premiere = { server: null, port: 47821, token: null, queue: [], waiting: new Map(), lastSeen: 0, panel: 0 };
const PANEL_VERSION = 3; // 2: video, 3: more blend modes. Same number as "&v=" in hosts/premiere-panel/index.html
function startPremiereBridge(tokenFile) {
  if (premiere.server) return;
  try { premiere.token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch {}
  if (!premiere.token) { premiere.token = crypto.randomBytes(16).toString('hex'); try { fs.writeFileSync(tokenFile, premiere.token); } catch {} }
  premiere.server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (u.searchParams.get('token') !== premiere.token) { res.writeHead(403); return res.end(); }
    premiere.lastSeen = Date.now();
    if (u.pathname === '/premiere/next') premiere.panel = +u.searchParams.get('v') || 1;
    if (u.pathname === '/premiere/next') {
      const cmd = premiere.queue.shift();
      if (!cmd) { res.writeHead(204); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(cmd));
    }
    if (u.pathname === '/premiere/result' && req.method === 'POST') {
      let body = ''; req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
      req.on('end', () => {
        try { const { id, result } = JSON.parse(body); const w = premiere.waiting.get(id); if (w) { premiere.waiting.delete(id); w(result); } } catch {}
        res.writeHead(204); res.end();
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  premiere.server.on('error', () => { premiere.server = null; }); // port taken: Premiere actions will report it
  premiere.server.listen(premiere.port, '127.0.0.1');
}
const premiereConnected = () => Date.now() - premiere.lastSeen < 3000;
function sendToPremiere(payload) {
  if (!premiere.server) return Promise.resolve({ ok: false, error: `Soundbox couldn't open its connection for Premiere (port ${premiere.port} is in use).` });
  if (!premiereConnected()) return Promise.resolve({ ok: false, error: 'Open the Soundbox panel in Premiere Pro (Window → Extensions → Soundbox). Install it from Settings first if you haven\'t.' });
  // Premiere is still running the panel from before video: it would put a picture on a sound track.
  if (premiere.panel < PANEL_VERSION && (payload.files || []).some((f) => f.kind === 'video' || f.kind === 'image'))
    return Promise.resolve({ ok: false, error: 'Restart Premiere Pro once: its Soundbox panel has been updated to handle video.' });
  const id = crypto.randomBytes(6).toString('hex');
  premiere.queue.push({ id, ...payload });
  return new Promise((resolve) => {
    const timer = setTimeout(() => { premiere.waiting.delete(id); premiere.queue = premiere.queue.filter((c) => c.id !== id); resolve({ ok: false, error: 'Premiere Pro didn\'t answer. Is a project open?' }); }, 20000);
    premiere.waiting.set(id, (result) => {
      clearTimeout(timer);
      const s = String(result || '');
      resolve(s.startsWith('ok:') ? { ok: true, message: s.slice(3) } : { ok: false, error: s.replace(/^error:/, '') || 'Premiere Pro reported an error.' });
    });
  });
}

const panelBase = () => process.env.SB_CEP_DIR || (MAC ? path.join(os.homedir(), 'Library', 'Application Support', 'Adobe', 'CEP', 'extensions') // (SB_CEP_DIR: tests)
  : WIN ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Adobe', 'CEP', 'extensions') : null);
// Premiere runs its own copy of the panel: bring one you installed earlier up to date with this
// version of Soundbox. Premiere picks it up the next time it starts. Not installed: nothing happens.
async function refreshPremierePanel(srcDir) {
  const base = panelBase(); if (!base) return false;
  const dest = path.join(base, 'com.soundbox.premiere');
  let changed = false;
  for (const f of ['index.html', 'host.jsx', path.join('CSXS', 'manifest.xml')]) {
    const have = await fsp.readFile(path.join(dest, f)).catch(() => null), now = await fsp.readFile(path.join(srcDir, f));
    if (!have) { if (f === 'index.html') return false; } else if (have.equals(now)) continue;
    await fsp.mkdir(path.dirname(path.join(dest, f)), { recursive: true }); await fsp.writeFile(path.join(dest, f), now); changed = true;
  }
  return changed;
}

// Install the panel into Premiere's extensions folder and allow unsigned panels.
async function installPremierePanel(srcDir) {
  const base = panelBase();
  if (!base) return { ok: false, error: 'Premiere Pro runs on macOS and Windows only.' };
  const dest = path.join(base, 'com.soundbox.premiere');
  await fsp.rm(dest, { recursive: true, force: true });
  await fsp.mkdir(dest, { recursive: true });
  await fsp.cp(srcDir, dest, { recursive: true });
  await fsp.writeFile(path.join(dest, 'config.js'), `window.SOUNDBOX = ${JSON.stringify({ port: premiere.port, token: premiere.token })};\n`);
  // Unsigned panels need PlayerDebugMode for each CEP version Premiere may use.
  const versions = [9, 10, 11, 12, 13];
  await Promise.all(versions.map((v) => new Promise((r) => {
    if (MAC) execFile('defaults', ['write', `com.adobe.CSXS.${v}`, 'PlayerDebugMode', '1'], () => r());
    else execFile('reg', ['add', `HKCU\\Software\\Adobe\\CSXS.${v}`, '/v', 'PlayerDebugMode', '/t', 'REG_SZ', '/d', '1', '/f'], () => r());
  })));
  return { ok: true, message: 'Installed. Restart Premiere Pro, then open Window → Extensions → Soundbox (keep it open, it can be tucked away).' };
}

module.exports = { HOSTS, BIN, macAppIcon, detect, fcpxml, sendToFinalCut, startPremiereBridge, sendToPremiere, premiereConnected, installPremierePanel, refreshPremierePanel, premiere };
