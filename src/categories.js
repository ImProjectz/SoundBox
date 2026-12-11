// Editing-focused sound categories, shared by the Library (matched against file
// and folder names) and the Online tab (turned into tag / keyword searches).
//
//   terms   words matched in local file + folder names, and OR-searched on Openverse
//   ovq     the search phrase used on Openverse (its "either word" operator is unreliable)
//   tags    Freesound tags (any of them must be on the sound)
//   maxDur  Freesound duration cap in seconds, keeps e.g. "impacts" short
//   short   ask Openverse for clips under 30 s
//   jamendo Jamendo tags, for music categories
//   shape   how the little preview glyph is drawn in the UI

const CATEGORIES = [
  // ---------- sound effects ----------
  { id: 'whoosh', ovq: 'whoosh', name: 'Whooshes & Swishes', kind: 'sfx', shape: 'swell', short: true, maxDur: 8,
    terms: ['whoosh', 'swoosh', 'swish', 'woosh', 'swipe', 'swoop', 'fly by', 'pass by'],
    tags: ['whoosh', 'swoosh', 'swish', 'woosh', 'swipe'] },
  { id: 'impact', ovq: 'impact', name: 'Impacts & Hits', kind: 'sfx', shape: 'spike', short: true, maxDur: 10,
    terms: ['impact', 'hit', 'boom', 'slam', 'thud', 'punch', 'smash', 'thump'],
    tags: ['impact', 'hit', 'boom', 'thud', 'slam'] },
  { id: 'riser', ovq: 'riser', name: 'Risers & Build-ups', kind: 'sfx', shape: 'rise', maxDur: 40,
    terms: ['riser', 'uplifter', 'build up', 'buildup', 'rising', 'crescendo', 'tension'],
    tags: ['riser', 'uplifter', 'rise', 'buildup', 'build-up', 'tension'] },
  { id: 'drop', ovq: 'sub drop', name: 'Drops & Downlifters', kind: 'sfx', shape: 'fall', short: true, maxDur: 15,
    terms: ['downlifter', 'sub drop', 'subdrop', 'bass drop', 'downer', 'down sweep', 'power down'],
    tags: ['downlifter', 'subdrop', 'sub-drop', 'bass-drop', 'power-down'] },
  { id: 'transition', ovq: 'transition', name: 'Transitions & Sweeps', kind: 'sfx', shape: 'swell', short: true, maxDur: 15,
    terms: ['transition', 'sweep', 'swell', 'reverse', 'reversed', 'rewind', 'tape stop'],
    tags: ['transition', 'sweep', 'swell', 'reverse', 'tape-stop', 'rewind'] },
  { id: 'braam', ovq: 'braam', name: 'Braams & Cinematic', kind: 'sfx', shape: 'spike', maxDur: 30,
    terms: ['braam', 'brahm', 'cinematic', 'trailer', 'epic hit', 'inception'],
    tags: ['braam', 'cinematic', 'trailer', 'epic'] },
  { id: 'pad', ovq: 'ambient pad', name: 'Pads & Drones', kind: 'sfx', shape: 'flat',
    terms: ['pad', 'drone', 'synth pad', 'ambient pad', 'texture', 'atmosphere'],
    tags: ['pad', 'drone', 'synth-pad', 'texture'] },
  { id: 'ambience', ovq: 'ambience', name: 'Ambience & Room Tone', kind: 'sfx', shape: 'noise',
    terms: ['ambience', 'ambiance', 'room tone', 'roomtone', 'atmos', 'background', 'field recording'],
    tags: ['ambience', 'ambiance', 'room-tone', 'roomtone', 'field-recording', 'background'] },
  { id: 'glitch', ovq: 'glitch', name: 'Glitch & Digital', kind: 'sfx', shape: 'steps', short: true, maxDur: 10,
    terms: ['glitch', 'digital', 'stutter', 'bitcrush', 'data', 'malfunction', 'static'],
    tags: ['glitch', 'digital', 'stutter', 'data', 'static'] },
  { id: 'ui', ovq: 'ui click', name: 'UI, Clicks & Pops', kind: 'sfx', shape: 'pulse', short: true, maxDur: 3,
    terms: ['ui', 'click', 'button', 'pop', 'notification', 'beep', 'blip', 'interface', 'tick'],
    tags: ['ui', 'click', 'button', 'interface', 'notification', 'pop', 'blip'] },
  { id: 'sting', ovq: 'stinger', name: 'Stingers & Logos', kind: 'sfx', shape: 'spike', short: true, maxDur: 15,
    terms: ['stinger', 'sting', 'logo', 'jingle', 'intro', 'outro', 'reveal'],
    tags: ['stinger', 'logo', 'jingle', 'sting', 'intro'] },
  { id: 'foley', ovq: 'foley', name: 'Foley', kind: 'sfx', shape: 'pulse', short: true,
    terms: ['foley', 'footstep', 'footsteps', 'cloth', 'door', 'keys', 'paper', 'handling', 'clothing'],
    tags: ['foley', 'footsteps', 'cloth', 'door', 'paper', 'keys'] },
  { id: 'nature', ovq: 'nature', name: 'Nature & Weather', kind: 'sfx', shape: 'noise',
    terms: ['rain', 'wind', 'thunder', 'storm', 'birds', 'water', 'waves', 'forest', 'river', 'fire'],
    tags: ['rain', 'wind', 'thunder', 'birds', 'water', 'nature', 'waves'] },
  { id: 'crowd', ovq: 'crowd', name: 'Crowd & People', kind: 'sfx', shape: 'noise',
    terms: ['crowd', 'applause', 'cheer', 'cheering', 'laugh', 'laughter', 'audience', 'walla', 'chatter'],
    tags: ['crowd', 'applause', 'cheering', 'laughter', 'walla', 'audience'] },
  { id: 'cartoon', ovq: 'cartoon', name: 'Comedy & Cartoon', kind: 'sfx', shape: 'pulse', short: true, maxDur: 8,
    terms: ['cartoon', 'boing', 'slide whistle', 'comedy', 'funny', 'squeak', 'honk', 'record scratch'],
    tags: ['cartoon', 'comedy', 'boing', 'funny', 'squeak'] },
  { id: 'tech', ovq: 'camera shutter', name: 'Camera & Tech', kind: 'sfx', shape: 'pulse', short: true, maxDur: 8,
    terms: ['camera', 'shutter', 'typing', 'keyboard', 'mouse click', 'phone', 'vibration', 'printer'],
    tags: ['camera', 'shutter', 'typing', 'keyboard', 'phone'] },

  // ---------- music ----------
  { id: 'm-cinematic', ovq: 'cinematic', name: 'Cinematic & Epic', kind: 'music', shape: 'rise',
    terms: ['cinematic music', 'epic music', 'orchestral', 'soundtrack', 'trailer music'],
    tags: ['cinematic', 'epic', 'orchestral', 'soundtrack'], jamendo: ['cinematic', 'epic', 'soundtrack', 'orchestral'] },
  { id: 'm-upbeat', ovq: 'upbeat', name: 'Upbeat & Corporate', kind: 'music', shape: 'pulse',
    terms: ['upbeat', 'corporate', 'happy', 'motivational', 'uplifting'],
    tags: ['upbeat', 'corporate', 'happy', 'uplifting'], jamendo: ['upbeat', 'corporate', 'happy', 'motivational'] },
  { id: 'm-chill', ovq: 'chill', name: 'Lo-fi & Chill', kind: 'music', shape: 'flat',
    terms: ['lofi', 'lo fi', 'chill', 'chillhop', 'relaxing', 'downtempo'],
    tags: ['lofi', 'lo-fi', 'chill', 'chillhop', 'downtempo'], jamendo: ['lofi', 'chillout', 'chillhop', 'downtempo'] },
  { id: 'm-ambient', ovq: 'ambient', name: 'Ambient & Calm', kind: 'music', shape: 'flat',
    terms: ['ambient music', 'calm', 'piano', 'meditation', 'peaceful'],
    tags: ['ambient', 'calm', 'piano', 'meditation'], jamendo: ['ambient', 'calm', 'piano', 'relaxation'] },
  { id: 'm-electronic', ovq: 'electronic', name: 'Electronic & Beats', kind: 'music', shape: 'steps',
    terms: ['electronic', 'edm', 'hip hop', 'hiphop', 'beat', 'synthwave', 'trap'],
    tags: ['electronic', 'edm', 'hip-hop', 'beat', 'synthwave'], jamendo: ['electronic', 'hiphop', 'edm', 'synthwave'] },
  { id: 'm-acoustic', ovq: 'acoustic', name: 'Acoustic & Folk', kind: 'music', shape: 'swell',
    terms: ['acoustic', 'guitar', 'folk', 'indie', 'ukulele'],
    tags: ['acoustic', 'guitar', 'folk', 'ukulele'], jamendo: ['acoustic', 'folk', 'indie', 'singer-songwriter'] },
];

const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

module.exports = { CATEGORIES, byId };
