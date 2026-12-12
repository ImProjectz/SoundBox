// Decides whether a sound is music or a sound effect, and which categories it belongs to,
// from its file name, folders and genre tag. Runs in the app window; also loadable in Node
// (for tests): require('./classify.js').
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SBClassify = factory();
})(this, function () {
  // Universal Category System (UCS v8.2, universalcategorysystem.com): pro sound libraries
  // start file names with a CatID like "DSGNBram_" or "AMBUrbn_". Category code → our category,
  // plus the CatIDs whose subcategory decides it (designed sounds, breaks & debris…).
  const UCS_SHORT = {"AERO":"vehicles","ALRM":"tech","AMB":"ambience","ANML":"animals","BEEP":"ui","BIRD":"animals","BLLT":"weapons","BOAT":"vehicles","CERM":"foley","CHAIN":"foley","CLOCK":"tech","CLOTH":"foley","CMPT":"tech","COM":"tech","CREA":"scifi","CRWD":"crowd","DESTR":"explosion","DIRT":"foley","DOOR":"foley","DRWR":"foley","ELEC":"tech","EQUIP":"foley","EXPL":"explosion","FART":"cartoon","FEET":"foley","FGHT":"weapons","FIRE":"nature","FOLY":"foley","FOOD":"foley","FRWK":"explosion","GAME":"ui","GEO":"nature","GLAS":"foley","GUN":"weapons","HAIL":"nature","HMN":"human","ICE":"nature","LASR":"scifi","LETHR":"foley","LIQ":"nature","MACH":"vehicles","MAG":"scifi","MECH":"foley","METL":"foley","MOTR":"vehicles","MOVE":"foley","NATD":"explosion","OBJ":"foley","PAPR":"foley","PLAS":"foley","RAIN":"nature","ROBT":"scifi","ROCK":"foley","ROPE":"foley","RUBR":"foley","SCI":"scifi","SNOW":"nature","SPRT":"foley","STORM":"nature","SWSH":"whoosh","THUN":"nature","TOOL":"vehicles","TOON":"cartoon","TOY":"cartoon","TRN":"vehicles","UI":"ui","VEGE":"nature","VEH":"vehicles","VOX":"human","WATR":"nature","WEAP":"weapons","WHSH":"whoosh","WHST":"cartoon","WIND":"nature","WING":"animals","WNDW":"foley","WOOD":"foley","WTHR":"nature"};
  const UCS_IDS = {"TOONImpt":"cartoon","CERMBrk":"explosion","CERMCrsh":"explosion","CHAINBrk":"explosion","COMStatic":"glitch","DSGNBass":"drop","DSGNBoom":"impact","DSGNBram":"braam","DSGNDist":"glitch","DSGNDron":"pad","DSGNErie":"pad","DSGNEthr":"pad","DSGNGran":"glitch","DSGNImpt":"impact","DSGNMorph":"transition","DSGNRise":"riser","DSGNRmbl":"impact","DSGNStngr":"sting","DSGNSynth":"glitch","DSGNTonl":"pad","DSGNWhsh":"whoosh","DESTRCrsh":"explosion","DIRTCrsh":"explosion","FGHTBf":"impact","FGHTImpt":"impact","GLASBrk":"explosion","GLASCrsh":"explosion","ICEBrk":"explosion","ICECrsh":"explosion","METLBrk":"explosion","METLCrsh":"explosion","MUSCStngr":"sting","PLASBrk":"explosion","PLASCrsh":"explosion","ROCKBrk":"explosion","ROCKCrsh":"explosion","RUBRCrsh":"explosion","SNOWCrsh":"explosion","UIData":"glitch","UIGlitch":"glitch","WOODBrk":"explosion","WOODCrsh":"explosion"};

  // Folder names that say what's inside. The folder closest to the file decides.
  const MUSIC_DIR = /\b(music|musik|musique|muziek|songs?|tracks?|soundtracks?|scores?|bgm|music beds?|beds|stems|albums?|instrumentals?|playlists?|jamendo)\b/;
  const SFX_DIR = /\b(sfx|fx|sound ?effects?|soundfx|sound design|foley|ambiences?|atmos|field recordings?|one ?shots?)\b/;
  // In a file name: the marks of a music track.
  const MUSIC_NAME = /\b(\d{2,3} ?bpm|full mix|main mix|instrumental|underscore|remix|feat|radio edit|extended mix|main theme|theme song|cutdown|(?:15|30|60) ?(?:s|sec) (?:edit|cut|version))\b/;
  // Genre tags that sound libraries use; any other real genre means music.
  const SFX_GENRE = /\b(sound ?effects?|sfx|fx|foley|ambien(?:ce|t sounds?)|field recordings?|sound design|soundfx|effects?)\b/;
  const NO_GENRE = /^(other|unknown|none|misc|general|default|audio|sound|sounds|blank|genre|\(?\d+\)?)$/;

  // "WhooshFastPass03" → "whoosh fast pass 03"; separators → spaces.
  const words = (s) => String(s || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2').replace(/(\d)([a-zA-Z]{2,})/g, '$1 $2')
    .toLowerCase().replace(/[_\-./\\()[\]{},&+]+/g, ' ').replace(/\s+/g, ' ').trim();

  function ucsOf(name) {
    const tok = String(name || '').split(/[_\s-]/)[0];
    const m = /^([A-Z]{2,5})([A-Z][a-z0-9]+)$/.exec(tok);
    if (!m) return null;
    if (tok in UCS_IDS) return { cat: UCS_IDS[tok] };
    if (m[1] in UCS_SHORT) return { cat: UCS_SHORT[m[1]] };
    return null;
  }

  // categories: the shared list (src/categories.js). Returns classify(file) → { kind, cats }.
  function make(categories) {
    const escRx = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s?');
    const cats = categories.map((c, i) => ({
      id: c.id, kind: c.kind, order: i,
      rxs: c.terms.map((t) => new RegExp('\\b' + escRx(t) + '(?:s|es)?\\b')),
    }));
    const hits = (c, text) => { let n = 0; if (text) for (const rx of c.rxs) if (rx.test(text)) n++; return n; };

    // f: { name, folders: [nearest … furthest], genre, text (extra words, e.g. online tags), kind, cat }
    return function classify(f) {
      const name = words(f.name), folders = (f.folders || []).map(words).filter(Boolean);
      const genre = words(f.genre || ''), realGenre = genre && !NO_GENRE.test(genre);
      const ucs = ucsOf(f.name);
      let kind = f.kind || null;
      if (!kind && ucs) kind = 'sfx';
      if (!kind) for (const d of folders) {
        const mu = MUSIC_DIR.test(d), fx = SFX_DIR.test(d);
        if (mu !== fx) { kind = mu ? 'music' : 'sfx'; break; } // "Music & SFX" decides nothing
      }
      if (!kind && realGenre) kind = SFX_GENRE.test(genre) ? 'sfx' : 'music';
      if (!kind && MUSIC_NAME.test(name)) kind = 'music';
      if (!kind) {
        // Only music words in the name (and no sound-effect ones): a track.
        const mu = cats.some((c) => c.kind === 'music' && hits(c, name)), fx = cats.some((c) => c.kind === 'sfx' && hits(c, name));
        kind = mu && !fx ? 'music' : 'sfx';
      }
      const extra = words(f.text || '');
      const scored = [];
      for (const c of cats) {
        if (c.kind !== kind) continue;
        let s = 3 * hits(c, name) + 2 * Math.min(2, hits(c, extra));
        if (folders[0] && hits(c, folders[0])) s += 2;
        else if (folders.slice(1).some((d) => hits(c, d))) s += 1;
        if (kind === 'music' && realGenre && hits(c, genre)) s += 4;
        if (ucs && ucs.cat === c.id) s += 10;
        if (f.cat === c.id) s += 10;
        if (s > 0) scored.push([s, c.order, c.id]);
      }
      scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
      return { kind, cats: scored.map((x) => x[2]) };
    };
  }
  return { make, words, ucsOf };
});
