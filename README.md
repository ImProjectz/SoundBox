# Soundbox

*A sound browser for video editors.*

A fast desktop sound browser that sits next to your editing software: DaVinci Resolve, Premiere Pro, Final Cut Pro, or any editor that accepts drag and drop. It searches your own sound folders and free online libraries in one place, and you drag results straight into your editor.

**Website and downloads: [improjectz.github.io/SoundBox](https://improjectz.github.io/SoundBox/)**

## Download

| | |
|---|---|
| **Mac with Apple Silicon** (M1 and newer, macOS 12+) | [Soundbox-mac-AppleSilicon.dmg](https://github.com/ImProjectz/SoundBox/releases/latest/download/Soundbox-mac-AppleSilicon.dmg) |
| **Mac with Intel** (macOS 12+) | [Soundbox-mac-Intel.dmg](https://github.com/ImProjectz/SoundBox/releases/latest/download/Soundbox-mac-Intel.dmg) |
| **Windows** (10 & 11, 64-bit) | [Soundbox-Windows-Setup.exe](https://github.com/ImProjectz/SoundBox/releases/latest/download/Soundbox-Windows-Setup.exe) |

Not sure which Mac you have? Apple menu → **About This Mac**: *Chip: Apple M…* is Apple Silicon, *Processor: Intel* is Intel.

Soundbox isn't signed with a paid certificate yet, so the first launch needs one confirmation:

- **Mac:** open Soundbox, click **Done** when macOS says it can't verify it, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Windows:** if Windows says it protected your PC, click **More info → Run anyway**.

Installed copies show an **Update to …** button in the top bar when a new version is out.

## Run from the source code

You need **Node.js 18+** ([nodejs.org](https://nodejs.org), the LTS version).

**Windows:** double-click **Start Soundbox (Windows).bat**. The first run sets everything up.

**macOS / Linux:**

```bash
cd ~/Documents/SoundBox
npm start
```

The first run installs everything automatically (about a minute, needs internet). After that, `npm start` opens the app straight away.

## Publishing a new version

1. Add a section for the new version to [`docs/changelog.md`](docs/changelog.md): one line per change, written for the people using Soundbox. It becomes the release notes on GitHub and appears under **What's new** on the website once the version is out.
2. On GitHub, open **Actions → Release → Run workflow**, type the new version number (like `1.1.1`) and click **Run workflow**. If the changelog has no section for that version, it stops straight away and says so.

 About 10 minutes later the Mac and Windows installers are on the [Releases page](https://github.com/ImProjectz/SoundBox/releases), the download links point to them, and installed copies offer the update.

To build an installer on your own computer instead: `npm run dist` (it lands in `dist/`).

## Website

The website lives in [`docs/`](docs) and is published by GitHub Pages. Its *What's new* section comes from [`docs/changelog.md`](docs/changelog.md). Its category tiles use `docs/tile-art.js`, a copy of `renderer/tile-art.js`: copy it over again when the drawings change (`cp renderer/tile-art.js docs/`).

## Updates

If you installed with `git clone` (see below), `npm start` checks GitHub for a newer version every time it starts and updates itself, so there's nothing to download. Your folders, favorites and keys are stored separately and aren't touched.

First-time install on a Mac:

```bash
cd ~/Documents
git clone https://github.com/ImProjectz/SoundBox.git
cd SoundBox
npm start
```

## If it doesn't open

`npm start` says what went wrong in the Terminal: an update that couldn't download (and why), or Soundbox closing right after it starts. In that last case it tries once more with graphics acceleration off. The app also keeps a log of startup problems and errors:

- macOS: `~/Library/Application Support/Soundbox/soundbox.log`
- Windows: `%APPDATA%\Soundbox\soundbox.log`

If updates are stuck, this gets the latest version without touching your folders, favorites or keys (run it in the Soundbox folder):

```bash
git stash
```

```bash
git pull --ff-only
```

```bash
npm start
```

## What it does

Soundbox has two browsers, **Audio** and **Visuals** (the coloured switch at the top left). Both work the same way and have the same pages in the sidebar:

- **Browse**: one search through your own folders and the free online libraries. Your own files come first and show while you type; the online results follow below them.
- **Favorites** and **Downloaded**: what you starred, and what you saved from online.
- **My folders**: everything in your own folders, with the folder list, tags, renaming and sorting.

**My folders: your own sounds**
- Click **＋** next to *Folders* to add as many folders as you like. Subfolders are indexed and shown as a tree.
- Search is instant across file names and folder names, here and in Browse:
  - `whoosh metal`: both words must match
  - `whoosh -reverse`: exclude a word
  - `<3s` / `>10` / `<1m`: filter by length
- Every sound shows its waveform in the list. Click it to play from that point, or drag to scrub. Waveforms are made once in the background and cached (WAVs are read directly; other formats are decoded one at a time).
- Each row shows sample rate, bit depth and channels. Files that aren't 48 kHz (the usual video timeline rate) are shown in amber, since your editor will resample them.
- Categories are colour-coded with Resolve's clip colours (teal whooshes, orange impacts, yellow risers…), shown as a coloured edge on each row.
- ★ favorites, sort by name, length or date. The index refreshes on every launch, or with **↻**.
- **Rename** a sound (right-click → Rename, or `F2`): the file itself is renamed, its extension stays, and its favorite, tags and licence file come along. **Tags** (right-click → Edit tags, or `T`) are your own labels, kept by Soundbox without changing the audio files: they show on the row, are found by the search box, and get their own **Tags** list in the sidebar. The folder icon at the right of each row shows the file in Finder / File Explorer.
- **Sound effects and music** are told apart automatically, and sorted into the same categories as the online libraries (22 for sound effects, 9 for music). Soundbox looks at the folder a file is in (a folder called *Music*, *Songs* or *Tracks* means music; *SFX*, *Foley* or *Ambience* means sound effects), the file name (*120bpm*, *Full Mix*, *Instrumental* mean music) and the genre tag inside the file. Files from pro libraries named with **UCS** codes (*DSGNBram_…*, *AMBUrbn_…*, the Universal Category System) are filed exactly. Use **SFX / Music / All** at the top to filter, or pick a category in the sidebar. Click *Find more … online* in the status bar to jump to the same category online.

**Browse: your sounds and free ones online**

Type what you need, or click a **category** (whooshes, impacts, risers, drops, transitions, braams, pads & drones, stingers, glitch, UI, ambience, nature, animals, foley, human & voices, crowd, vehicles, weapons, explosions, sci-fi & magic, tech, comedy & memes, plus nine music moods from cinematic and dark to lo-fi and rock). You can preview every result straight away and save it with one click. Type in the search box to narrow a category down (e.g. *metal* inside Impacts). Up to six of your own sounds are listed above the online ones, with **Show all** for the rest. Go to another page and back to **Browse**, and your search is still there; click **Browse** once more for the start page.

With a free Freesound key, categories search Freesound's tags and show the most-downloaded sounds first. Without one, Freesound's sounds come through Openverse.

| Source | Key | What you get |
|---|---|---|
| **Wikimedia Commons** | none | Recordings from Wikipedia's media library, reached through Openverse. Openverse also stands in for Freesound and Jamendo until you add their keys (the sources menu marks them *via Openverse*), so each library is searched once |
| **Freesound** | free API key ([apply here](https://freesound.org/apiv2/apply)) | 600k+ sound effects (downloads are the HQ MP3 previews; originals need a Freesound login on the website) |
| **Jamendo** | free client ID ([devportal.jamendo.com](https://devportal.jamendo.com)) | Creative-Commons music |
| **Internet Archive** | none | Field recordings, sound effects and music (only items with a Creative Commons or public-domain licence) |
| **NASA** | none | Public-domain mission audio: launches, radio chatter, space recordings |
| **Europeana** | free API key ([pro.europeana.eu/page/get-api](https://pro.europeana.eu/page/get-api)) | Cultural-heritage sound archives; only openly licensed items |
| **xeno-canto** | free API key (on your [xeno-canto account](https://xeno-canto.org/account) page) | Wildlife recordings, mostly birds. Most are **non-commercial** (CC BY-NC-SA) |

Paste keys in **Settings** (gear icon). Next to each source, Settings shows whether it's connected, or why a key isn't accepted. By default Browse searches **All sources**: your own folders and every source you have a working key for, plus Openverse, with duplicates removed. Use the **sources dropdown** next to the search box to pick one, several or all sources; your choice is remembered. Every result shows its license:
green = CC0 / public domain (use freely), blue = credit the author, amber = **non-commercial** or no-derivatives.
Turn on **Commercial-safe** in the filter row to hide NC results.

### Filters

A row of filters sits above the results in Browse. They work on your own sounds too, as far as the file tells:

| Filter | Shown for | How exact |
|---|---|---|
| **Mood**, **Genre** | music | Jamendo tags; search words for the other libraries |
| **Vocals** (instrumental only / with vocals) | music | exact on Jamendo; judged from titles and tags elsewhere |
| **Tempo** (slow / medium / fast) | music | Jamendo only; other results are left as they are |
| **Length** | everything | exact on Freesound and Openverse; checked on every result (unknown lengths stay) |
| **Sort** (best match, most popular, newest, shortest, longest) | everything | popular / newest by each library; shortest / longest across all of them |
| **Commercial-safe** | everything | hides licences that forbid commercial use |

Changing a filter reloads the results straight away. Music filters are only used while you look at music.

**Save** downloads into your *Soundbox Downloads* folder (click **✓ Saved** to show the file in Finder, or the folder icon next to *Downloaded* to open the folder), sorted by source. Each file gets a `.license.txt` with the attribution, and a running `CREDITS.txt` collects everything you used, ready to paste into a video description.

## Getting sounds into your editor

Pick your editor with the button next to **Drag** at the bottom right. Editors installed on your computer show their own icon. **Drag & drop works with every editor** (also ones not in the list, like Media Composer or CapCut): drag any row, several selected rows, or the **Drag** chip onto the timeline or into a bin. Online results download first: drag, wait for "Saved", drag again.

| Editor | Import button | At Playhead | One-time setup |
|---|---|---|---|
| **DaVinci Resolve** | Import into the Media Pool (bin *Soundbox*) | ✓ first free audio track; adds one if all are busy | **Studio only**: Preferences → System → General → External scripting using: **Local**, and Python 3 (`python3` on macOS, `python` on Windows) |
| **Premiere Pro** | Import (bin *Soundbox*) | ✓ first free audio track | Settings → **Install Premiere panel**, restart Premiere, open **Window → Extensions → Soundbox** and keep it open (it can be tucked away) |
| **Final Cut Pro** (macOS) | Import (event *Soundbox*, with the Effects or Music role) | ✗ drag onto the timeline instead | none: Final Cut asks which library to use |

The bin / event name can be changed in Settings. Resolve's free version doesn't allow external scripts (Blackmagic's restriction), so use drag & drop there.

The player shows the whole sound as one waveform (left and right merged), with the position at the top left and the length at the top right, in minutes, seconds and milliseconds (*0:02.135*, *0:30.000*), plus left/right level meters. Underneath, in the bottom corners, the same as timecode at your timeline's frame rate (23.976 to 60 fps, including 29.97 and 59.94 drop-frame). Turn it off or pick the frame rate in Settings → Editing software.

Tip: turn on **Keep window on top** in Settings → General to float the browser over your editor.

**Settings → Credits** explains how to credit the sounds you use, per library, with links to support each one.

In **Settings → General** you can also have Soundbox follow your computer's light / dark mode, open on My folders or on Visuals, watch your folders for new sounds, choose how saved sounds are sorted and named, and export or import your settings (API keys and shortcuts included) to set up another computer.

**Visuals: overlays, effects & footage**
- The coloured switch at the top left takes you there, or `Ctrl/⌘+3`; the same key takes you back to where you were in Audio.
- Pick an effect (light leaks, film grain, glitch & VHS, smoke, fire, particles, weather, confetti, transitions, green screen, countdowns, backgrounds, space, stickers & emoji, GIFs & memes) or type a search. Hover to play a clip, click it for a bigger preview and its details, **Save** it and drag it onto your timeline.
- Overlays and footage come from **Internet Archive** and **NASA** (no key) and **Pixabay** (free key: log in at [pixabay.com/api/docs](https://pixabay.com/api/docs/) and paste the key in Settings → Sources & keys). An item with several clips shows as a pack you can open.
- **Stickers & emoji** has Google's animated [Noto emoji](https://googlefonts.github.io/noto-emoji-animation/) (CC BY 4.0, over 600 of them, found by name or meaning) and, with a Pixabay key, pictures cut out of their background. **GIFs & memes** searches the moving GIFs on Wikimedia Commons. Requests to Wikimedia name the app and this GitHub page, as Wikimedia asks of every app; nothing about you is added.
- **Your own GIFs and stickers**: drop them anywhere in the visuals browser (GIF, animated WebP, PNG or AVIF). Soundbox makes them into ProRes 4444 clips with their transparency, in *Soundbox Visuals/My GIFs*. For GIFs that are already in your folders it does that when you press **Import** or **Playhead**. Under *Length in your editor* you choose how often the loop repeats.
- **Make your own**: film grain, dust & scratches, light leaks, film burn, VHS, glitch, TV static, bokeh, floating dust, snow and rain. Set the look with a live preview, pick a size (Full HD, 4K, vertical, square), frame rate and length, then **Create file**, **Import** or **Playhead**. The files (H.264 MP4) are made on your computer, go into *My overlays* in your visuals folder and loop without a jump; **Change its settings…** under a finished one takes you back to how you made it. Film grain is *on grey*: blend it with **Overlay** (Playhead does that for you).
- Add folders with your own overlays, clips and images in **My folders**; they're sorted by effect from their file and folder names, and shown above the online results. Rename a clip (`F2`), give it tags (`T`) or another category (right-click), and sort by name, date, length or file size, as you do with sounds.
- **Import** and **Playhead** send the clip straight to DaVinci Resolve Studio or Premiere Pro (Final Cut Pro: Import), saving it first. Playhead puts it on a video track above your footage, without its sound. Clips *on black* are blended with **Screen** for you; you can switch that off under the clip.
- Dragging a clip *on black* yourself: set its blend mode to **Screen** in your editor. *Green screen*: use its keyer. *Transparent*: put it on a track above your footage.
- Saved clips go into their own folder, *Soundbox Visuals* in your Documents (change it in **Settings → General**), sorted and named the way you chose for sounds, with a licence file each and their own `CREDITS.txt`.

## Keyboard

These are the defaults. Change any of them in **Settings → Shortcuts**, along with how far the arrow keys move through a sound and how much `-` / `=` change the volume.

| Key | Action |
|---|---|
| `/` or `Ctrl/⌘+F` | Search |
| `↑ ↓` (Shift to extend) | Browse (auto-plays) |
| `Space` / `Enter` (or ⏮ left of the waveform) | Play-pause / play from the start |
| `⌘\` / `Ctrl+\` | Collapse the sidebar to icons, or expand it |
| `F2` | Rename the selected sound or clip (the file itself; favorites and tags follow) |
| `T` | Edit its tags (with several sounds selected: add tags to all) |
| `Backspace` in an empty search box | Remove the category you're browsing |
| Click the playing sound | Pause / resume |
| Drag in a waveform (in a row or at the bottom) | Scrub (you hear the sound under the cursor) |
| Click in a waveform (in a row or at the bottom) | Play from that point |
| ▶ next to a row's waveform | Play that sound (on the sound that's playing it shows ⏮: back to the start) |
| Right-click a sound | Show in Finder, play, favorite, save, copy attribution, send to your editor |
| `← →` (Shift = 5 s) | Back / forward 1 s (both steps can be changed) |
| `-` · `=` | Volume down · up |
| `F` · `L` · `D` | Favorite · Loop · Download |
| `I` · `P` | Import to media pool · Place at playhead |
| `Ctrl/⌘+1 / 2 / 3` | My folders / Browse / switch between Audio and Visuals |
| `?` | Show all keyboard shortcuts |

## Files

- `src/main.js`: window, folder indexing, downloads, drag-out, Resolve bridge launcher
- `src/online.js`: Openverse / Freesound / Jamendo search, license parsing
- `src/categories.js`: the category list (edit it to add your own)
- `renderer/classify.js`: decides music vs sound effect and the categories of each file (includes the UCS code table)
- `renderer/`: the UI
- `resolve/resolve_bridge.py`: talks to Resolve's scripting API
- `src/hosts.js`: the supported editors, detection, Final Cut Pro import (FCPXML) and the Premiere Pro connection
- `hosts/premiere-panel/`: the Soundbox panel that runs inside Premiere Pro

Settings and the index live in the app's user-data folder (`~/Library/Application Support/Soundbox` on macOS, `%APPDATA%\Soundbox` on Windows).
