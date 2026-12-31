# What's new in Soundbox

<!--
  Add a section for each new version BEFORE publishing it (Actions → Release → Run workflow).
  The release on GitHub and the "What's new" part of the website both use it.
  The website only shows versions that have actually been released.

  Format:
    ## 1.2.0
    ### New            (optional subheadings: New, Better, Fixed…)
    - One line per change, written for the people using Soundbox.
-->

## 1.3.0

- **New: a visuals browser, for overlays, effects and footage.** The coloured switch at the top left takes you from *Audio* to *Visuals* and back to where you were. Browse 15 kinds of effects, from light leaks, film grain and glitches to smoke, green screens, countdowns, stickers and GIFs. Hover over a clip and it plays right away (the ones near your mouse are made ready in the background), click it for a bigger preview, save it and drag it onto your timeline.
- **One search for everything, and no more tabs.** *Library* and *Online* are now one browser: type a word and your own sounds show up right away, with the free online ones below them. *Browse*, *Favorites*, *Downloaded* and *My folders* sit at the top of the sidebar, the same in Audio and Visuals. Go to another page and back to *Browse*, and your search is still there.
- **My folders** is what the Library was: your folder list, tags, renaming and sorting, there when you want it and out of the way when you don't. `Ctrl/⌘+1` takes you straight there, `Ctrl/⌘+2` to Browse, and `Ctrl/⌘+3` switches between Audio and Visuals. Prefer to start there? Choose it under *Open Soundbox on* in Settings → General.
- **Visuals have their own download folder.** Saved clips and overlays you make go to *Soundbox Visuals*, apart from your sounds, with their own `CREDITS.txt`. Choose both folders in Settings → General.
- **Straight onto your timeline.** *Playhead* saves a clip and places it at the playhead in DaVinci Resolve Studio or Premiere Pro, on a video track above your footage and without its sound. Overlays on black are set to *Screen* right away, so the black is gone. *Import* puts a clip in your bin, or in an event in Final Cut Pro. If you use Premiere, restart it once: its Soundbox panel updates itself.
- **Make your own overlays.** Film grain, dust & scratches, light leaks, film burns, VHS, glitch, TV static, bokeh, floating dust, snow and rain, made on your computer. Set the look with a live preview, press *New variation* for another one, and choose Full HD, 4K, vertical or square, your frame rate and a length. They loop without a jump (a film burn is a one-off, for hiding a cut), and they're yours: no licence, no credit. *Playhead* makes the file and puts it on your timeline in one go, with the right blend mode.
- **Bring the ones you have.** Add your folders in the visuals browser and your clips show up above the online ones, sorted by effect. Rename them, tag them or pick another category, as you do with sounds. Soundbox reads their size, length, frame rate and format, and marks transparent ones (ProRes 4444, PNG and more).
- **GIFs, stickers and memes, straight onto your timeline.** Drop a GIF, an animated WebP or PNG anywhere in the visuals browser and Soundbox makes it a clip your editor opens (ProRes 4444), see-through parts included. It keeps the GIF's own timing at your timeline's frame rate, and repeats it as often as you like: one loop, or about 5, 10 or 30 seconds. GIFs in your own folders work too: *Import* and *Playhead* make the clip for you. Nothing extra to install.
- **More than 600 animated emoji.** Google's Noto emoji, transparent and ready to place, found by what they mean: try *lol*, *party* or *good luck*. They ask for a credit, which Soundbox writes down for you. With a Pixabay key you also get stickers and pictures cut out of their background.
- **GIFs you may use.** *GIFs & memes* searches Wikimedia Commons, where every file says who made it and what its licence is. Your own GIFs are marked *Licence: not known*, because a meme from the internet usually belongs to someone, and *Commercial-safe* leaves them out of your search results.
- **See what a clip is on.** Clips are marked *On black*, *Green screen* or *Transparent*, with a tip on how to use each in your editor. You can filter on that, and on length, quality (Full HD, 4K), landscape or vertical, and Commercial-safe.
- **Free libraries you may keep clips from:** Internet Archive, NASA, Wikimedia Commons and Google's animated emoji work straight away. Add a free Pixabay key in Settings → Sources & keys for far more choice. Every clip shows its licence and what it asks of you, and saved clips are added to your `CREDITS.txt`.
- **No more double results.** When the Soundbox downloads folder sat inside one of your own folders, every downloaded sound was listed twice, once for each folder. Each sound now shows up once, and *Downloaded* still lists what you saved.

## 1.2.3

- **Soundbox no longer fills up your disk.** Online previews you listened to were kept in a cache with no limit, which could grow to well over 100 GB. It now stays under 300 MB, and anything bigger is cleared the first time you open this version. Settings → General → *Storage* shows how much it uses, with a button to clear it.
- **Update from inside Soundbox.** When a new version is out, click *Update to …* in the top bar: Soundbox downloads it (you see how far it is), installs it and opens the new version. Your library, favorites and settings stay as they are. If Soundbox can't update itself where it is, for example when it runs straight from the disk image instead of Applications, the installer opens in your browser as before.

- **Saved sounds go into a folder per category** to start with (Settings → General → *Sort them into*), and the example of your download folder now looks like a real folder tree, with folder and file icons.
- **Naming saved files is easier.** New names start as *Title - Creator - Library*. A long name wraps onto the next line instead of making the Settings window wider, each tag can only be added once (it greys out while it's in the name), and *Between tags* has its own line.

## 1.2.2

- **Name saved sounds your way** (Settings → General): type the name and click tags to add the title, creator, library, category, licence, length, date or the library's number. An example shows the result as you type, and a tag with nothing in it doesn't leave stray dashes behind.
- **Interface size** (Settings → General): make text, icons and buttons bigger, from 90% up to 160%. You see the change straight away.
- **More choices in Settings → General:** *Appearance* can follow your computer's light or dark mode; choose whether Soundbox opens on the Library or Online tab; Soundbox can **watch your folders** so new sounds show up by themselves; and saved sounds can go into a folder per library, per category or one folder.
- **Commercial-safe can be on from the start** (Settings → Sources & keys).
- **Export and import your settings**, API keys, shortcuts and online favorites, to set up another computer in one go.
- **Settings has tabs:** General, Sources & keys, Editors, Shortcuts and Credits. Cancel and Save stay at the bottom while you scroll.
- **Change any keyboard shortcut** in Settings → Shortcuts: click it and press the new key. Soundbox tells you when a key is already taken, and *Reset all* brings the defaults back. You can also set how far the arrow keys move through a sound (1 s and 5 s to start with), and there are new **Volume down / up** keys (`-` and `=`).
- **A guide to crediting sounds** (Settings → Credits, or ⋯ → How to credit sounds): what each licence asks, what a good credit line looks like, and each library's own rules, with links to donate to the ones that accept donations.
- **Online favorites show up in your Library.** Sounds you star on the Online tab are listed under *Favorites* in the Library, with a download button where the folder button usually is. Download one and it becomes an ordinary library file that stays a favorite.
- **Filter your favorites** in the Library: by where they are (on this computer or online), by category, by length and by your own tags.
- **Menus close when you click anywhere else.** The sources menu, the filters, the editor menu and ⋯ now close as soon as you click outside them, and they open and close with a short, smooth animation.
- **Tags in the name builder don't run together.** Click a tag and Soundbox puts a separator between it and the text next to it: ` - ` to start with, or pick another under *Between tags*.
- **See your download folder before you save** (Settings → General): an example shows how *Sort them into* arranges your saved sounds, per library, per category or all in one folder, with the names your naming pattern makes.
- **Try Soundbox on the website** before you download it: the home page runs the real app from the latest release. Its Online tab searches the same free libraries as the app; demo sounds stand in for your own folders.
- **Much smaller downloads.** Macs now get their own download per chip, Apple Silicon (103 MB) or Intel (110 MB), instead of one 192 MB file for both. The website picks the right one when your browser can tell, and the *Update* button downloads the right one straight away. Windows is smaller too (84 MB), and Soundbox no longer carries interface translations for 50+ languages it doesn't use.

## 1.2.1

- **Filters above the online results.** For music: **Mood**, **Genre**, **Vocals** (instrumental only or with vocals) and **Tempo**; for everything: **Length**, **Sort** (most popular, newest, shortest or longest first) and **Commercial-safe**, which moved here from the top bar. Results reload as soon as you change one. Jamendo applies vocals and tempo exactly; the other libraries use what they support, and Soundbox checks the rest on the results.
- **New category tiles on the Online tab.** Each one now shows its sound the way a spectrogram does: whooshes as a swelling arc, hits as a bright flash that rings out, voices as stacked overtones, piano as notes that fade. Time runs left to right, pitch goes up. In dark mode they glow like a screen; in light mode they are drawn in ink on white.
- **Change a sound's category in your Library:** right-click it (or several selected sounds) and pick one under *Category*. Your choice wins over the automatic sorting and is kept by Soundbox (the file itself isn't changed). *Automatic* puts it back.
- **All sound effects and All music now show results** on the Online tab: a broad browse of each kind, instead of the category start page.
- **A home button** (the house icon next to Online) takes you back to the category start page from anywhere.
- The Online start page is tidier: a shorter title, and the **Sound effects** and **Music** sections stand out with their own icon and a count.
- **Changing sources reloads the results right away.** The old results clear at once and the new search starts as soon as you stop ticking, or straight away when you close the menu.
- **The sources menu lists the libraries themselves:** Freesound, Jamendo, Wikimedia Commons, Internet Archive, NASA, Europeana and xeno-canto. Openverse now works behind the scenes: it brings Wikimedia Commons, and Freesound and Jamendo until you add their keys (marked *via Openverse*). Each library is searched once, so nothing shows up twice.
- **Comedy & Cartoon and Memes & Reactions are now one category: Comedy & Memes.** Boings, slide whistles and laugh tracks sit together with airhorns, sad trombones and "bruh".
- **The sidebar slides when you collapse or expand it** with its button (with ⌘\ / Ctrl+\ it still switches at once), and **switching between light and dark mode crossfades** instead of flashing.
- **Small, quick animations where they help.** Menus and popovers grow out of the button that opened them. Settings fades in. Confirmations rise into view. Buttons press in. A star pops when you favorite with the mouse, and the tick draws itself when a sound is saved. Anything you do from the keyboard stays instant, and nothing moves when your system is set to reduce motion.
- On Mac, you can drag the window by the Soundbox logo and the empty middle of the top bar.

## 1.2.0

### New
- **Memes & Reactions:** a new category for airhorns, sad trombones, record scratches, "bruh" and other meme sounds, from Freesound, Openverse and Internet Archive. Every result shows its licence, and **Commercial-safe** hides the ones you can't use in paid work. Your own files with meme names (like *Vine Boom.mp3*) are sorted into it too.

### Better
- **On Mac, one bar at the top:** the separate title bar is gone; the window buttons sit in Soundbox's own top bar, next to the logo.
- **Illustrated category tiles** on the Online tab: each category shows its subject in its colour, with the shape of its sound drawn underneath (an impact's spike, a riser's crescendo, the tick of footsteps).
- **Settings close when you click outside them** (or press Esc). If you changed something, or typed an API key, Soundbox asks first: keep editing, discard, or save.
- **Resize the sidebar** by dragging its right edge (double-click the edge to reset). Drag it almost shut to collapse it to icons.
- **All sound effects** and **All music** stand out a little more in the sidebar, above their categories.
- **Collapse the sidebar** to a strip of icons with the button at the top left (or `⌘\` / `Ctrl+\`), to give the list more room. Hovering an icon shows its name, colour and count straight away, and the label follows along as you scroll the icons. Soundbox remembers it.
- **Timecode is back** in the player's bottom corners, at your timeline's frame rate. Turn it off or change the frame rate in Settings → Editing software. The length now also shows at the top right of the waveform.
- **Dragging on a waveform plays** from where you let go.
- The Online tab's licence column is narrower: licence and source are stacked.
- A normal pointer over waveforms, instead of the crosshair.
- Every button at the bottom right explains on hover what it does for your editor (where Import puts sounds, which track Playhead uses). The drag button now just says **Drag**.
- In narrower windows, **Drag, Import and Playhead** become icons instead of text, so **Import** no longer disappears below 1400 pixels.
- **A tidier player in narrow windows:** the sound's name sits above a wider, shorter waveform, and autoplay and loop stack. Both buttons now say on hover what they do and whether they're on.
- Everything fits in small windows: the bottom and top bars and the list tighten up instead of running off the edge, and the player's timecodes no longer overlap.

## 1.1.0

### New
- **Sound effects and music, sorted for you.** Your library now tells music from sound effects (by folder, file name and genre tag) and sorts both into the same categories as the Online tab.
- **Pro library names understood.** Files named with UCS codes (`DSGNBram_…`, `AMBUrbn_…`), as used by most professional sound libraries, go straight into the right category.
- **9 new categories:** Animals & Birds, Human & Voices, Vehicles & Machines, Weapons & Fights, Explosions & Debris, Sci-fi & Magic, and for music Dark & Suspense, Emotional & Piano and Rock & Pop. A **Hide empty** switch hides the ones you don't have sounds for.
- **Rename and tag your sounds.** Press `F2` to rename a file (its favorite and tags come along) and `T` to add your own tags, which you can search and browse in the sidebar.
- **Show in Finder / Explorer** with the folder button at the end of every library row.
- **Favorites for online sounds**, with their own list in the Online sidebar.

### Better
- **Online sounds start right away**, even after clicking through long recordings (before, the sixth long sound in a row could take 30 seconds).
- The player shows the time in minutes, seconds and milliseconds, and the waveform as one full-height shape.
- The length of each sound now sits right before its waveform.
- Each row's play button shows ⏮ once a sound is under way; both always play from the start.

### Fixed
- Results no longer show up underneath the categories after you clear the search box.

## 1.0.1

- The Mac download is now signed, so it opens on Apple Silicon Macs (after the one-time **Open Anyway** in System Settings → Privacy & Security).

## 1.0.0

- First release: browse your own sound folders and seven free online libraries in one place, preview every sound with a waveform, and drag it into your editor.
- Works with DaVinci Resolve, Premiere Pro (through a small panel) and Final Cut Pro, and with any editor by drag & drop.
