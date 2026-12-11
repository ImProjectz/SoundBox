// Free / open-licensed online audio sources, normalized to one result shape.
//
// Openverse  — no key needed. Aggregates Freesound, Jamendo, ccMixter, Wikimedia Commons…
// Freesound  — free API key: https://freesound.org/apiv2/apply
// Jamendo    — free client id: https://devportal.jamendo.com  (royalty-free CC music)

const { byId: CATS } = require('./categories');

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
  if (u.includes('publicdomain/mark')) return 'Public Domain';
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

async function openverse({ query, page = 1, category, commercial, cat }) {
  let q = query;
  // One strong phrase per category: Openverse's "a | b" operator proved unreliable in live tests.
  if (cat) q = query ? `${cat.ovq} ${query}` : cat.ovq;
  const p = new URLSearchParams({ q, page: String(page), page_size: '20' });
  const kind = cat ? cat.kind : category === 'music' ? 'music' : category === 'sound_effect' ? 'sfx' : null;
  // Openverse leaves "category" empty on Freesound sounds, so sound effects filter by source;
  // its music category does work (tested against the live API).
  if (kind === 'sfx') p.set('source', 'freesound');
  if (kind === 'music') p.set('category', 'music');
  if (commercial) p.set('license_type', 'commercial');
  let j = await getJSON(`https://api.openverse.org/v1/audio/?${p}`);
  // Openverse's source/length filters are patchy: if they wipe out everything, ask again without them.
  if (!j.result_count && (p.has('source') || p.has('length') || p.has('category'))) {
    p.delete('source'); p.delete('length'); p.delete('category');
    j = await getJSON(`https://api.openverse.org/v1/audio/?${p}`);
  }
  const items = (j.results || []).map((r) => {
    const license = labelFromCode(r.license, r.license_version);
    return finish({
      id: `openverse:${r.id}`,
      source: 'openverse',
      sourceLabel: `Openverse · ${OV_SOURCES[r.source] || r.source || ''}`.replace(/ · $/, ''),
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
async function freesound({ query, page = 1, category, commercial, keys, cat }) {
  if (!keys.freesound) {
    const e = new Error('Freesound needs a free API key. Add it in Settings (get one at freesound.org/apiv2/apply).');
    e.needsKey = true; throw e;
  }
  const filters = [];
  if (commercial) filters.push('license:("Creative Commons 0" OR "Attribution")');
  if (cat) {
    filters.push(`tag:(${cat.tags.map((t) => `"${t}"`).join(' OR ')})`);
    if (cat.kind === 'music') filters.push('tag:(music OR loop OR song)');
    if (cat.maxDur) filters.push(`duration:[0 TO ${cat.maxDur}]`);
  } else if (category === 'music') filters.push('tag:music');
  const p = new URLSearchParams({
    query,
    sort: cat && !query ? 'downloads_desc' : 'score', // browsing a category: most-used first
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
async function jamendo({ query, page = 1, commercial, keys, cat }) {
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
  if (cat) {
    if (cat.kind !== 'music') throw new Error('Jamendo only has music. Pick Openverse or Freesound for sound effects.');
    p.set('fuzzytags', cat.jamendo.join(' '));
    if (!query) p.set('order', 'popularity_month');
  }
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

const SOURCES = { openverse, freesound, jamendo };
const NAMES = { openverse: 'Openverse', freesound: 'Freesound', jamendo: 'Jamendo' };

// Which sources "All sources" asks, given the keys you have and what you're looking for.
function sourcesFor({ cat, category, keys }) {
  const kind = cat ? cat.kind : category === 'music' ? 'music' : category === 'sound_effect' ? 'sfx' : 'all';
  const list = [];
  if (keys.freesound && kind !== 'music') list.push('freesound');
  if (keys.jamendo && kind !== 'sfx') list.push('jamendo');
  list.push('openverse');
  return list;
}

// The same Freesound sound can come back from Freesound and from Openverse.
function dupKey(it) {
  if (it.source === 'freesound') return 'fs:' + it.id.split(':')[1];
  const m = /freesound\.org\/(?:s|people\/[^/]+\/sounds)\/(\d+)/.exec(it.pageUrl || '');
  if (m) return 'fs:' + m[1];
  if (it.source === 'jamendo') return 'jm:' + it.id.split(':')[1];
  const j = /jamendo\.com\/track\/(\d+)/.exec(it.pageUrl || '');
  return j ? 'jm:' + j[1] : it.id;
}

// The sources picked in the dropdown ('all', or a list), in a fixed order so the
// original source's copy of a duplicate wins over Openverse's.
function chosenSources(q) {
  const picked = q.sources || (q.source && q.source !== 'all' ? [q.source] : 'all');
  if (picked === 'all') return sourcesFor(q);
  const kind = q.cat ? q.cat.kind : q.category === 'music' ? 'music' : q.category === 'sound_effect' ? 'sfx' : 'all';
  let list = ['freesound', 'jamendo', 'openverse'].filter((s) => picked.includes(s));
  if (list.length > 1 && kind === 'sfx') list = list.filter((s) => s !== 'jamendo'); // Jamendo only has music
  return list.length ? list : ['openverse'];
}

async function searchAll(q, list) {
  const settled = await Promise.allSettled(list.map((src) => SOURCES[src]({ ...q, source: src })));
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
  const args = { ...q, query, cat, keys: q.keys || {} };
  const list = chosenSources(args);
  let res;
  if (list.length > 1) res = await searchAll(args, list);
  else {
    res = await SOURCES[list[0]](args); // a single source: its errors (e.g. missing key) show as-is
    res.sources = [NAMES[list[0]]];
  }
  res.items = res.items.filter((i) => i.previewUrl);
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
    if (!k) return { state: 'none', message: 'Not set' };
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

module.exports = { search, checkSource, openverseWaveform, setFetch, fetch: (...a) => doFetch(...a), labelFromUrl, labelFromCode, licenseFlags };
