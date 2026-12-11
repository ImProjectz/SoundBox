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
    fields: 'id,name,username,duration,license,previews,tags,url,type,samplerate,channels',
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
      tags: (r.tags || []).slice(0, 12),
      category: 'sound_effect',
    });
  });
  return { items, hasMore: !!j.next, total: j.count || items.length };
}

// ---------- Jamendo ----------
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
    });
  });
  const total = (j.headers && j.headers.results_fullcount) || items.length;
  return { items, hasMore: page * limit < total, total };
}

const SOURCES = { openverse, freesound, jamendo };

async function search(q) {
  const fn = SOURCES[q.source];
  if (!fn) throw new Error(`Unknown source ${q.source}`);
  const cat = q.cat ? CATS[q.cat] : null;
  const query = (q.query || '').trim();
  if (!query && !cat) return { items: [], hasMore: false, total: 0 };
  const res = await fn({ ...q, query, cat, keys: q.keys || {} });
  res.items = res.items.filter((i) => i.previewUrl);
  // Safety net: some APIs can't filter by license server-side.
  if (q.commercial) res.items = res.items.filter((i) => i.flags.commercial);
  return res;
}

module.exports = { search, setFetch, fetch: (...a) => doFetch(...a), labelFromUrl, labelFromCode, licenseFlags };
