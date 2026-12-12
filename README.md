# Soundbox

*A sound browser for video editors.*

A fast desktop sound browser that sits next to your editing software: DaVinci Resolve, Premiere Pro, Final Cut Pro, Media Composer, CapCut, VEGAS Pro or Lightworks. It searches your own sound folders and free online libraries in one place, and you drag results straight into your editor.

## Install & run

You need **Node.js 18+** ([nodejs.org](https://nodejs.org), the LTS version).

**Windows:** double-click **Start Soundbox (Windows).bat**. The first run sets everything up.

**macOS / Linux:**

```bash
cd ~/Documents/resolve-sound-browser
npm start
```

The first run installs everything automatically (about a minute, needs internet). After that, `npm start` opens the app straight away.

To build a normal double-click app (`.dmg` on macOS, installer on Windows, AppImage on Linux):

```bash
npm run dist
```

The result lands in `dist/`.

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

**Library tab: your folders**
- Click **＋** under *Folders* to add as many folders as you like. Subfolders are indexed and shown as a tree.
- Search is instant across file names and folder names:
  - `whoosh metal`: both words must match
  - `whoosh -reverse`: exclude a word
  - `<3s` / `>10` / `<1m`: filter by length
- Every sound shows its waveform in the list. Click it to play from that point, or drag to scrub. Waveforms are made once in the background and cached (WAVs are read directly; other formats are decoded one at a time).
- Each row shows sample rate, bit depth and channels. Files that aren't 48 kHz (the usual video timeline rate) are shown in amber, since your editor will resample them.
- Categories are colour-coded with Resolve's clip colours (teal whooshes, orange impacts, yellow risers…), shown as a coloured edge on each row.
- ★ favorites, sort by name, length or date. The index refreshes on every launch, or with **↻**.
- **Categories** (Whooshes, Impacts, Risers, Pads & Drones, UI, Foley…) group your sounds automatically by file and folder name. Click *Find more … online* in the status bar to jump to the same category online.

**Online tab: free sounds & music**

Open the Online tab and click a **category** (whooshes, impacts, risers, drops, transitions, braams, pads & drones, ambience, glitch, UI, stingers, foley, nature, crowd, cartoon, camera & tech, plus six music moods). You can preview every result straight away and save it with one click. Type in the search box to narrow a category down (e.g. *metal* inside Impacts).

With a free Freesound key, categories search Freesound's tags and show the most-downloaded sounds first. Without one, they use Openverse.

| Source | Key | What you get |
|---|---|---|
| **Openverse** | none | Searches Freesound, Jamendo, ccMixter and Wikimedia Commons in one go |
| **Freesound** | free API key ([apply here](https://freesound.org/apiv2/apply)) | 600k+ sound effects (downloads are the HQ MP3 previews; originals need a Freesound login on the website) |
| **Jamendo** | free client ID ([devportal.jamendo.com](https://devportal.jamendo.com)) | Creative-Commons music |
| **Internet Archive** | none | Field recordings, sound effects and music (only items with a Creative Commons or public-domain licence) |
| **NASA** | none | Public-domain mission audio: launches, radio chatter, space recordings |
| **Europeana** | free API key ([pro.europeana.eu/page/get-api](https://pro.europeana.eu/page/get-api)) | Cultural-heritage sound archives; only openly licensed items |
| **xeno-canto** | free API key (on your [xeno-canto account](https://xeno-canto.org/account) page) | Wildlife recordings, mostly birds. Most are **non-commercial** (CC BY-NC-SA) |

Paste keys in **Settings** (gear icon). Next to each source, Settings shows whether it's connected, or why a key isn't accepted. By default the Online tab searches **All sources**: every source you have a working key for, plus Openverse, mixed together with duplicates removed. Use the **sources dropdown** next to the search box to pick one, several or all sources; your choice is remembered. Every result shows its license:
green = CC0 / public domain (use freely), blue = credit the author, amber = **non-commercial** or no-derivatives.
Tick **Commercial-safe** to hide NC results.

**Save** downloads into your *Soundbox Downloads* folder (click **✓ Saved** to show the file in Finder, or the folder icon next to *Downloaded* to open the folder), sorted by source. Each file gets a `.license.txt` with the attribution, and a running `CREDITS.txt` collects everything you used, ready to paste into a video description.

## Getting sounds into your editor

Pick your editor with the button at the bottom left. Editors installed on your computer show their own icon. **Drag & drop works with every editor**: drag any row, several selected rows, or the **Drag to …** chip onto the timeline or into a bin. Online results download first: drag, wait for "Saved", drag again.

| Editor | Import button | At Playhead | One-time setup |
|---|---|---|---|
| **DaVinci Resolve** | Media Pool (bin *Soundbox*) | ✓ first free audio track; adds one if all are busy | **Studio only**: Preferences → System → General → External scripting using: **Local**, and Python 3 (`python3` on macOS, `python` on Windows) |
| **Premiere Pro** | Import (bin *Soundbox*) | ✓ first free audio track | Settings → **Install Premiere panel**, restart Premiere, open **Window → Extensions → Soundbox** and keep it open (it can be tucked away) |
| **Final Cut Pro** (macOS) | Import (event *Soundbox*, with the Effects or Music role) | ✗ drag onto the timeline instead | none: Final Cut asks which library to use |
| **Media Composer, CapCut, VEGAS Pro, Lightworks** | ✗ | ✗ | none: drag into a bin or onto the timeline |

The bin / event name can be changed in Settings. Resolve's free version doesn't allow external scripts (Blackmagic's restriction), so use drag & drop there.

The player shows timecode inside its waveform, plus left/right level meters. Set **Timecode frame rate** in Settings (23.976 to 60 fps, including 29.97 and 59.94 drop-frame) to match your timeline.

Tip: turn on **Keep window on top** in Settings to float the browser over your editor.

## Keyboard

| Key | Action |
|---|---|
| `/` or `Ctrl/⌘+F` | Search |
| `↑ ↓` (Shift to extend) | Browse (auto-plays) |
| `Space` / `Enter` (or ⏮ left of the waveform) | Play-pause / play from the start |
| `Backspace` in an empty search box | Remove the category you're browsing |
| Click the playing sound | Pause / resume |
| Drag in a waveform (in a row or at the bottom) | Scrub (you hear the sound under the cursor) |
| Click in a waveform (in a row or at the bottom) | Play from that point |
| ▶ next to a row's waveform | Play that sound (on the sound that's playing it shows ⏮: back to the start) |
| Right-click a sound | Show in Finder, play, favorite, save, copy attribution, send to your editor |
| `← →` (Shift = 5 s) | Scrub 1 s |
| `F` · `L` · `D` | Favorite · Loop · Download |
| `I` · `P` | Import to media pool · Place at playhead |
| `Ctrl/⌘+1 / 2` | Library / Online tab |
| `?` | Show all keyboard shortcuts |

## Files

- `src/main.js`: window, folder indexing, downloads, drag-out, Resolve bridge launcher
- `src/online.js`: Openverse / Freesound / Jamendo search, license parsing
- `src/categories.js`: the category list (edit it to add your own)
- `renderer/`: the UI
- `resolve/resolve_bridge.py`: talks to Resolve's scripting API
- `src/hosts.js`: the supported editors, detection, Final Cut Pro import (FCPXML) and the Premiere Pro connection
- `hosts/premiere-panel/`: the Soundbox panel that runs inside Premiere Pro

Settings and the index live in the app's user-data folder (`~/Library/Application Support/Soundbox` on macOS, `%APPDATA%\Soundbox` on Windows).
