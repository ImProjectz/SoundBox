// Editing-focused sound categories, used for your own files (matched against file and
// folder names, see renderer/classify.js) and for the online libraries (turned into searches).
//
//   kind    'sfx' or 'music': a file is only ever filed under categories of its own kind
//   terms   words matched in file and folder names (whole words; plurals match too),
//           and in the titles and tags of online results
//   ovq     the search phrase used on Openverse (its "either word" operator is unreliable)
//   tags    Freesound tags (any of them must be on the sound)
//   maxDur  Freesound duration cap in seconds, keeps e.g. "impacts" short
//   short   ask Openverse for clips under 30 s
//   jamendo Jamendo tags, for music categories

const CATEGORIES = [
  // ---------- sound effects: designed / editing ----------
  { id: 'whoosh', ovq: 'whoosh', name: 'Whooshes & Swishes', kind: 'sfx', short: true, maxDur: 8,
    terms: ['whoosh', 'swoosh', 'swish', 'woosh', 'swipe', 'swoop', 'whsh', 'swsh', 'zip by', 'fly by', 'flyby'],
    tags: ['whoosh', 'swoosh', 'swish', 'woosh', 'swipe'] },
  { id: 'impact', ovq: 'impact', name: 'Impacts & Hits', kind: 'sfx', short: true, maxDur: 10,
    terms: ['impact', 'impt', 'hit', 'boom', 'slam', 'thud', 'punch', 'smash', 'thump', 'bang', 'knock', 'body fall', 'bodyfall'],
    tags: ['impact', 'hit', 'boom', 'thud', 'slam'] },
  { id: 'riser', ovq: 'riser', name: 'Risers & Build-ups', kind: 'sfx', maxDur: 40,
    terms: ['riser', 'risr', 'rise', 'uplifter', 'build up', 'buildup', 'rising', 'crescendo'],
    tags: ['riser', 'uplifter', 'rise', 'buildup', 'build-up', 'tension'] },
  { id: 'drop', ovq: 'sub drop', name: 'Drops & Downlifters', kind: 'sfx', short: true, maxDur: 15,
    terms: ['downlifter', 'sub drop', 'subdrop', 'bass drop', 'bass dive', 'downer', 'down sweep', 'power down', '808'],
    tags: ['downlifter', 'subdrop', 'sub-drop', 'bass-drop', 'power-down'] },
  { id: 'transition', ovq: 'transition', name: 'Transitions & Sweeps', kind: 'sfx', short: true, maxDur: 15,
    terms: ['transition', 'sweep', 'swell', 'reverse', 'reversed', 'rewind', 'tape stop', 'morph'],
    tags: ['transition', 'sweep', 'swell', 'reverse', 'tape-stop', 'rewind'] },
  { id: 'braam', ovq: 'braam', name: 'Braams & Cinematic', kind: 'sfx', maxDur: 30,
    terms: ['braam', 'brahm', 'bram', 'cinematic', 'trailer', 'epic hit', 'inception', 'brass hit'],
    tags: ['braam', 'cinematic', 'trailer', 'epic'] },
  { id: 'pad', ovq: 'ambient pad', name: 'Pads & Drones', kind: 'sfx',
    terms: ['pad', 'drone', 'drn', 'synth pad', 'ambient pad', 'texture', 'soundscape', 'tonal bed'],
    tags: ['pad', 'drone', 'synth-pad', 'texture'] },
  { id: 'sting', ovq: 'stinger', name: 'Stingers & Logos', kind: 'sfx', short: true, maxDur: 15,
    terms: ['stinger', 'sting', 'stng', 'logo', 'ident', 'jingle', 'intro', 'outro', 'reveal'],
    tags: ['stinger', 'logo', 'jingle', 'sting', 'intro'] },
  { id: 'glitch', ovq: 'glitch', name: 'Glitch & Digital', kind: 'sfx', short: true, maxDur: 10,
    terms: ['glitch', 'stutter', 'bitcrush', 'bit crush', 'malfunction', 'static', 'distortion', 'granular', 'data corrupt'],
    tags: ['glitch', 'digital', 'stutter', 'data', 'static'] },
  { id: 'ui', ovq: 'ui click', name: 'UI, Clicks & Pops', kind: 'sfx', short: true, maxDur: 3,
    terms: ['ui', 'click', 'button', 'pop', 'notification', 'beep', 'blip', 'interface', 'tick', 'menu', 'confirm', 'alert', 'bubble'],
    tags: ['ui', 'click', 'button', 'interface', 'notification', 'pop', 'blip'] },

  // ---------- sound effects: real-world ----------
  { id: 'ambience', ovq: 'ambience', name: 'Ambience & Room Tone', kind: 'sfx',
    terms: ['ambience', 'ambiance', 'amb', 'atmo', 'atmos', 'room tone', 'roomtone', 'field recording', 'traffic', 'city', 'street', 'office', 'restaurant', 'cafe', 'market', 'interior', 'exterior'],
    tags: ['ambience', 'ambiance', 'room-tone', 'roomtone', 'field-recording', 'background'] },
  { id: 'nature', ovq: 'nature', name: 'Nature & Weather', kind: 'sfx',
    terms: ['nature', 'rain', 'wind', 'thunder', 'storm', 'water', 'waves', 'ocean', 'sea', 'forest', 'river', 'stream', 'creek', 'waterfall', 'fire', 'crackle', 'snow', 'hail', 'leaves', 'drip'],
    tags: ['rain', 'wind', 'thunder', 'water', 'nature', 'waves', 'fire'] },
  { id: 'animals', ovq: 'animal', name: 'Animals & Birds', kind: 'sfx',
    terms: ['animal', 'bird', 'birdsong', 'dog', 'bark', 'cat', 'meow', 'horse', 'cow', 'sheep', 'goat', 'pig', 'chicken', 'rooster', 'owl', 'crow', 'seagull', 'gull', 'insect', 'cricket', 'bee', 'fly', 'frog', 'wolf', 'lion', 'monkey', 'elephant'],
    tags: ['animal', 'dog', 'bird', 'birds', 'cat', 'insects'] },
  { id: 'foley', ovq: 'foley', name: 'Foley', kind: 'sfx', short: true,
    terms: ['foley', 'fol', 'footstep', 'footsteps', 'steps', 'walk', 'walking', 'cloth', 'clothes', 'jacket', 'rustle', 'zipper', 'door', 'drawer', 'keys', 'paper', 'page', 'book', 'bag', 'handling', 'grab', 'cup', 'chair', 'lock', 'latch', 'creak'],
    tags: ['foley', 'footsteps', 'cloth', 'door', 'paper', 'keys'] },
  { id: 'human', ovq: 'breathing', name: 'Human & Voices', kind: 'sfx', short: true, maxDur: 15,
    terms: ['human', 'breath', 'breathing', 'breathe', 'sigh', 'gasp', 'scream', 'yell', 'shout', 'grunt', 'effort', 'cough', 'sneeze', 'heartbeat', 'whisper', 'voice', 'vocal', 'cry', 'crying', 'baby', 'snore', 'gulp', 'swallow', 'kiss'],
    tags: ['breath', 'breathing', 'scream', 'voice', 'heartbeat', 'whisper', 'grunt'] },
  { id: 'crowd', ovq: 'crowd', name: 'Crowd & People', kind: 'sfx',
    terms: ['crowd', 'crwd', 'applause', 'clap', 'clapping', 'cheer', 'cheering', 'laugh', 'laughter', 'audience', 'walla', 'chatter', 'people', 'party', 'stadium'],
    tags: ['crowd', 'applause', 'cheering', 'laughter', 'walla', 'audience'] },
  { id: 'vehicles', ovq: 'car engine', name: 'Vehicles & Machines', kind: 'sfx',
    terms: ['vehicle', 'car', 'engine', 'truck', 'motorcycle', 'motorbike', 'bus', 'train', 'tram', 'subway', 'airplane', 'plane', 'aircraft', 'helicopter', 'jet', 'boat', 'ship', 'machine', 'motor', 'drill', 'chainsaw', 'brake', 'tire', 'tyre'],
    tags: ['car', 'engine', 'vehicle', 'train', 'airplane', 'machine'] },
  { id: 'weapons', ovq: 'gunshot', name: 'Weapons & Fights', kind: 'sfx', short: true, maxDur: 10,
    terms: ['weapon', 'gun', 'gunshot', 'gunfire', 'rifle', 'pistol', 'shotgun', 'bullet', 'ricochet', 'reload', 'sword', 'knife', 'blade', 'unsheath', 'fight', 'kick', 'arrow'],
    tags: ['gunshot', 'gun', 'weapon', 'sword', 'punch', 'fight'] },
  { id: 'explosion', ovq: 'explosion', name: 'Explosions & Debris', kind: 'sfx', short: true, maxDur: 20,
    terms: ['explosion', 'explode', 'expl', 'blast', 'detonation', 'grenade', 'bomb', 'debris', 'crash', 'shatter', 'break', 'destruction', 'collapse', 'firework', 'kaboom'],
    tags: ['explosion', 'blast', 'debris', 'crash', 'destruction'] },
  { id: 'scifi', ovq: 'sci-fi', name: 'Sci-fi & Magic', kind: 'sfx', short: true, maxDur: 15,
    terms: ['scifi', 'sci fi', 'laser', 'blaster', 'spaceship', 'space ship', 'robot', 'alien', 'futuristic', 'teleport', 'force field', 'forcefield', 'hologram', 'magic', 'spell', 'sparkle', 'shimmer', 'fairy', 'portal', 'power up', 'powerup'],
    tags: ['sci-fi', 'scifi', 'laser', 'robot', 'magic', 'spell', 'futuristic'] },
  { id: 'tech', ovq: 'camera shutter', name: 'Tech & Devices', kind: 'sfx', short: true, maxDur: 8,
    terms: ['tech', 'camera', 'shutter', 'typing', 'keyboard', 'mouse click', 'phone', 'vibration', 'printer', 'computer', 'hard drive', 'alarm', 'siren', 'clock', 'radio', 'tv', 'television', 'microphone', 'electric', 'electricity', 'buzz', 'hum'],
    tags: ['camera', 'shutter', 'typing', 'keyboard', 'phone'] },
  { id: 'meme', ovq: 'funny', name: 'Comedy & Memes', kind: 'sfx', short: true, maxDur: 10, // cartoon sounds and meme sounds, one category
    terms: ['meme', 'bruh', 'oof', 'airhorn', 'air horn', 'mlg', 'vine boom', 'vine', 'sad trombone', 'trombone', 'wah wah', 'record scratch', 'scratch',
      'fail', 'ding ding', 'reaction', 'troll', 'bonk', 'yeet', 'dun dun', 'dramatic', 'awkward', 'cricket chirp', 'emotional damage', 'sus',
      'cartoon', 'toon', 'boing', 'slide whistle', 'comedy', 'funny', 'squeak', 'honk', 'fart', 'toy', 'rimshot', 'rim shot', 'laugh track'],
    tags: ['meme', 'funny', 'cartoon', 'comedy', 'boing', 'airhorn', 'fail', 'sad-trombone', 'record-scratch'] },

  // ---------- music ----------
  { id: 'm-cinematic', ovq: 'cinematic', name: 'Cinematic & Epic', kind: 'music',
    terms: ['cinematic', 'epic', 'orchestral', 'orchestra', 'soundtrack', 'score', 'trailer', 'heroic', 'adventure', 'film score'],
    tags: ['cinematic', 'epic', 'orchestral', 'soundtrack'], jamendo: ['cinematic', 'epic', 'soundtrack', 'orchestral'] },
  { id: 'm-dark', ovq: 'suspense', name: 'Dark & Suspense', kind: 'music',
    terms: ['dark', 'suspense', 'suspenseful', 'tension', 'tense', 'thriller', 'horror', 'mystery', 'mysterious', 'ominous', 'creepy', 'sinister', 'noir', 'investigation'],
    tags: ['suspense', 'dark', 'horror', 'thriller', 'tension'], jamendo: ['suspense', 'dark', 'horror', 'thriller'] },
  { id: 'm-emotional', ovq: 'emotional piano', name: 'Emotional & Piano', kind: 'music',
    terms: ['emotional', 'sad', 'melancholic', 'melancholy', 'sentimental', 'touching', 'piano', 'nostalgic', 'romantic', 'tender', 'heartfelt'],
    tags: ['emotional', 'sad', 'piano', 'melancholic'], jamendo: ['emotional', 'sad', 'piano', 'romantic'] },
  { id: 'm-upbeat', ovq: 'upbeat', name: 'Upbeat & Corporate', kind: 'music',
    terms: ['upbeat', 'corporate', 'happy', 'motivational', 'uplifting', 'positive', 'energetic', 'inspiring', 'inspirational', 'fun', 'summer'],
    tags: ['upbeat', 'corporate', 'happy', 'uplifting'], jamendo: ['upbeat', 'corporate', 'happy', 'motivational'] },
  { id: 'm-chill', ovq: 'chill', name: 'Lo-fi & Chill', kind: 'music',
    terms: ['lofi', 'lo fi', 'chill', 'chillhop', 'chillout', 'relaxing', 'downtempo', 'jazzy', 'jazz'],
    tags: ['lofi', 'lo-fi', 'chill', 'chillhop', 'downtempo'], jamendo: ['lofi', 'chillout', 'chillhop', 'downtempo'] },
  { id: 'm-ambient', ovq: 'ambient', name: 'Ambient & Calm', kind: 'music',
    terms: ['ambient', 'calm', 'meditation', 'meditative', 'peaceful', 'relaxation', 'new age', 'minimal', 'atmospheric', 'dreamy'],
    tags: ['ambient', 'calm', 'meditation', 'relaxing'], jamendo: ['ambient', 'calm', 'relaxation', 'newage'] },
  { id: 'm-electronic', ovq: 'electronic', name: 'Electronic & Beats', kind: 'music',
    terms: ['electronic', 'electronica', 'edm', 'house', 'techno', 'synthwave', 'retrowave', 'synth', 'dubstep', 'drum and bass', 'dnb', 'trap', 'hip hop', 'hiphop', 'rap', 'beat', 'beats'],
    tags: ['electronic', 'edm', 'hip-hop', 'beat', 'synthwave'], jamendo: ['electronic', 'hiphop', 'edm', 'synthwave'] },
  { id: 'm-acoustic', ovq: 'acoustic', name: 'Acoustic & Folk', kind: 'music',
    terms: ['acoustic', 'guitar', 'folk', 'ukulele', 'country', 'singer songwriter', 'bluegrass'],
    tags: ['acoustic', 'guitar', 'folk', 'ukulele'], jamendo: ['acoustic', 'folk', 'singer-songwriter', 'country'] },
  { id: 'm-rock', ovq: 'rock', name: 'Rock & Pop', kind: 'music',
    terms: ['rock', 'pop', 'indie', 'punk', 'metal', 'alternative', 'funk', 'groove', 'blues', 'anthem'],
    tags: ['rock', 'pop', 'punk', 'funk'], jamendo: ['rock', 'pop', 'funk', 'indie'] },
];

const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

module.exports = { CATEGORIES, byId };
