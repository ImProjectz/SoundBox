/* Website demo: the real Soundbox interface, taken from the latest release on GitHub, running in
   the page with mock-api.js standing in for the desktop side. The online search is the app's own
   (src/online.js from the same release, calling the libraries straight from the browser).
   A new release updates it by itself.
   Anything goes wrong (offline, GitHub busy, a small screen): the screenshot stays.
   Testing: ?demo=local loads the interface from this checkout (serve the repo root),
   ?demo=main or ?demo=v1.2.1 loads that branch or tag. */
(function () {
  'use strict';
  const REPO = 'ImProjectz/SoundBox';
  const shot = document.getElementById('demoShot');
  if (!shot || !window.fetch || !('srcdoc' in document.createElement('iframe'))) return;
  const here = document.currentScript.src;
  const asked = new URLSearchParams(location.search).get('demo');
  const MIN_W = 700;               // narrower than this, the window would be too small to use: keep the screenshot
  const RATIO = 860 / 1440;        // the screenshot's shape, so nothing moves when the demo takes its place
  const LOGICAL_MIN = 1000;        // the window is laid out at least this wide, then scaled down to fit

  async function base() {
    if (asked === 'local') return new URL('../../', here).href;
    if (asked && /^[\w.\-]+$/.test(asked)) return `https://raw.githubusercontent.com/${REPO}/${asked}/`;
    const rel = await (window.SB_LATEST || Promise.resolve(null)).catch(() => null);
    return `https://raw.githubusercontent.com/${REPO}/${(rel && rel.tag_name) || 'main'}/`;
  }
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.text(); });
  const inline = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  const mac = /Mac/i.test(navigator.userAgent) && !/iPhone|iPad/i.test(navigator.userAgent);

  // Inside the demo window only: macOS window buttons, a context menu, and no grabbing focus from the page.
  const DEMO_CSS = `
body.os-darwin .topbar { position: relative; }
body.os-darwin:not(.fullscreen) .topbar::before { content: ''; position: absolute; left: 16px; top: 50%; width: 12px; height: 12px; margin-top: -6px; border-radius: 50%;
  background: #ff5f57; box-shadow: 20px 0 0 #febc2e, 40px 0 0 #28c840; }
.demo-menu { position: fixed; z-index: 1000; min-width: 200px; padding: 4px; background: var(--panel-2); border: 1px solid var(--line-2); border-radius: 8px;
  box-shadow: 0 10px 30px var(--shadow); font-size: 13px; animation: demo-menu-in .14s ease-out; transform-origin: top left; }
.demo-menu button { display: flex; width: 100%; text-align: left; background: none; border: 0; padding: 6px 10px 6px 26px; border-radius: 5px; color: var(--text); font: inherit; cursor: default; position: relative; }
.demo-menu button:hover { background: var(--accent); color: var(--on-accent, #fff); }
.demo-menu button:disabled { opacity: .4; }
.demo-menu button.checked::before { content: '✓'; position: absolute; left: 9px; }
.demo-menu button.sub::after { content: '›'; margin-left: auto; padding-left: 16px; }
.demo-menu hr { border: 0; border-top: 1px solid var(--line-2); margin: 4px 6px; }
@keyframes demo-menu-in { from { opacity: 0; transform: scale(.97); } }
@media (prefers-reduced-motion: reduce) { .demo-menu { animation: none; } }`;
  // Runs first in the demo window: focus stays with the page until the visitor uses the demo.
  const GUARD = `(function () {
  var focus = HTMLElement.prototype.focus, used = false;
  ['pointerdown', 'keydown'].forEach(function (t) { addEventListener(t, function () { used = true; }, true); });
  HTMLElement.prototype.focus = function () { if (used || document.hasFocus()) return focus.apply(this, arguments); };
})();`;

  let frame = null, starting = false;
  function fit() {
    if (!frame) return;
    const cw = shot.clientWidth, lw = Math.max(cw, LOGICAL_MIN);
    frame.style.width = lw + 'px';
    frame.style.height = Math.round(lw * RATIO) + 'px';
    frame.style.transform = lw === cw ? '' : `scale(${cw / lw})`;
  }

  async function start() {
    if (frame || starting || shot.clientWidth < MIN_W) return;
    starting = true;
    const b = await base();
    const maybe = (f) => get(b + f).catch(() => ''); // not in every release
    const [html, css, tile, classify, app, cats, online, visuals, visCats, emoji, overlays, visTab, mock] = await Promise.all([
      get(b + 'renderer/index.html'), get(b + 'renderer/styles.css'), get(b + 'renderer/tile-art.js'), get(b + 'renderer/classify.js'),
      get(b + 'renderer/app.js'), get(b + 'src/categories.js'),
      get(b + 'src/online.js').catch(() => ''), // the app's own online search; without it the demo makes its results up
      maybe('src/visuals.js'), maybe('src/visual-categories.js'), maybe('src/emoji-list.js'), maybe('renderer/overlays.js'), maybe('renderer/visuals.js'), // the visuals browser
      get(new URL('mock-api.js', here).href),
    ]);
    const open = html.indexOf('>', html.indexOf('<body')) + 1, close = html.indexOf('<script', open);
    if (open < 1 || close < 0) throw new Error('unexpected index.html');
    const body = html.slice(open, close);
    const style = css.replace(/url\((['"]?)fonts\//g, `url($1${b}renderer/fonts/`);
    const cfg = JSON.stringify({ platform: mac ? 'darwin' : 'linux' });
    const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Soundbox demo</title><style>${style}</style><style>${DEMO_CSS}</style></head><body>${body}
<script>${GUARD}</script>
<script>window.SB_DEMO = ${cfg}; (function () { var module = { exports: {} }, exports = module.exports;
${inline(cats)}
;window.SB_DEMO.catsModule = module.exports; window.SB_DEMO.categories = module.exports.CATEGORIES; })();</script>
${online ? `<script>(function () { var module = { exports: {} }, exports = module.exports;
  var require = function (p) { if (/categories/.test(p)) return window.SB_DEMO.catsModule; throw new Error('no ' + p + ' in the demo'); };
${inline(online)}
;window.SB_DEMO.online = module.exports; })();</script>` : ''}
${online && visuals && visCats ? `<script>(function () { var module = { exports: {} }, exports = module.exports;
${inline(visCats)}
;window.SB_DEMO.visCats = module.exports; })();</script>
${emoji ? `<script>(function () { var module = { exports: {} }, exports = module.exports;
${inline(emoji)}
;window.SB_DEMO.emoji = module.exports; })();</script>` : ''}
<script>(function () { var module = { exports: {} }, exports = module.exports;
  var require = function (p) { if (/visual-categories/.test(p)) return window.SB_DEMO.visCats; if (/emoji-list/.test(p)) return window.SB_DEMO.emoji || []; if (/online/.test(p)) return window.SB_DEMO.online; throw new Error('no ' + p + ' in the demo'); };
${inline(visuals)}
;window.SB_DEMO.visuals = module.exports; })();</script>` : ''}
<script>${inline(mock)}</script>
<script>${inline(tile)}</script>
<script>${inline(classify)}</script>
<script>${inline(app)}</script>
${overlays ? `<script>${inline(overlays)}</script>` : ''}${visTab ? `<script>${inline(visTab)}</script>` : ''}
</body></html>`;

    frame = document.createElement('iframe');
    frame.className = 'demo-frame';
    frame.title = 'Soundbox demo: the real app, with real online search';
    frame.setAttribute('allow', 'clipboard-write; autoplay');
    frame.setAttribute('tabindex', '0');
    fit();
    frame.srcdoc = doc;
    shot.appendChild(frame);
    new ResizeObserver(fit).observe(shot);

    // Show it once there's something to see (sounds, or the start page's categories); give up after 15 seconds.
    const t0 = Date.now();
    await new Promise((res, rej) => {
      (function check() {
        let d = null; try { d = frame.contentDocument; } catch (e) {}
        if (d && d.querySelector('#rows .row, #empty .tile')) return res();
        if (Date.now() - t0 > 15000) return rej(new Error('the demo did not start'));
        setTimeout(check, 120);
      })();
    });
    shot.classList.add('live');
    const note = document.getElementById('demoNote');
    if (note) note.hidden = false;
  }

  function go() {
    start().catch((e) => {
      console.warn('Soundbox demo:', e && e.message);
      failed = true; // the screenshot stays
      if (frame) { frame.remove(); frame = null; }
      shot.classList.remove('live');
    }).finally(() => { starting = false; });
  }
  const later = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
  if (document.readyState === 'complete') later(go); else addEventListener('load', () => later(go), { once: true });
  // Too small now, wider later (a window made bigger): start then.
  let failed = false;
  addEventListener('resize', () => { if (!frame && !failed && !starting && shot.clientWidth >= MIN_W) go(); });
})();
