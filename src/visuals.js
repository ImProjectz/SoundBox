// Online search for the visuals browser: overlays, effects and footage you may download and keep.
//
// Pixabay          free key (pixabay.com/api/docs). Commercial use, no credit needed.
// Internet Archive no key. Creative Commons and public-domain clips and packs; licences differ per clip.
// NASA             no key. Space, launches, Earth.
//
// GIPHY and KLIPY are left out on purpose: their terms don't let an app save files. Runs in the main
// process, and as it is in the website's demo.
const { labelFromUrl, finish, getJSON, mapLimit, parseLength, https, fetch: doFetch } = require('./online');
const { byId: CATS, guess, backgroundWords } = require('./visual-categories');

const LIBRARIES = ['pixabay', 'internetarchive', 'nasa'];
const NAMES = { pixabay: 'Pixabay', internetarchive: 'Internet Archive', nasa: 'NASA' };
const LENGTHS = { xs: [0, 10], short: [10, 30], mid: [30, 120], long: [120, Infinity] };
// Free archives hold everything; this keeps adult material out of an effects search.
const NSFW = /\b(nude|nudes|nudist|naked|topless|sex|sexy|sexual|porn|porno|erotic|erotica|xxx|nsfw|fetish|bdsm|hentai|stripper|striptease)\b/i;

const extOf = (u) => ((/\.([a-z0-9]{2,5})$/i.exec(String(u).split(/[?#]/)[0]) || [])[1] || '').toLowerCase();
const clean = (t) => String(t || '').replace(/[():"\\[\]{}^~*?!/]/g, ' ').replace(/\b(AND|OR|NOT|TO)\b/g, ' ').replace(/\s+/g, ' ').trim();
const BG_WORDS = { green: 'green screen', black: 'black background', alpha: 'alpha' };

function visual(it, q) {
  const text = `${it.title} ${(it.tags || []).join(' ')}`;
  it.id = `v:${it.source}:${it.key}`; delete it.key;
  it.kind = 'online'; it.media = 'video';
  it.cats = q.cat ? [q.cat.id, ...guess(it.title, (it.tags || []).join(' ')).filter((c) => c !== q.cat.id)] : guess(it.title, (it.tags || []).join(' '));
  it.bg = backgroundWords(text, it.ext);
  return finish(it);
}

// ---------- Pixabay ----------
// Its terms ask for answers to be kept for 24 hours: the app hands in a cache that survives restarts.
let cache = new Map();
const setCache = (c) => { cache = c; };
const DAY = 86400e3;
const TIERS = ['large', 'medium', 'small', 'tiny'];
async function pixabay(q) {
  const key = (q.keys || {}).pixabay;
  if (!key) { const e = new Error('Pixabay needs a free API key. Add it in Settings → Sources & keys.'); e.needsKey = true; throw e; }
  const f = q.filters, per = 30;
  const p = new URLSearchParams({ q: [q.query, q.cat && q.cat.pix, BG_WORDS[f.bg]].filter(Boolean).join(' ').slice(0, 100), page: String(q.page), per_page: String(per), safesearch: 'true', order: f.sort === 'newest' ? 'latest' : 'popular' });
  if (q.cat && q.cat.pixType && !q.query) p.set('video_type', q.cat.pixType);
  if (f.quality === '4k') p.set('min_width', '3840'); else if (f.quality === 'hd' && f.shape !== 'tall') p.set('min_width', '1920');
  const id = String(p), hit = cache.get(id);
  let j = hit && Date.now() - hit.at < DAY ? hit.j : null;
  if (!j) {
    try { j = await getJSON(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&${p}`); }
    catch (e) {
      if (e.status === 400 || e.status === 401 || e.status === 403) { const err = new Error('Pixabay didn\'t accept the key. Check it in Settings → Sources & keys.'); err.needsKey = true; throw err; }
      throw e;
    }
    cache.set(id, { at: Date.now(), j });
  }
  const items = (j.hits || []).map((h) => {
    const v = TIERS.map((t) => (h.videos || {})[t]).filter((x) => x && x.url && x.width);
    if (!v.length) return null;
    const best = v[0], prev = v.find((x) => x.width <= 1000 || x.height <= 540) || v[v.length - 1], tiny = v[v.length - 1];
    const tags = String(h.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
    const words = tags.slice(0, 3).join(', ');
    return visual({
      key: String(h.id), source: 'pixabay', sourceLabel: 'Pixabay',
      title: words ? words[0].toUpperCase() + words.slice(1) : `Pixabay ${h.id}`, creator: h.user || '',
      duration: +h.duration || null, width: best.width, height: best.height, size: best.size || null,
      license: 'Pixabay License', licenseUrl: 'https://pixabay.com/service/license-summary/',
      thumb: https(prev.thumbnail || tiny.thumbnail || ''), hoverUrl: https(tiny.url), previewUrl: https(prev.url), downloadUrl: https(best.url),
      pageUrl: https(h.pageURL), ext: extOf(best.url) || 'mp4', tags: tags.slice(0, 12),
      attribution: `Video by ${h.user || 'a contributor'} on Pixabay (${h.pageURL}).`,
    }, q);
  });
  const found = Math.min(j.totalHits || 0, 500); // the most the API hands out for one search
  return { items: items.filter(Boolean), hasMore: q.page * per < found, total: j.totalHits || 0 };
}

// ---------- Internet Archive ----------
const VIDEO_RX = /\.(mp4|m4v|mov|webm|mkv|avi|mpe?g|ogv|wmv|flv)$/i;
const EDITOR_RX = /\.(mp4|m4v|mov)$/i;    // what every editing program opens
const PLAYS_RX = /\.(mp4|m4v|webm)$/i;    // what this window can play
const BIG = 1.5e9;
const iaUrl = (id, name) => `https://archive.org/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;
// The clips in an item: every original video with its smaller copies and its thumbnails.
function iaClips(files) {
  const base = (n) => n.replace(/\.[^./]+$/, '');
  const originals = files.filter((f) => f.source === 'original' && VIDEO_RX.test(f.name) && !/\.ia\.mp4$/i.test(f.name));
  return originals.map((o) => {
    const copies = files.filter((f) => f.source === 'derivative' && f.original === o.name && /\.mp4$/i.test(f.name)).sort((a, b) => (+a.size || 0) - (+b.size || 0));
    const plays = copies[0] || (PLAYS_RX.test(o.name) ? o : null);
    const save = EDITOR_RX.test(o.name) && (+o.size || 0) <= BIG ? o : copies[copies.length - 1] || o;
    const thumbs = files.filter((f) => /thumbnail/i.test(f.format || '') && f.name.includes(`/${base(o.name).split('/').pop()}_`));
    return { o, plays, save, thumb: thumbs[Math.floor(thumbs.length * 0.45)] || null };
  }).filter((c) => c.plays);
}
// "(7) Smoke Atmosphere HD | Free Stock Footage | digital.meals" → "Smoke Atmosphere HD (7)". The credit
// line keeps the title as the maker wrote it.
const FREE = '(?:royalty[- ])?free(?: to use)?(?: (?:2k|4k|hd))*(?: (?:stock|animated|looping|video|motion|special))*(?: (?:footage|background|backgrounds|effect|clip|clips|video))?';
function shortTitle(t) {
  let s = String(t).replace(new RegExp(`\\s*[([]${FREE}[)\\]]`, 'gi'), '').replace(new RegExp(`\\s*[|–-]\\s*${FREE}\\s*(?=$|[|–-])`, 'gi'), '')
    .replace(/\s*\|\s*[\w-]+(?:\.[a-z]{2,})\s*$/i, '').replace(/^stock footage\s*[-:|]\s*/i, '').replace(/\s*-\s*(?:2k and )?[24]k(?: res(?:olution)?)?\s*$/i, '');
  s = s.replace(/^\((\d+)\)\s*(.+)$/, '$2 ($1)').replace(/\s{2,}/g, ' ').replace(/^[\s|–-]+|[\s|–-]+$/g, '');
  return s.length > 2 ? s : String(t);
}
function iaItem(d, c, n, q, single) {
  const one = (v) => (Array.isArray(v) ? v[0] : v) || '';
  const dim = c.save.width ? c.save : c.o;
  const fileTitle = c.o.name.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const it = visual({
    key: single ? `${d.identifier}/${c.o.name}` : d.identifier, source: 'internetarchive', sourceLabel: 'Internet Archive',
    title: (single && fileTitle) || one(d.title) || d.identifier, creator: one(d.creator),
    duration: parseLength(c.o.length || c.plays.length), width: +dim.width || null, height: +dim.height || null, size: +c.save.size || null,
    license: labelFromUrl(one(d.licenseurl)), licenseUrl: one(d.licenseurl),
    thumb: c.thumb ? iaUrl(d.identifier, c.thumb.name) : `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    thumbAlt: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    hoverUrl: iaUrl(d.identifier, c.plays.name), previewUrl: iaUrl(d.identifier, c.plays.name), downloadUrl: iaUrl(d.identifier, c.save.name),
    pageUrl: `https://archive.org/details/${d.identifier}`, ext: extOf(c.save.name) || 'mp4',
    tags: [].concat(d.subject || []).flatMap((s) => String(s).split(';')).map((s) => s.trim()).filter(Boolean).slice(0, 10),
    ...(n > 1 && !single ? { pack: { id: d.identifier, count: n } } : {}),
  }, q);
  it.title = shortTitle(it.title);
  return it;
}
const IA_NOT = '-collection:(tvnews OR tvarchive OR television_inbox OR podcasts OR gamevideos OR computerchronicles) -title:(nude OR nudist OR naked OR sex OR porn OR erotic)';
// How-to videos about an effect mention it as often as the effect itself: not wanted while browsing effects.
const IA_NOT_ABOUT = '-title:(tutorial OR podcast OR episode OR trailer OR review OR interview OR macmost OR tekzilla OR iMovie OR "how to" OR "final cut" OR capcut)';
async function internetarchive(q) {
  const f = q.filters, t = clean(q.query), rows = 24;
  const parts = [];
  if (q.cat) parts.push(`title:(${q.cat.ia.map((x) => `(${x})`).join(' OR ')})`);
  if (t) parts.push(`(title:(${t}) OR subject:(${t}))`);
  if (f.bg === 'green') parts.push('(title:("green screen" OR greenscreen OR "chroma key") OR subject:("green screen" OR greenscreen OR "chroma key"))');
  parts.push('mediatype:(movies)', 'licenseurl:(*creativecommons.org* OR *publicdomain*)');
  if (q.commercial) parts.push('-licenseurl:(*-nc*)');
  const p = new URLSearchParams({ q: `${parts.join(' AND ')} ${IA_NOT}${q.cat ? ` ${IA_NOT_ABOUT}` : ''}`, rows: String(rows), page: String(q.page), output: 'json' });
  for (const k of ['identifier', 'title', 'creator', 'licenseurl', 'subject']) p.append('fl[]', k);
  if (f.sort === 'newest') p.append('sort[]', 'addeddate desc'); else if (f.sort === 'popular' || (q.cat && !t)) p.append('sort[]', 'downloads desc');
  const j = await getJSON(`https://archive.org/advancedsearch.php?${p}`);
  const docs = ((j.response && j.response.docs) || []).filter((d) => !NSFW.test(`${d.title} ${[].concat(d.subject || []).join(' ')}`));
  const items = await mapLimit(docs, 8, async (d) => {
    const fj = await getJSON(`https://archive.org/metadata/${encodeURIComponent(d.identifier)}/files`);
    const clips = iaClips(fj.result || []);
    return clips.length ? iaItem(d, clips[0], clips.length, q) : null;
  });
  const found = (j.response && j.response.numFound) || 0;
  return { items: items.filter(Boolean), hasMore: q.page * rows < found, total: found };
}
// Every clip of an Internet Archive pack.
async function pack(id) {
  if (!/^[\w.-]+$/.test(String(id))) throw new Error('Unknown pack.');
  const j = await getJSON(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const m = j.metadata || {}, d = { identifier: id, title: m.title, creator: m.creator, licenseurl: m.licenseurl, subject: m.subject };
  const clips = iaClips(j.files || []);
  const q = { cat: CATS[guess(m.title, [].concat(m.subject || []).join(' '))[0]] || null };
  return { title: d.title || id, items: clips.slice(0, 300).map((c) => iaItem(d, c, clips.length, q, true)) };
}

// ---------- NASA ----------
async function nasa(q) {
  const phrase = [q.query, q.cat && q.cat.nasa].filter(Boolean).join(' ');
  const per = 16;
  const j = await getJSON(`https://images-api.nasa.gov/search?${new URLSearchParams({ q: phrase, media_type: 'video', page: String(q.page), page_size: String(per) })}`);
  const col = j.collection || {}, found = (col.metadata && col.metadata.total_hits) || 0;
  const url = (h) => https(h).replace(/ /g, '%20');
  const items = await mapLimit(col.items || [], 6, async (it) => {
    const d = (it.data || [])[0]; if (!d) return null;
    const id = d.nasa_id;
    const [assets, meta] = await Promise.all([
      getJSON(`https://images-api.nasa.gov/asset/${encodeURIComponent(id)}`),
      getJSON(`https://images-assets.nasa.gov/video/${encodeURIComponent(id)}/metadata.json`).catch(() => ({})),
    ]);
    const hrefs = ((assets.collection && assets.collection.items) || []).map((x) => url(x.href));
    const tier = (n) => hrefs.find((h) => new RegExp(`~${n}\\.mp4$`, 'i').test(h));
    const prev = tier('small') || tier('medium') || tier('mobile') || tier('preview') || tier('orig');
    const orig = hrefs.find((h) => /~orig\.(mp4|mov|m4v)$/i.test(h));
    if (!prev) return null;
    const sz = String(meta['File:FileSize'] || ''), bytes = parseFloat(sz) * (/G/i.test(sz) ? 1.07e9 : /M/i.test(sz) ? 1.05e6 : 1024) || null;
    const useOrig = orig && !(bytes > BIG);
    const dl = useOrig ? orig : tier('large') || tier('medium') || prev;
    const thumb = (it.links || []).find((l) => l.rel === 'preview' || /~(medium|thumb)\.jpg$/i.test(l.href || ''));
    const pageUrl = `https://images.nasa.gov/details/${encodeURIComponent(id)}`;
    return visual({
      key: id, source: 'nasa', sourceLabel: 'NASA', title: d.title || id, creator: `NASA${d.center ? ' ' + d.center : ''}`,
      duration: parseLength(String(meta['QuickTime:Duration'] || meta['Composite:Duration'] || '').replace(/ s$/, '')),
      width: useOrig ? meta['QuickTime:ImageWidth'] || null : null, height: useOrig ? meta['QuickTime:ImageHeight'] || null : null, size: useOrig ? bytes : null,
      license: 'Public Domain', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
      thumb: thumb ? url(thumb.href) : '', hoverUrl: prev, previewUrl: prev, downloadUrl: dl, pageUrl, ext: extOf(dl) || 'mp4', tags: (d.keywords || []).slice(0, 10),
      attribution: `"${d.title || id}" courtesy of NASA (${pageUrl}). NASA media is generally not subject to copyright; check the item page for third-party material.`,
    }, q);
  });
  return { items: items.filter(Boolean), hasMore: q.page * per < found, total: found };
}

// ---------- all together ----------
const SOURCES = { pixabay, internetarchive, nasa };
// Which libraries a search uses, so the window can ask them one by one and show results as they come.
function plan(q) {
  const cat = q.cat ? CATS[q.cat] : null, keys = q.keys || {};
  const picked = q.source && q.source !== 'all' ? [q.source] : LIBRARIES;
  return LIBRARIES.filter((s) => picked.includes(s))
    .filter((s) => s !== 'pixabay' || keys.pixabay || picked.length === 1)      // without a key: only when it's asked for by name (then it says so)
    .filter((s) => s !== 'nasa' || (picked.length === 1 ? true : cat ? !!cat.nasa : true))
    .filter((s) => !(s === 'nasa' && q.filters && (q.filters.bg === 'green' || q.filters.bg === 'alpha')));
}
function keep(items, q) {
  const f = q.filters, short = (i) => Math.min(i.width || 0, i.height || 0);
  const max = q.cat ? q.cat.maxDur || 300 : 1800;
  return items.filter((i) => {
    if (NSFW.test(i.title)) return false;
    if (q.commercial && !i.flags.commercial) return false;
    if (i.duration != null && !i.pack && i.duration > max) return false;
    if (f.length) { const [lo, hi] = LENGTHS[f.length]; if (i.duration == null || i.duration < lo || i.duration >= hi) return false; }
    if (f.quality === 'hd' && short(i) < 1080) return false;
    if (f.quality === '4k' && short(i) < 2160 && (i.width || 0) < 3840) return false;
    if (f.shape === 'tall' && !(i.height > i.width)) return false;
    if (f.shape === 'wide' && i.height > i.width) return false;
    return true;
  });
}
const FILTERS = { bg: ['green', 'black', 'alpha'], length: Object.keys(LENGTHS), quality: ['hd', '4k'], shape: ['wide', 'tall'], sort: ['popular', 'newest'] };
function args(q) {
  const filters = {};
  for (const [k, ok] of Object.entries(FILTERS)) if (ok.includes((q.filters || {})[k])) filters[k] = q.filters[k];
  return { ...q, query: String(q.query || '').trim(), cat: q.cat ? CATS[q.cat] || null : null, page: Math.max(1, q.page | 0), filters, keys: q.keys || {} };
}
async function search(input) {
  const q = args(input);
  if (!SOURCES[q.source] || (!q.query && !q.cat)) return { items: [], hasMore: false, total: 0 };
  const res = await SOURCES[q.source](q);
  const tiny = (i) => (i.height && Math.min(i.width, i.height) < 480 ? 1 : 0);
  res.items = keep(res.items, q).sort((a, b) => tiny(a) - tiny(b)); // postage-stamp clips after the rest
  return res;
}

async function checkPixabay(key) {
  const k = String(key || '').trim();
  if (!k) return { state: 'none', message: 'Not set' };
  try {
    const r = await doFetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(k)}&q=rain&per_page=3`, {});
    if (r.ok) return { state: 'ok', message: 'Connected' };
    if (r.status === 429) return { state: 'warn', message: 'Key works, but busy right now (rate limit)' };
    if (r.status === 400 || r.status === 401 || r.status === 403) return { state: 'error', message: 'Key not accepted. Copy it from pixabay.com/api/docs while you\'re logged in.' };
    return { state: 'error', message: `Pixabay answered HTTP ${r.status}` };
  } catch { return { state: 'error', message: 'Can’t reach it. Check your internet connection.' }; }
}

module.exports = { search, plan, pack, checkPixabay, setCache, LIBRARIES, NAMES, iaClips, shortTitle };
