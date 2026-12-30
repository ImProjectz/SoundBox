// Makes a few overlays in the real app and looks at the files (.github/workflows/overlay-test.yml).
//   npx electron -r ./.github/scripts/overlay-test.js .
// The video encoder differs per computer: Apple's on a Mac, the graphics card's or the built-in one elsewhere.
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundbox-overlays-'));
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ settings: { downloadDir: path.join(dir, 'files') } }));
process.env.SB_USER_DATA = dir; process.env.SB_DOCUMENTS = path.join(dir, 'Documents');
const { app } = require('electron');
let failed = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) failed++; };
const quit = (code) => { console.log(code ? 'FAILED' : 'ALL PASSED'); app.exit(code); };
setTimeout(() => { console.log('FAIL took too long'); quit(1); }, 9 * 60000);

// in the window: make one the way a person does, then play it back and measure its light at a few moments
const make = async (id, fmt, moments) => {
  const wait = async (f, ms, what) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`waited for ${what}; the app says: ${document.querySelector('#toast').textContent}`); await new Promise((r) => setTimeout(r, 50)); } };
  document.querySelector('.mode-card[data-mode="visuals"]').click(); (await wait(() => document.querySelector('#vMake'), 9000, 'the Visuals tab')).click();
  const name = SBOverlays.byId[id].name, tile = await wait(() => [...document.querySelectorAll('.vt.make')].find((x) => x.querySelector('.vt-name').textContent === name), 9000, 'the tile'); tile.click();
  for (const k in fmt) { const s = await wait(() => document.querySelector(`[data-mkfmt="${k}"]`), 9000, 'the settings'); s.value = fmt[k]; if (!s.value) throw new Error(`no such choice: ${fmt[k]}`); s.dispatchEvent(new Event('change', { bubbles: true })); }
  const t = performance.now(); (await wait(() => document.querySelector('[data-go="create"]'), 9000, 'the button')).click();
  const it = await wait(() => Visuals.state.sel && Visuals.state.sel.made && Visuals.state.sel, 240000, 'the file'), seconds = (performance.now() - t) / 1000;
  const v = document.createElement('video'); v.muted = true; v.src = it.url; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('the file does not play')); });
  const c = new OffscreenCanvas(160, 90), g = c.getContext('2d', { willReadFrequently: true }), light = [];
  for (const m of moments) { await new Promise((r) => { v.onseeked = r; v.currentTime = Math.max(0.001, v.duration * m); }); g.drawImage(v, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i + 1]; light.push(Math.round(s / (d.length / 4))); }
  return { path: it.path, width: v.videoWidth, height: v.videoHeight, duration: v.duration, fps: it.fps, light, seconds };
};
const JOBS = [
  ['grain', { size: '1920x1080', fps: '24', dur: '5' }, [0.1, 0.5, 0.9], (l) => l.every((x) => Math.abs(x - 128) <= 4), 'mid-grey throughout'],
  ['burn', { size: '3840x2160', fps: '23.976', dur: '1' }, [0, 0.5, 0.999], (l) => l[0] < 6 && l[1] > 180 && l[2] < 12, 'black, bright, black'],
  ['vhs', { size: '1080x1920', fps: '60', dur: '5' }, [0.2, 0.6], (l) => l.every((x) => x > 1 && x < 60), 'mostly black'],
];
app.on('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
  try {
    console.log(`${process.platform} ${process.arch}, Electron ${process.versions.electron}`);
    for (const [id, fmt, moments, ok, want] of JOBS) {
      const r = await win.webContents.executeJavaScript(`(${make})(${JSON.stringify(id)}, ${JSON.stringify(fmt)}, ${JSON.stringify(moments)})`, true);
      const [w, h] = fmt.size.split('x').map(Number), size = fs.statSync(r.path).size;
      check(r.width === w && r.height === h && Math.abs(r.duration - Math.round(fmt.dur * fmt.fps) / fmt.fps) < 0.02 && Math.abs(r.fps - fmt.fps) < 0.01, `${path.basename(r.path)}: ${r.duration.toFixed(3)} s, ${(size / 1e6).toFixed(1)} MB, made in ${r.seconds.toFixed(1)} s`);
      check(ok(r.light), `  ${want} (${r.light.join(', ')})`);
      if (process.env.KEEP) { fs.mkdirSync(process.env.KEEP, { recursive: true }); fs.copyFileSync(r.path, path.join(process.env.KEEP, `${id}.mp4`)); }
    }
    quit(failed ? 1 : 0);
  } catch (e) { console.log('FAIL', e.message); quit(1); }
}));
