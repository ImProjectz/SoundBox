// Free / open-licensed online audio sources, normalized to one result shape.
//
// Openverse  — no key needed. Aggregates Freesound, Jamendo, ccMixter, Wikimedia Commons…
// Freesound  — free API key: https://freesound.org/apiv2/apply
// Jamendo    — free client id: https://devportal.jamendo.com  (royalty-free CC music)

const { byId: CAT_LIST } = require('./categories');
// "All sound effects" / "All music" without a search: a broad browse of each kind, shaped like a category.
const BROWSE = {
  'all-sfx': { id: 'all-sfx', kind: 'sfx', ovq: 'sound effect', tags: ['sound-effect', 'sfx', 'foley', 'soundeffect', 'fx'], maxDur: 60, jamendo: [] },
  'all-music': { id: 'all-music', kind: 'music', ovq: 'music', tags: ['music', 'loop', 'song'], jamendo: [] },
};
const CATS = { ...CAT_LIST, ...BROWSE };

// ---------- filters (the row above the results) ----------
// Mood and genre become search words (and Jamendo tags); vocals and tempo are exact on Jamendo;
// length and sort are exact where a library supports them, and checked on the results everywhere.
const MOODS = { dark: 'dark', emotional: 'emotional', happy: 'happy', upbeat: 'upbeat', calm: 'calm', epic: 'epic', romantic: 'romantic', tense: 'suspense' };
const GENRES = { electronic: ['electronic', 'electronic'], acoustic: ['acoustic', 'acoustic'], rock: ['rock', 'rock'], pop: ['pop', 'pop'], hiphop: ['hip hop', 'hiphop'], orchestral: ['orchestral', 'orchestral'], jazz: ['jazz', 'jazz'], lofi: ['lofi', 'lofi'], ambient: ['ambient', 'ambient'], classical: ['classical', 'classical'], folk: ['folk', 'folk'] };
const LENGTHS = { short: [0, 30], mid: [30, 120], long: [120, 300], xl: [300, Infinity] };
const OV_LENGTH = { short: 'shortest', mid: 'short', long: 'medium', xl: 'medium,long' };
const VOCAL_RX = /\b(vocals?|singing|singer|sung|lyrics?|rap|rapping|choir|acapella|a cappella)\b/i;
function cleanFilters(f = {}) {
  const out = {};
  if (MOODS[f.mood]) out.mood = f.mood;
  if (GENRES[f.genre]) out.genre = f.genre;
  if (f.vocals === 'instrumental' || f.vocals === 'vocal') out.vocals = f.vocals;
  if (['slow', 'medium', 'fast'].includes(f.tempo)) out.tempo = f.tempo;
  if (LENGTHS[f.length]) out.length = f.length;
  if (['popular', 'newest', 'shortest', 'longest'].includes(f.sort)) out.sort = f.sort;
  return out;
}
// Words added to the search for libraries without tags for these (not Jamendo: it gets tags).
const filterWords = (f) => [f.mood && MOODS[f.mood], f.genre && GENRES[f.genre][0], f.vocals === 'vocal' && 'vocals'].filter(Boolean);
// Checked on the results of every library: length (unknown lengths stay), instrumental (by title and tags).
function keepByFilters(items, f) {
  let out = items;
  if (f.length) { const [lo, hi] = LENGTHS[f.length]; out = out.filter((i) => i.duration == null || (i.duration >= lo && i.duration < hi)); }
  if (f.vocals === 'instrumental') out = out.filter((i) => i.source === 'jamendo' || !VOCAL_RX.test(`${i.title} ${(i.tags || []).join(' ')}`));
  if (f.sort === 'shortest' || f.sort === 'longest') {
    const d = (i) => (i.duration == null ? (f.sort === 'shortest' ? Infinity : -1) : i.duration);
    out = [...out].sort((a, b) => (f.sort === 'shortest' ? d(a) - d(b) : d(b) - d(a)));
  }
  return out;
}

let doFetch = (...a) => fetch(...a);
const UA = 'SoundBrowserForResolve/1.0';

function setFetch(fn) { doFetch = fn; }

async function getJSON(url) {
  const r = await doFetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    let detail = '';
    try { const j = await r.json(); detail = (j.detail || j.error || j.message || JSON.stringify(j)).toString().slice(0, 200); msg += ': ' + detail; } catch {}
    if (r.status === 429) {
      const secs = (detail.match(/(\d+)\s*second/) || [])[1];
      msg = `${new URL(url).hostname.replace(/^api\./, '')} is limiting how fast you can search${secs ? ` — try again in ${secs} s` : ' — try again in a minute'}.`;
    }
    const err = new Error(msg); err.status = r.status; throw err;
  }
  return r.json();
}

// ---------- licenses ----------
function labelFromCode(code, version) {
  const c = String(code || '').toLowerCase();
  if (!c) return 'Unknown';
  if (c === 'cc0' || c.includes('zero')) return 'CC0';
  if (c === 'pdm' || c.includes('mark')) return 'Public Domain';
  if (c.includes('sampling')) return 'Sampling+';
  return `CC ${c.toUpperCase()}${version ? ' ' + version : ''}`;
}

function labelFromUrl(url) {
  const u = String(url || '').toLowerCase();
  if (!u) return 'Unknown';
  if (u.includes('publicdomain/zero')) return 'CC0';
  if (u.includes('publicdomain/mark') || u.includes('licenses/publicdomain')) return 'Public Domain';
  const m = u.match(/licenses\/([a-z-]+)\/?([\d.]+)?/);
  if (m) return labelFromCode(m[1], m[2]);
  if (u === 'attribution') return 'CC BY';
  if (u.includes('noncommercial')) return 'CC BY-NC';
  if (u.includes('creative commons 0')) return 'CC0';
  return url;
}

function licenseFlags(label) {
  const l = label.toUpperCase();
  return {
    commercial: !l.includes('NC') && l !== 'UNKNOWN' && !l.includes('SAMPLING'),
    attribution: l.includes('BY'),
    noDerivs: l.includes('ND'),
  };
}

function attributionText(it) {
  const by = it.creator ? ` by ${it.creator}` : '';
  const lic = it.license === 'CC0' || it.license === 'Public Domain' ? `is ${it.license === 'CC0' ? 'dedicated to the public domain (CC0)' : 'in the public domain'}` : `is licensed under ${it.license}${it.licenseUrl ? ' (' + it.licenseUrl + ')' : ''}`;
  return `"${it.title}"${by}${it.pageUrl ? ' (' + it.pageUrl + ')' : ''} ${lic}.`;
}

function extFromUrl(u) {
  try { const m = new URL(u).pathname.match(/\.([a-z0-9]{2,4})$/i); return m ? m[1].toLowerCase() : ''; } catch { return ''; }
}

// Some sources send titles HTML-encoded, sometimes twice ("Wine &amp;amp; Chill").
function decodeHtml(t) {
  let s = String(t || '');
  for (let i = 0; i < 3 && /&(amp|quot|#39|#039|apos|lt|gt);/.test(s); i++) {
    s = s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }
  return s;
}

function finish(it) {
  it.title = decodeHtml(it.title);
  it.creator = decodeHtml(it.creator);
  it.flags = licenseFlags(it.license);
  it.attribution = it.attribution || attributionText(it);
  return it;
}

// ---------- Openverse ----------
const OV_SOURCES = { freesound: 'Freesound', jamendo: 'Jamendo', wikimedia_audio: 'Wikimedia', ccmixter: 'ccMixter' };
const OV_ID = { freesound: 'freesound', jamendo: 'jamendo', wikimedia: 'wikimedia_audio' };

async function openverse(args) {
  const { query, page = 1, category, commercial, cat } = args;
  // Openverse is how Soundbox reaches Wikimedia Commons, and Freesound / Jamendo when you have no key
  // for them; it only searches the collections it stands in for here, so nothing comes back twice.
  let via = routes(args).viaOpenverse;
  if (!via.length) via = routes({ ...args, category: 'all', cat: null }).viaOpenverse; // only an unsuited library was picked: search it anyway
  if (!via.length) return { items: [], hasMore: false, total: 0 };
  let q = query;
  // One strong phrase per category: Openverse's "a | b" operator proved unreliable in live tests.
  if (cat) q = query ? `${cat.ovq} ${query}` : cat.ovq;
  const p = new URLSearchParams({ q, page: String(page), page_size: '20' });
  const kind = cat ? cat.kind : category === 'music' ? 'music' : category === 'sound_effect' ? 'sfx' : null;
  p.set('source', via.map((s) => OV_ID[s]).join(','));
  // Its music category works (tested against the live API); Freesound sounds have no category, so
  // sound effects are told apart by collection instead (see routes()).
  if (kind === 'music') p.set('category', 'music');
  if (commercial) p.set('license_type', 'commercial');
  if (args.filters && OV_LENGTH[args.filters.length]) p.set('length', OV_LENGTH[args.filters.length]);
  let j = await getJSON(`https://api.openverse.org/v1/audio/?${p}`);
  // Openverse's category/length filters are patchy: if they wipe out everything, ask again without
  // them (but still only in the chosen collections).
  if (!j.result_count && (p.has('length') || p.has('category'))) {
    p.delete('length'); p.delete('category');
    j = await getJSON(`https://api.openverse.org/v1/audio/?${p}`);
  }
  const items = (j.results || []).map((r) => {
    const license = labelFromCode(r.license, r.license_version);
    return finish({
      id: `openverse:${r.id}`,
      source: 'openverse',
      sourceLabel: OV_SOURCES[r.source] || r.source || 'Openverse',
      title: r.title || 'Untitled',
      creator: r.creator || '',
      duration: r.duration ? r.duration / 1000 : null,
      license,
      licenseUrl: r.license_url || '',
      previewUrl: r.url,
      downloadUrl: r.url,
      pageUrl: r.foreign_landing_url || '',
      ext: (r.filetype || extFromUrl(r.url) || '').toLowerCase(),
      tags: (r.tags || []).map((t) => t.name).filter(Boolean).slice(0, 12),
      category: r.category || '',
      attribution: r.attribution || '',
    });
  });
  return { items, hasMore: page < (j.page_count || 0), total: j.result_count || items.length };
}

// ---------- Freesound ----------
async function freesound({ query, page = 1, category, commercial, keys, cat, filters: filters_ = {} }) {
  if (!keys.freesound) {
    const e = new Error('Freesound needs a free API key. Add it in Settings (get one at freesound.org/apiv2/apply).');
    e.needsKey = true; throw e;
  }
  const filters = [];
  if (commercial) filters.push('license:("Creative Commons 0" OR "Attribution")');
  if (cat) {
    filters.push(`tag:(${cat.tags.map((t) => `"${t}"`).join(' OR ')})`);
    if (cat.kind === 'music') filters.push('tag:(music OR loop OR song)');
  } else if (category === 'music') filters.push('tag:music');
  { // length: the filter row's choice, within the category's own limit
    const [lo, hi] = LENGTHS[filters_.length] || [0, Infinity];
    const top = Math.min(hi, cat && cat.maxDur ? cat.maxDur : Infinity);
    if (lo > 0 || top < Infinity) filters.push(`duration:[${lo} TO ${top === Infinity ? '*' : top}]`);
  }
  const p = new URLSearchParams({
    query,
    sort: { popular: 'downloads_desc', newest: 'created_desc', shortest: 'duration_asc', longest: 'duration_desc' }[filters_.sort] || (cat && !query ? 'downloads_desc' : 'score'), // browsing a category: most-used first
    page: String(page),
    page_size: '30',
    fields: 'id,name,username,duration,license,previews,images,tags,url,type,samplerate,channels',
    token: keys.freesound,
  });
  if (filters.length) p.set('filter', filters.join(' '));
  let j;
  try {
    j = await getJSON(`https://freesound.org/apiv2/search/text/?${p}`);
  } catch (e) {
    if (e.status !== 404) throw e;
    j = await getJSON(`https://freesound.org/apiv2/search/?${p}`); // newer unified endpoint
  }
  const items = (j.results || []).map((r) => {
    const license = labelFromUrl(r.license);
    const prev = r.previews || {};
    const hq = prev['preview-hq-mp3'] || prev['preview_hq_mp3'] || prev['preview-lq-mp3'] || prev['preview_lq_mp3'];
    return finish({
      id: `freesound:${r.id}`,
      source: 'freesound',
      sourceLabel: 'Freesound',
      title: r.name || 'Untitled',
      creator: r.username || '',
      duration: r.duration ?? null,
      license,
      licenseUrl: r.license || '',
      previewUrl: hq,
      downloadUrl: hq, // originals require OAuth login; HQ preview (128k+ mp3) is available with an API key
      pageUrl: r.url || `https://freesound.org/s/${r.id}/`,
      ext: 'mp3',
      originalType: r.type || '',
      waveformImage: (r.images && (r.images.waveform_bw_l || r.images.waveform_l || r.images.waveform_bw_m || r.images.waveform_m)) || '',
      tags: (r.tags || []).slice(0, 12),
      category: 'sound_effect',
    });
  });
  return { items, hasMore: !!j.next, total: j.count || items.length };
}

// ---------- Jamendo ----------
// Jamendo tracks may carry a precomputed waveform ({"peaks":[...]}, sometimes as a string).
function jamendoPeaks(w) {
  try {
    const o = typeof w === 'string' ? JSON.parse(w) : w;
    const p = o && Array.isArray(o.peaks) ? o.peaks : Array.isArray(o) ? o : null;
    if (!p || p.length < 8) return null;
    const max = Math.max(...p.map((v) => Math.abs(+v) || 0)) || 1;
    return p.map((v) => Math.min(1, Math.abs(+v || 0) / max));
  } catch { return null; }
}
async function jamendo({ query, page = 1, commercial, keys, cat, filters = {} }) {
  if (!keys.jamendo) {
    const e = new Error('Jamendo needs a free client ID. Add it in Settings (get one at devportal.jamendo.com).');
    e.needsKey = true; throw e;
  }
  const limit = 30;
  const p = new URLSearchParams({
    client_id: keys.jamendo,
    format: 'json',
    limit: String(limit),
    offset: String((page - 1) * limit),
    include: 'musicinfo licenses',
    audioformat: 'mp32',
    fullcount: 'true',
  });
  if (query) p.set('search', query);
  if (cat && cat.kind !== 'music') throw new Error('Jamendo only has music. Pick Openverse or Freesound for sound effects.');
  const tags = [...(cat ? cat.jamendo : []), filters.mood && MOODS[filters.mood], filters.genre && GENRES[filters.genre][1]].filter(Boolean);
  if (tags.length) p.set('fuzzytags', tags.join(' '));
  if (filters.vocals) p.set('vocalinstrumental', filters.vocals);
  if (filters.tempo) p.set('speed', { slow: 'low', medium: 'medium', fast: 'high' }[filters.tempo]);
  if (filters.sort === 'popular' || (cat && !query && !filters.sort)) p.set('order', 'popularity_month');
  else if (filters.sort === 'newest') p.set('order', 'releasedate_desc');
  const j = await getJSON(`https://api.jamendo.com/v3.0/tracks/?${p}`);
  if (j.headers && j.headers.status === 'failed') throw new Error(j.headers.error_message || 'Jamendo error');
  let items = (j.results || []).map((r) => {
    const license = labelFromUrl(r.license_ccurl);
    const tags = [
      ...((r.musicinfo && r.musicinfo.tags && r.musicinfo.tags.genres) || []),
      ...((r.musicinfo && r.musicinfo.tags && r.musicinfo.tags.vartags) || []),
    ].slice(0, 12);
    return finish({
      id: `jamendo:${r.id}`,
      source: 'jamendo',
      sourceLabel: 'Jamendo',
      title: r.name || 'Untitled',
      creator: r.artist_name || '',
      duration: r.duration ?? null,
      license,
      licenseUrl: r.license_ccurl || '',
      previewUrl: r.audio,
      downloadUrl: r.audiodownload_allowed !== false && r.audiodownload ? r.audiodownload : r.audio,
      pageUrl: r.shareurl || '',
      ext: 'mp3',
      tags,
      category: 'music',
      image: r.image || '',
      waveformPeaks: jamendoPeaks(r.waveform),
    });
  });
  const total = (j.headers && j.headers.results_fullcount) || items.length;
  return { items, hasMore: page * limit < total, total };
}

// ---------- helpers for the sources below ----------
const https = (u) => (u ? String(u).replace(/^\/\//, 'https://').replace(/^http:\/\//, 'https://') : '');
function parseLength(v) { // "4.15", "2:03", "0:14:44" → seconds
  if (v == null || v === '') return null;
  const s = String(v);
  if (!s.includes(':')) { const n = parseFloat(s); return isFinite(n) ? n : null; }
  return s.split(':').reduce((acc, x) => acc * 60 + (parseFloat(x) || 0), 0);
}
// Run fn over items, a few at a time.
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch { out[k] = null; } }
  }));
  return out;
}
const kindOf = (q) => (q.cat ? q.cat.kind : q.category === 'music' ? 'music' : q.category === 'sound_effect' ? 'sfx' : 'all');
const queryFor = (q, query) => (q.cat ? (query ? `${q.cat.ovq} ${query}` : q.cat.ovq) : query);

// ---------- Internet Archive (no key) ----------
// Search finds items; each item's file list gives the playable file and its length.
const AUDIO_RX = /\.(mp3|ogg|oga|wav|flac|aiff?|m4a)$/i;
async function internetarchive(q) {
  const { query, page = 1, commercial, cat } = q, kind = kindOf(q);
  // Match titles and subject tags only (descriptions pull in podcasts that mention every word),
  // and leave out spoken-word collections.
  const t = queryFor(q, query).replace(/[():"\\]/g, ' ').trim();
  const parts = [`(title:(${t}) OR subject:(${t}))`, 'mediatype:(audio)', 'licenseurl:(*creativecommons.org* OR *publicdomain*)',
    '-collection:(podcasts OR oldtimeradio OR radioprograms OR audio_podcast OR librivoxaudio)'];
  if (commercial) parts.push('-licenseurl:(*-nc*)');
  if (kind === 'sfx') {
    parts.push('-identifier:(jamendo-*)'); // Jamendo music mirrors
    // Archive.org is mostly music: for sound effects, only items labelled as such.
    parts.push('(subject:("sound effect" OR "sound effects" OR sfx OR foley OR "field recording" OR ambience) OR title:("sound effect" OR "sound effects" OR sfx))');
  }
  const p = new URLSearchParams({ q: parts.join(' AND '), rows: '20', page: String(page), output: 'json' });
  for (const f of ['identifier', 'title', 'creator', 'licenseurl', 'subject']) p.append('fl[]', f);
  if (cat && !query) p.append('sort[]', 'downloads desc');
  const j = await getJSON(`https://archive.org/advancedsearch.php?${p}`);
  const docs = (j.response && j.response.docs) || [];
  const items = await mapLimit(docs, 10, async (d) => {
    const fj = await getJSON(`https://archive.org/metadata/${encodeURIComponent(d.identifier)}/files`);
    const files = (fj.result || []).filter((f) => AUDIO_RX.test(f.name));
    if (!files.length) return null;
    const mp3 = files.find((f) => /mp3/i.test(f.format || '') && f.source === 'derivative') || files.find((f) => /\.mp3$/i.test(f.name)) || files[0];
    const orig = files.find((f) => f.source === 'original' && f.name.split('.')[0] === mp3.name.split('.')[0]) || mp3;
    const dl = (+orig.size || 0) <= 80e6 ? orig : mp3;
    const url = (f) => `https://archive.org/download/${encodeURIComponent(d.identifier)}/${f.name.split('/').map(encodeURIComponent).join('/')}`;
    const creator = Array.isArray(d.creator) ? d.creator[0] : d.creator;
    const nAudio = new Set(files.map((f) => f.name.replace(/\.[^.]+$/, ''))).size;
    return finish({
      id: `internetarchive:${d.identifier}`,
      source: 'internetarchive', sourceLabel: 'Internet Archive',
      title: Array.isArray(d.title) ? d.title[0] : d.title || d.identifier,
      creator: creator || '',
      duration: parseLength(mp3.length),
      license: labelFromUrl(d.licenseurl), licenseUrl: d.licenseurl || '',
      previewUrl: url(mp3), downloadUrl: url(dl),
      pageUrl: `https://archive.org/details/${d.identifier}`,
      ext: (dl.name.match(/\.([a-z0-9]+)$/i) || [, 'mp3'])[1].toLowerCase(),
      tags: [...(nAudio > 1 ? [`${nAudio} files in this item`] : []), ...[].concat(d.subject || []).slice(0, 6)],
      category: kind === 'music' ? 'music' : 'sound_effect',
    });
  });
  const found = (j.response && j.response.numFound) || 0;
  return { items: items.filter(Boolean), hasMore: page * 20 < found, total: found };
}

// ---------- NASA Image and Video Library (no key) ----------
// Public-domain mission audio. Each result's asset list gives a 128 kbps MP3 preview and the original.
async function nasa(q) {
  const { query, page = 1 } = q;
  const p = new URLSearchParams({ q: queryFor(q, query), media_type: 'audio', page: String(page), page_size: '20' });
  const j = await getJSON(`https://images-api.nasa.gov/search?${p}`);
  const col = j.collection || {}, found = (col.metadata && col.metadata.total_hits) || 0;
  const items = await mapLimit(col.items || [], 6, async (it) => {
    const d = (it.data || [])[0]; if (!d) return null;
    const id = d.nasa_id, base = `https://images-assets.nasa.gov/audio/${encodeURIComponent(id)}/`;
    const [assets, meta] = await Promise.all([
      getJSON(`https://images-api.nasa.gov/asset/${encodeURIComponent(id)}`),
      getJSON(`${base}metadata.json`).catch(() => ({})),
    ]);
    const hrefs = ((assets.collection && assets.collection.items) || []).map((x) => https(x.href));
    const prev = hrefs.find((h) => /~128k\.mp3$/i.test(h)) || hrefs.find((h) => /\.mp3$/i.test(h));
    const orig = hrefs.find((h) => /~orig\.(wav|mp3|aiff?|flac|m4a)$/i.test(h));
    if (!prev && !orig) return null;
    const mib = parseFloat(String(meta['File:FileSize'] || '').replace(/[^\d.]/g, '')) * (/GiB/i.test(meta['File:FileSize'] || '') ? 1024 : 1);
    const dl = orig && (!mib || mib <= 100) ? orig : prev || orig;   // huge originals: give the MP3
    const pageUrl = `https://images.nasa.gov/details/${encodeURIComponent(id)}`;
    const item = {
      id: `nasa:${id}`, source: 'nasa', sourceLabel: 'NASA',
      title: d.title || id, creator: `NASA${d.center ? ' ' + d.center : ''}`,
      duration: parseLength(meta['Composite:Duration']),
      license: 'Public Domain', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
      previewUrl: prev || orig, downloadUrl: dl, pageUrl,
      ext: (dl.match(/\.([a-z0-9]+)$/i) || [, 'mp3'])[1].toLowerCase(),
      tags: (d.keywords || []).slice(0, 8), category: 'sound_effect',
    };
    item.attribution = `"${item.title}" courtesy of NASA (${pageUrl}). NASA media is generally not subject to copyright; check the item page for third-party material.`;
    return finish(item);
  });
  return { items: items.filter(Boolean), hasMore: page * 20 < found, total: found };
}

// ---------- Europeana (free key) ----------
// Cultural-heritage sound archives; reusability=open keeps only licences that allow reuse incl. commercial.
async function europeana(q) {
  const { query, page = 1, keys } = q;
  if (!keys.europeana) { const e = new Error('Europeana needs a free API key. Add it in Settings (get one at pro.europeana.eu/page/get-api).'); e.needsKey = true; throw e; }
  const rows = 20;
  const p = new URLSearchParams({ wskey: keys.europeana, query: queryFor(q, query), qf: 'TYPE:SOUND', reusability: 'open', media: 'true', rows: String(rows), start: String((page - 1) * rows + 1), profile: 'rich' });
  const j = await getJSON(`https://api.europeana.eu/record/v2/search.json?${p}`);
  if (j.success === false) throw new Error(j.error || 'Europeana error');
  const items = (j.items || []).map((r) => {
    const media = https((r.edmIsShownBy || [])[0]);
    if (!media) return null;
    const lic = (r.rights || [])[0] || '';
    return finish({
      id: `europeana:${r.id}`, source: 'europeana', sourceLabel: 'Europeana',
      title: (r.title || [])[0] || 'Untitled',
      creator: (r.dcCreator || [])[0] || (r.dataProvider || [])[0] || '',
      duration: null,
      license: labelFromUrl(lic), licenseUrl: lic,
      previewUrl: media, downloadUrl: media,
      pageUrl: String(r.guid || '').split('?')[0],
      ext: (media.match(/\.([a-z0-9]{2,4})$/i) || [, ''])[1].toLowerCase(),
      tags: [...new Set([...(r.edmConceptLabel || []).map((c) => c.def).filter(Boolean)])].slice(0, 6),
      category: kindOf(q) === 'music' ? 'music' : 'sound_effect',
    });
  });
  const found = j.totalResults || 0;
  return { items: items.filter(Boolean), hasMore: page * rows < found, total: found };
}

// ---------- xeno-canto (free key, API v3) ----------
// Wildlife recordings. Licences are mostly non-commercial (CC BY-NC-SA).
async function xenocanto(q) {
  const { query, page = 1, keys } = q;
  if (!keys.xenocanto) { const e = new Error('xeno-canto needs a free API key. Add it in Settings (log in at xeno-canto.org, then Account).'); e.needsKey = true; throw e; }
  // v3 only takes tagged searches: match the English name, or browse top-quality recordings.
  const term = query ? `en:"${query.replace(/"/g, '')}"` : 'q:A';
  const p = new URLSearchParams({ query: term, key: keys.xenocanto, page: String(page), per_page: '50' });
  const j = await getJSON(`https://xeno-canto.org/api/3/recordings?${p}`);
  if (j.error) throw new Error(j.message || j.error);
  const items = (j.recordings || []).map((r) => {
    const lic = https(r.lic);
    const osci = r.osci && (r.osci.large || r.osci.med || r.osci.small);
    return finish({
      id: `xenocanto:${r.id}`, source: 'xenocanto', sourceLabel: 'xeno-canto',
      title: `${r.en || 'Unknown'}${r.gen ? ` (${r.gen} ${r.sp || ''})`.replace(/ \)$/, ')') : ''}`,
      creator: r.rec || '',
      duration: parseLength(r.length),
      license: labelFromUrl(lic), licenseUrl: lic,
      previewUrl: https(r.file), downloadUrl: https(r.file),
      pageUrl: https(r.url),
      ext: ((r['file-name'] || '').match(/\.([a-z0-9]+)$/i) || [, 'mp3'])[1].toLowerCase(),
      tags: [r.type, r.cnt, r.loc].filter(Boolean).slice(0, 4),
      waveformImage: osci ? https(osci) : '',
      category: 'sound_effect',
    });
  });
  return { items, hasMore: page < (+j.numPages || 0), total: +j.numRecordings || items.length };
}

const SOURCES = { openverse, freesound, jamendo, internetarchive, nasa, europeana, xenocanto };
const NAMES = { openverse: 'Openverse', freesound: 'Freesound', jamendo: 'Jamendo', internetarchive: 'Internet Archive', nasa: 'NASA', europeana: 'Europeana', xenocanto: 'xeno-canto' };
// Search order: originals before aggregators, so the original's copy of a duplicate wins.
const ORDER = ['freesound', 'jamendo', 'xenocanto', 'europeana', 'internetarchive', 'nasa', 'openverse'];
// Does this source make sense for what's being searched?
function fits(src, q) {
  const kind = kindOf(q), cat = q.cat;
  if (src === 'nasa' && cat && cat.id === 'meme') return false; // mission audio: no memes there
  if (src === 'freesound' || src === 'nasa') return kind !== 'music';
  if (src === 'jamendo') return kind !== 'sfx';
  if (src === 'xenocanto') return kind !== 'music' && (!cat || cat.id === 'nature' || cat.id === 'animals'); // birds & wildlife
  return true;
}

// The libraries you can pick, and how each is searched: Freesound and Jamendo directly with your key,
// otherwise through Openverse; Wikimedia Commons always through Openverse.
const LIBRARIES = ['freesound', 'jamendo', 'wikimedia', 'internetarchive', 'nasa', 'europeana', 'xenocanto'];
function routes(q) {
  const keys = q.keys || {};
  let picked = q.sources && q.sources !== 'all' ? q.sources : q.source && q.source !== 'all' && LIBRARIES.includes(q.source) ? [q.source] : LIBRARIES;
  picked = [...new Set(picked.flatMap((s) => (s === 'openverse' ? ['freesound', 'jamendo', 'wikimedia'] : [s])))]; // older saved choice
  const direct = [], viaOpenverse = [];
  for (const s of picked) {
    if (s === 'freesound' || s === 'jamendo') (keys[s] ? direct : viaOpenverse).push(s);
    else if (s === 'wikimedia') viaOpenverse.push(s);
    else if ((s === 'europeana' || s === 'xenocanto') && !keys[s]) continue; // needs a key
    else if (LIBRARIES.includes(s)) direct.push(s);
  }
  const kind = kindOf(q);
  return { direct, viaOpenverse: viaOpenverse.filter((s) => !(kind === 'sfx' && s === 'jamendo') && !(kind === 'music' && s === 'freesound')) };
}
function sourcesFor(q) {
  const r = routes(q);
  return ORDER.filter((s) => (s === 'openverse' ? r.viaOpenverse.length > 0 : r.direct.includes(s)) && fits(s, q));
}

// The same Freesound sound can come back from Freesound and from Openverse.
function dupKey(it) {
  if (it.source === 'freesound') return 'fs:' + it.id.split(':')[1];
  const m = /freesound\.org\/(?:s|people\/[^/]+\/sounds)\/(\d+)/.exec(it.pageUrl || '');
  if (m) return 'fs:' + m[1];
  if (it.source === 'jamendo') return 'jm:' + it.id.split(':')[1];
  const ia = /^internetarchive:jamendo-(\d+)$/.exec(it.id); // Internet Archive's Jamendo mirrors
  if (ia) return 'jm:' + ia[1];
  const j = /jamendo\.com\/track\/(\d+)/.exec(it.pageUrl || '');
  return j ? 'jm:' + j[1] : it.id;
}

// The sources picked in the dropdown ('all', or a list), in a fixed order so the
// original source's copy of a duplicate wins over Openverse's.
function chosenSources(q) {
  const list = sourcesFor(q);
  if (list.length) return list;
  // Nothing in the chosen libraries fits (e.g. only Jamendo, while looking for sound effects): ask it anyway.
  const r = routes({ ...q, category: 'all', cat: null });
  return ORDER.filter((s) => (s === 'openverse' ? r.viaOpenverse.length > 0 : r.direct.includes(s))).slice(0, 1);
}

// Jamendo takes mood and genre as tags; the others get them as extra search words.
const callSource = (src, args) => SOURCES[src](src === 'jamendo' || !args.words || !args.words.length ? args : { ...args, query: [args.query, ...args.words].filter(Boolean).join(' ') });
async function searchAll(q, list) {
  const settled = await Promise.allSettled(list.map((src) => callSource(src, { ...q, source: src })));
  const ok = [], failed = [];
  settled.forEach((r, i) => (r.status === 'fulfilled' ? ok.push({ src: list[i], res: r.value }) : failed.push({ src: list[i], err: r.reason })));
  if (!ok.length) throw failed[0].err;
  // Interleave so every source shows up near the top; first copy of a duplicate wins (Freesound before Openverse).
  const items = [], seen = new Set(q.seen || []);
  const max = Math.max(...ok.map((o) => o.res.items.length));
  for (let i = 0; i < max; i++) {
    for (const o of ok) {
      const it = o.res.items[i]; if (!it) continue;
      const k = dupKey(it);
      if (seen.has(k)) continue;
      it.dup = k;
      seen.add(k); items.push(it);
    }
  }
  return {
    items,
    hasMore: ok.some((o) => o.res.hasMore),
    total: ok.reduce((n, o) => n + (o.res.total || 0), 0),
    sources: ok.map((o) => NAMES[o.src]),
    // On later pages a source that has simply run out of results isn't worth a warning.
    warnings: q.page > 1 ? [] : failed.map((f) => `${NAMES[f.src]}: ${f.err.message}`),
  };
}

async function search(q) {
  const cat = q.cat ? CATS[q.cat] : null;
  const query = (q.query || '').trim();
  if (!query && !cat) return { items: [], hasMore: false, total: 0 };
  const filters = cleanFilters(q.filters);
  const args = { ...q, query, cat, keys: q.keys || {}, filters, words: filterWords(filters) };
  const list = chosenSources(args);
  let res;
  if (list.length > 1) res = await searchAll(args, list);
  else {
    res = await callSource(list[0], args); // a single source: its errors (e.g. missing key) show as-is
    res.sources = [NAMES[list[0]]];
    for (const it of res.items) it.dup = dupKey(it); // lets the app de-duplicate across sources
  }
  res.items = keepByFilters(res.items.filter((i) => i.previewUrl), filters);
  // Safety net: some APIs can't filter by license server-side.
  if (q.commercial) res.items = res.items.filter((i) => i.flags.commercial);
  return res;
}

// Openverse's precomputed waveform for one result: ~9 KB, and it counts against Openverse's
// separate thumbnail allowance (20,000/day), not the search limit. Returns 0..1 heights.
async function openverseWaveform(id) {
  const j = await getJSON(`https://api.openverse.org/v1/audio/${encodeURIComponent(id)}/waveform/`);
  return Array.isArray(j.points) && j.points.length ? j.points : null;
}

// Settings: does this source answer, and is the key accepted? Never throws.
async function checkSource(id, key) {
  const k = (key || '').trim();
  try {
    if (id === 'openverse') {
      const r = await doFetch('https://api.openverse.org/v1/audio/?q=test&page_size=1', { headers: { 'User-Agent': UA } });
      if (r.ok) return { state: 'ok', message: 'Connected' };
      if (r.status === 429) return { state: 'warn', message: 'Connected, but busy right now (rate limit)' };
      return { state: 'error', message: `Not responding (HTTP ${r.status})` };
    }
    if (id === 'internetarchive' || id === 'nasa') {
      const r = await doFetch(id === 'nasa' ? 'https://images-api.nasa.gov/search?q=test&media_type=audio&page_size=1' : 'https://archive.org/advancedsearch.php?q=test&rows=1&output=json&fl[]=identifier', { headers: { 'User-Agent': UA } });
      return r.ok ? { state: 'ok', message: 'Connected' } : { state: 'error', message: `Not responding (HTTP ${r.status})` };
    }
    if (!k) return { state: 'none', message: 'Not set' };
    if (id === 'europeana') {
      const r = await doFetch(`https://api.europeana.eu/record/v2/search.json?wskey=${encodeURIComponent(k)}&query=test&rows=1`, { headers: { 'User-Agent': UA } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.success) return { state: 'ok', message: 'Connected' };
      if (r.status === 401 || (j && /key/i.test(j.error || ''))) return { state: 'error', message: 'Key not accepted. Check you copied the whole API key.' };
      return { state: 'error', message: `Europeana answered HTTP ${r.status}` };
    }
    if (id === 'xenocanto') {
      const r = await doFetch(`https://xeno-canto.org/api/3/recordings?query=q:A&per_page=50&key=${encodeURIComponent(k)}`, { headers: { 'User-Agent': UA } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && !j.error) return { state: 'ok', message: 'Connected' };
      if (j && /key/i.test(j.message || '')) return { state: 'error', message: 'Key not accepted. Copy it from your xeno-canto account page.' };
      return { state: 'error', message: `xeno-canto answered HTTP ${r.status}` };
    }
    if (id === 'freesound') {
      const r = await doFetch(`https://freesound.org/apiv2/search/text/?query=test&page_size=1&fields=id&token=${encodeURIComponent(k)}`, { headers: { 'User-Agent': UA } });
      if (r.ok) return { state: 'ok', message: 'Connected' };
      if (r.status === 401 || r.status === 403) return { state: 'error', message: 'Key not accepted. Check you copied the whole “Client secret/Api key”.' };
      if (r.status === 429) return { state: 'warn', message: 'Key works, but busy right now (rate limit)' };
      return { state: 'error', message: `Freesound answered HTTP ${r.status}` };
    }
    if (id === 'jamendo') {
      const r = await doFetch(`https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(k)}&format=json&limit=1`, { headers: { 'User-Agent': UA } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.headers && j.headers.status === 'success') return { state: 'ok', message: 'Connected' };
      if (j && j.headers && j.headers.status === 'failed') return { state: 'error', message: 'Client ID not accepted. Use the “Client ID”, not the secret.' };
      return { state: 'error', message: `Jamendo answered HTTP ${r.status}` };
    }
    return { state: 'error', message: 'Unknown source' };
  } catch (e) {
    return { state: 'error', message: 'Can’t reach it. Check your internet connection.' };
  }
}

// Which sources a search will use (so the app can ask them one by one and show results as they arrive).
function plan(q) {
  return chosenSources({ ...q, cat: q.cat ? CATS[q.cat] : null, keys: q.keys || {} });
}

module.exports = { search, plan, routes, LIBRARIES, checkSource, openverseWaveform, setFetch, fetch: (...a) => doFetch(...a), labelFromUrl, labelFromCode, licenseFlags,
  getJSON, finish, mapLimit, parseLength, https }; // also used by the Visuals search (visuals.js)
