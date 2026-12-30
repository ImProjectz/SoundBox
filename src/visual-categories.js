// Categories of the visuals browser, by the effect an editor is after. Used for the online search, for
// your own files (matched on file and folder names) and for the folder a saved clip goes into.
//
//   words  matched in names, titles and tags (whole words; plurals match too)
//   pix    Pixabay search phrase; pixType 'animation' keeps its results to motion graphics
//   ia     Internet Archive: title phrases, any of them (picked by looking at what is really there)
//   nasa   NASA search phrase, only where its footage fits
//   maxDur longest clip in seconds (default 5 minutes: keeps whole programmes out)
//   from   the only libraries asked while browsing it (default: all of them)
const VISUAL_CATEGORIES = [
  { id: 'leaks', name: 'Light leaks & flares', hint: 'film burns, bokeh, lens flares', color: '#f08a3c',
    words: ['light leak', 'lightleak', 'film burn', 'filmburn', 'lens flare', 'flare', 'bokeh', 'leak', 'prism'],
    pix: 'light leak', ia: ['"light leak"', '"light leaks"', '"film burn"', '"film burns"', '"lens flare"', 'bokeh'] },
  { id: 'grain', name: 'Film grain & dust', hint: 'scratches, old film, leaders', color: '#b8a07c',
    words: ['film grain', 'grain', 'dust', 'scratch', 'old film', 'film leader', 'super 8', '8mm', '16mm', '35mm', 'film damage', 'gate weave'],
    pix: 'film grain', ia: ['"film grain"', '"film dust"', '"film scratches"', '"dust and scratches"', '"film leader"', '"old film" AND (footage OR overlay OR effect)'] },
  { id: 'glitch', name: 'Glitch & VHS', hint: 'static, tape noise, scan lines', color: '#e27fbd',
    words: ['glitch', 'vhs', 'static', 'tv noise', 'scan line', 'scanline', 'datamosh', 'crt', 'interference', 'bad signal'],
    pix: 'glitch', ia: ['"vhs glitch"', '"vhs static"', '"tv static"', '"glitch effect"', '"glitch effects"', '"vhs effect"', '"tv noise"', '"vhs overlay"', '"vhs static screen"'] },
  { id: 'smoke', name: 'Smoke & fog', hint: 'haze, mist, steam', color: '#8fa3b5',
    words: ['smoke', 'fog', 'mist', 'haze', 'steam', 'vapor', 'vapour', 'ink bleed', 'ink drop'],
    pix: 'smoke', ia: ['(smoke OR fog OR mist OR steam) AND (footage OR atmosphere OR background OR loop OR effect)', '"ink bleed"'] },
  { id: 'fire', name: 'Fire & explosions', hint: 'flames, sparks, embers', color: '#e0533f',
    words: ['fire', 'flame', 'explosion', 'explode', 'spark', 'ember', 'fireball', 'blast', 'muzzle flash', 'firework'],
    pix: 'fire', ia: ['(fire OR flames OR explosion OR sparks OR embers OR fireball) AND ("stock footage" OR "video footage" OR background OR loop OR "green screen" OR effect)'], nasa: 'engine test' },
  { id: 'particles', name: 'Particles & sparkles', hint: 'glitter, floating dust, stars', color: '#d9ab1c',
    words: ['particle', 'sparkle', 'glitter', 'stardust', 'shimmer', 'floating dust', 'magic dust', 'twinkle'],
    pix: 'particles', ia: ['(particles OR particle OR sparkles OR glitter) AND (background OR loop OR footage OR package OR effect OR animation)'] },
  { id: 'weather', name: 'Rain, snow & sky', hint: 'lightning, clouds, storms', color: '#4e9ee2',
    words: ['rain', 'snow', 'snowfall', 'lightning', 'storm', 'cloud', 'thunder', 'hail'],
    pix: 'rain', ia: ['(rain OR snow OR lightning OR clouds) AND (footage OR loop OR background OR timelapse OR "time lapse" OR "special effect")'] },
  { id: 'confetti', name: 'Confetti & celebration', hint: 'fireworks, balloons, hearts', color: '#c4609f',
    words: ['confetti', 'celebration', 'balloon', 'party', 'streamer', 'heart', 'birthday', 'new year'],
    pix: 'confetti', pixType: 'animation', ia: ['(confetti OR fireworks OR balloons) AND (footage OR background OR loop OR "green screen" OR effect)'] },
  { id: 'transition', name: 'Transitions & wipes', hint: 'swipes, shapes, ink reveals', color: '#9a63c9',
    words: ['transition', 'wipe', 'stinger', 'luma matte', 'matte', 'reveal', 'shape layer', 'swipe'],
    pix: 'transition', pixType: 'animation', ia: ['(transition OR transitions OR wipe OR wipes) AND (footage OR background OR "green screen" OR effect OR overlay)', '"star wipe"'] },
  { id: 'green', name: 'Green screen', hint: 'keyable people, props, effects', color: '#3fae5a',
    words: ['green screen', 'greenscreen', 'chroma key', 'chromakey', 'chroma', 'blue screen', 'bluescreen', 'keyed'],
    pix: 'green screen', ia: ['"green screen"', 'greenscreen', '"chroma key"'] },
  { id: 'count', name: 'Countdowns & timers', hint: 'clocks, leaders, 3-2-1', color: '#33b5c9', maxDur: 900,
    words: ['countdown', 'count down', 'timer', 'stopwatch', 'clock'],
    pix: 'countdown', ia: ['countdown AND (timer OR clock OR leader OR overlay OR seconds OR footage)', '"film leader"'] },
  { id: 'loops', name: 'Backgrounds & loops', hint: 'abstract, gradients, VJ loops', color: '#6a78e0',
    words: ['background', 'loop', 'abstract', 'gradient', 'vj', 'motion background', 'texture', 'backdrop', 'wallpaper'],
    pix: 'abstract background', pixType: 'animation', ia: ['"looping background"', '"motion background"', '"background loop"', '"vj loop"', '"vj loops"', '"abstract background"', '"animated background"'] },
  { id: 'space', name: 'Space', hint: 'nebulas, planets, launches', color: '#7a8fd6',
    words: ['space', 'nebula', 'galaxy', 'planet', 'earth', 'moon', 'mars', 'rocket', 'astronaut', 'starfield', 'cosmos'],
    pix: 'space galaxy', ia: ['(galaxy OR nebula OR starfield OR "starry sky") AND (footage OR background OR loop OR "time lapse" OR animation)'], nasa: 'nebula' },
  { id: 'stickers', name: 'Stickers & emoji', hint: 'animated emoji, arrows, cut-outs', color: '#e8a33a', from: ['emoji', 'pixabay'],
    words: ['sticker', 'emoji', 'emoticon', 'smiley', 'arrow', 'speech bubble', 'subscribe', 'like button', 'cut out', 'cutout', 'clip art', 'clipart'],
    pix: 'sticker' },
  { id: 'gifs', name: 'GIFs & memes', hint: 'your own GIFs, reactions, loops', color: '#5fb56b', from: ['commons'],
    words: ['gif', 'meme', 'reaction', 'reaction clip'],
    pix: 'funny' },
];

const byId = Object.fromEntries(VISUAL_CATEGORIES.map((c) => [c.id, c]));

// "LightLeak_03-4K" → "light leak 03 4 k", so names from asset packs match whole words.
const plain = (s) => ` ${String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[_\-./\\()[\]{},&+#]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
const RX = VISUAL_CATEGORIES.map((c) => [c.id, new RegExp(` (?:${c.words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:s|es)? `, 'i')]);
// The categories a clip belongs to, the best match (first word in the text) first.
function guess(...texts) {
  for (const t of texts) { // names first, then folders or tags: the first text that says something decides
    const p = plain(t), hits = [];
    for (const [id, rx] of RX) { const m = rx.exec(p); if (m) hits.push([m.index, id]); }
    if (hits.length) return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
  }
  return [];
}

// What is behind the subject, from words alone: 'green', 'alpha', 'black' or null. The picture
// itself decides when it can be looked at (see backgroundOf in main.js).
function backgroundWords(text, ext) {
  const p = plain(text);
  if (/ (green ?screens?|chroma ?keys?|blue ?screens?) /.test(p)) return 'green';
  if (/ (alpha|transparent|transparency) /.test(p) && /^(mov|webm|png|gif|webp)$/.test(ext || '')) return 'alpha'; // an MP4 can't be transparent
  if (/ (black background|on black|black screen) /.test(p)) return 'black';
  return null;
}

module.exports = { VISUAL_CATEGORIES, byId, guess, backgroundWords };
