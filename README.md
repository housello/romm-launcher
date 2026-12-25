# RomM Launcher

A lightweight Windows client for a [RomM](https://github.com/rommapp/romm) server that
browses your library live and launches games in **your own locally installed emulators**.

Unlike the Playnite plugin, nothing is synced: the library is read from the RomM API
page by page as you scroll, so it opens in a couple of seconds whatever the size of
the collection. The only things stored locally are:

- `launcher-config.json`: server, emulators, platform mapping (no secrets)
- `credentials.dat`: the password / token, encrypted with Windows' data protection (not readable text)
- `installed.json`: the games you downloaded
- `last-versions.json`: the version of each game you played last
- `arcade-index.json`: what MAME's machine list says about each arcade set, for the arcade filters (only once you read it)
- `image-cache/`: cover art, so revisits are instant
- the downloaded games themselves (default `roms\<platform>\` next to the exe, configurable per platform)

## Install and update

Download `RomM-Launcher-x.y.z.zip` from the releases, unzip `RomM-Launcher.exe` into a folder of
its own and start it. To update, overwrite `RomM-Launcher.exe` with the new one: everything else
stays.

## Where the data lives

By default everything lives next to the exe, in a **`RomM Launcher Data`** folder: settings, the
encrypted login, the list of downloaded games, save-sync records and caches. Nothing is written
to AppData. Paths can be relative to the exe's folder, and the defaults are:

```
RomM-Launcher.exe
RomM Launcher Data\     settings, login, caches
roms\<platform>\...     downloaded games
saves\...               synced saves
```

Emulators, per-platform download folders and the save folder can be relative too (e.g.
`emulators\RetroArch\retroarch.exe`); **Browse…** stores a relative path automatically when you pick
something inside the launcher's folder. Downloaded games are recorded relative to it, so the folder
keeps working when it moves or the drive letter changes.

**Settings → Storage → Launcher data** moves it to `%APPDATA%\romm-launcher` instead (an
`appdata` file next to the exe records the choice), or back. The settings, downloaded-games list
and save-sync records are copied over with their paths adjusted, and the launcher restarts.

The login is never copied: it is encrypted per Windows user and data folder, so it is entered once
more after a move. For the same reason, on another PC or Windows account the launcher asks for the
password again; everything else carries over. Before 0.1.5 the data stayed in AppData unless a
`portable` file was next to the exe; the first start of 0.1.5 copies it next to the exe.

## Run

```powershell
npm install
npm run dev
```

Build `release/RomM-Launcher.exe` with `npm run package`. `npm run release` also zips it as
`release/RomM-Launcher-<version>.zip`.

## Setup

1. **Settings → Server**: URL, username/password (HTTP Basic) or a RomM client/API token. *Save & test.*
   The RomM account the launcher signs in with is shown at the right of the menu bar.
2. **Settings → Emulators**: add one from a preset (RetroArch, Dolphin, PCSX2, DuckStation, PPSSPP,
   RPCS3, Cemu, Ryujinx, Azahar, melonDS, mGBA, Flycast, Ymir, xemu, xbased, Xenia, MAME, DOSBox, Custom),
   or click **Detect RetroArch**. Adding a preset automatically maps it to the platforms it
   usually runs (only those with no emulator yet).
3. **Settings → Platforms**: choose the emulator per platform, the libretro core
   (for RetroArch; ★ marks the suggested one), and if needed per-platform arguments and a
   download folder. The filter box and "only platforms without an emulator" help with long lists.

### Downloading emulators

In **Settings → Emulators**, **+ Add emulator** asks, for the emulators the launcher can fetch,
whether to **download** it or to **use one already on this PC** (pick its executable). Those it
can download, from their official releases: RetroArch, Dolphin, PCSX2, DuckStation, PPSSPP,
RPCS3, shadPS4, Vita3K, Cemu, Ryujinx (Ryubing), Azahar, melonDS, DeSmuME, mGBA, SameBoy, SkyEmu,
Gearboy, gopher64, Snes9x, bsnes, Mesen, ares, BizHawk, Gearsystem, Geargrafx, Stella, openMSX,
Flycast, Ymir, xemu, xbased, Xenia Canary, MAME, Supermodel, FinalBurn Neo, DOSBox Staging and DOSBox-X.

**Nightly and preview builds** are listed as separate emulators, right after the stable one, and
install into their own folder (`emulators\retroarch-nightly\`…), so both can be used side by side:
RetroArch (Nightly, from the libretro buildbot), Dolphin (Development), PCSX2 (Nightly),
DuckStation (Preview), shadPS4 (Nightly), Ryujinx/Ryubing (Canary), Azahar (Pre-release),
bsnes (Nightly), xemu (Nightly) and Ymir (Nightly). Each updates on its own channel. **Download cores** works for
either RetroArch and puts the cores in that RetroArch's `cores` folder. An emulator you added
yourself that has such a channel offers both: **Update with releases** or **Update with nightly builds**.

- A download goes to `emulators\<name>\` next to the exe (Settings → Storage changes the folder),
  is added to your emulators and assigned to your platforms that have no emulator yet. Where the
  emulator supports it (Dolphin, PCSX2, DuckStation, Cemu, Ryujinx, Azahar, Xenia, Ymir), it is set to
  keep its settings in its own folder.
- **Ymir** (Sega Saturn) starts with `-p "{emuDir}"`, so its profile (settings, saves, and the
  BIOS, which goes in `roms\ipl\` in its folder) stays next to it. Ymir normally keeps every game's
  backup RAM in one shared file; with **RomM** save sync the launcher points it, for that launch only,
  at the game's own `bup-int.bin` in the save folder, and puts your Ymir setting back when it closes.
  That file is the same 32 KB image RetroArch's Saturn cores keep as `.srm`. With WebDAV or local sync,
  Ymir's `state` and `backup` folders are synced as they are.
- **xbased** (Xbox and Sega Chihiro) needs no BIOS or hard disk image, and keeps everything in its own
  folder. A copy the launcher downloads is set so that **Quit** in a game closes it and returns to the
  launcher; for one you already have, set *Settings › Interface › Quit from a game* in xbased. Its saves
  (`hdd\Partition1\UDATA`) sync with WebDAV or a local folder, not with RomM; a few games lock their
  saves to the console, so those may not load on another PC.
- Its card shows the installed version, **Open folder**, and **Update** once a newer one is known.
  An update unpacks over the old version, so settings and saves in its folder stay; settings
  files already there (`.ini`, `.cfg`, `.conf`) are not replaced by the release's defaults. Close
  the emulator first.
- **Emulators you added yourself** can be updated too, when the launcher can download them: their
  card offers **Let the launcher update it**. Updates then unpack into that emulator's own folder
  (nothing moves to `emulators`), and **Stop updating** hands it back. A folder like Program Files
  needs administrator rights to write to, so updates there fail.
- **Download cores** on RetroArch's card fetches the libretro cores your platforms use.
- **About → Emulator updates** checks all of them at once.

Zip, 7z and MAME's self-extracting archives are unpacked with Windows' own `tar`, so nothing extra
ships with the launcher.

Platforms without an emulator show an orange dot in the sidebar. Pressing Play on one
takes you straight to its row in the Platforms tab.

**Settings → Appearance** chooses the theme: **Auto** (follows Windows' light/dark mode and
switches with it), **Light** or **Dark**. It applies immediately, including scrollbars and dialogs.

### Firmware (BIOS) from RomM

Firmware uploaded to RomM (a platform's **Firmware** tab) is put where the emulator looks for it.

- **Before each launch**, the launcher checks what the game's emulator needs for its platform and
  downloads what is missing and RomM has. A notice says what was added, or what is still missing
  and RomM does not have either.
- **Settings → Emulators → Check firmware…** shows, for every platform the emulator is assigned to,
  each file it needs, whether it is on this PC, and which RomM file would supply it.
  **Get missing from RomM** fetches them.
- **RetroArch**: each core's own list of firmware (libretro's core info) says which files go where
  in RetroArch's `system` folder (`system_directory` in retroarch.cfg, if changed). RomM files are
  matched by checksum, using libretro's BIOS database, so a file uploaded under another name is
  still recognised; otherwise by file name.
- **Standalone**: PCSX2 and DuckStation (`bios\`), Ymir (`roms\ipl\` in its profile) get every
  firmware file RomM has for the platform, since they pick the right one themselves; Flycast gets
  `dc_boot.bin` and `dc_flash.bin` in `data\`. Others (keys, installable firmware for PS3, Vita or
  Switch) are left to the emulator's own setup.
- A file already there is **never replaced**, every download is checked against RomM's checksum,
  and nothing is sent from this PC to RomM. Default folders are used: if you moved an emulator's
  BIOS folder, put files there yourself.

### Argument placeholders

| Placeholder | Value |
| --- | --- |
| `{rom}` | full path of the game file to launch |
| `{romDir}` | its folder |
| `{romFile}` | file name with extension |
| `{romName}` | file name without extension |
| `{romExt}` | file extension, without the dot |
| `{game}` | the game's name in RomM |
| `{romId}` | the game's id in RomM |
| `{slug}` | RomM platform slug (e.g. `snes`) |
| `{platform}` | RomM platform name |
| `{collection}` | name of the collection the game was started from; empty when started from anywhere else (RomM collections have no slug) |
| `{collectionSlug}` | the same name made safe for a folder name (`RPG Favourites!` → `rpg-favourites`) |
| `{emuDir}` | folder of the emulator executable |
| `{emuExe}` | full path of the emulator executable |
| `{core}` | core set for the platform, or chosen with *Play with…* (RetroArch: `-L "{emuDir}\cores\{core}_libretro.dll" "{rom}"`) |
| `{launcherDir}` | folder of `RomM-Launcher.exe` (also written `{romm-launcherdir}`) |
| `{dataDir}` | the launcher's data folder |
| `{saveDir}` | the launcher's save folder for the game (RomM save sync) |

They work in the arguments (emulator and platform) and in save/state file patterns, which also take
`*` as a wildcard. An unknown name is left as it is. The same list is under the arguments in
Settings → Emulators and Settings → Platforms (*Show all placeholders*).

Arguments are split like a Windows command line and substituted per argument, so paths
with spaces are safe as long as the template quotes them. `.bat`/`.cmd` wrappers also work.

## Playing

- **Home** (the start page) shows the rows of RomM's web home page: Continue playing,
  Recommended for you (with why), On this day (games released on today's date in earlier
  years), a Random pick (**↻ Another** for a new one), Recently added and Favourites, plus the
  games downloaded on this PC. Rows the server does not offer (older RomM versions have no
  recommendations) are left out; offline, Home shows the downloaded games. Clicking a card opens
  the launcher's own detail panel, not the RomM web page.
- **Sidebar**: Home, All games, Downloaded and Collections stay in place; only the platform
  list scrolls.
- **Detail panel**: clicking a game opens it as a column on the right, next to the games (the
  grid makes room, so no game is covered). Clicking another game shows that one instead, and the
  game shown is outlined. ✕ or Esc closes it.
- **Full screen**: F11 or *⛶ Full screen* in the menu bar; Esc leaves it. In full screen, *✕ Exit* (top right) closes the launcher, which starts
  the way you left it.
- **Play with…** next to Play starts a game with another emulator (and, for RetroArch, another
  core) than its platform's. Once by default; tick *Always use this for this game* to keep it for
  that game only (the details then show "for this game", with *Use platform's* to undo). The
  game still downloads to its platform's folder, and save sync follows the emulator it runs in.
- **⚙ Open emulator** in a game's detail panel starts its emulator with no game, to check or
  change the emulator's own settings.
- **Play** downloads the game if needed (with progress), then starts the emulator.
  The launcher minimizes while you play and comes back when the emulator exits.
- **Multi-file games** are downloaded file by file, keeping their folder layout.
  Multi-disc sets with no playlist get an `.m3u` written automatically. Otherwise the
  launcher picks the most likely boot file (`.cue`, `.chd`, `.iso`, `EBOOT.BIN`, …).
  When a game has **several launchable files** (e.g. `GAME.EXE` and `SETUP.EXE`), the first
  Play asks which one to start and remembers the answer. Readmes, data files and cue-sheet
  tracks are not offered. You can change the chosen file later in the game's detail panel.
  Before downloading a game with **several top-level files or folders** (e.g. the game plus
  `Patch\` and `Translation\` folders), the launcher lists them, all ticked: untick what you
  don't want. Turn the question off in Settings → Storage.
- **Manuals, guides and media**: a game's details list what RomM keeps for it besides the game
  itself, grouped as Manuals, Guides, Soundtrack, Video and Screenshot files: files uploaded to
  the game (categories manual, walkthrough, soundtrack, screenshot, which are not downloaded with
  the game), the manual a metadata provider found, its video and its YouTube link. **Open** (or
  **Play**, **View**) downloads one once to the data folder (`media\<game id>\`) and opens it with
  the program Windows uses for it; **Save…** keeps a copy where you choose; web links open in the
  browser. **Open folder** shows the ones already on this PC.
- **Native PC games**: choose **Native (PC game)** as a platform's emulator in Settings →
  Platforms. No emulator is used: the game's own `.exe`, `.bat`, `.cmd` or `.lnk` is started
  (zips are extracted first). When there are several, the first Play asks which one, listing
  installers, uninstallers and redistributables last; change it later in the game's details
  (Downloaded files). The platform's arguments, if any, are passed to the game.
- **Versions**: RomM groups versions of the same game (regions, revisions) as *siblings*.
  The launcher shows one card per game, marked "N versions". The first Play asks which version
  to download and start, preselecting the one you already downloaded, and remembers it: later
  Plays start that version directly. Opening the game shows it, marked "last played"; to change
  version, pick another in the Versions list and press Play there. Turn grouping off in
  Settings → Storage to see every version as its own card.
- **Extract .zip games** (per emulator) unpacks zipped ROMs for emulators that cannot read
  archives. Only zip (store/deflate, no zip64) is supported, not 7z.
- **Downloaded** in the sidebar lists local games. Delete a local copy from the detail panel.
- **Favourites**: ☆/★ **Favourite** in a game's detail panel adds it to (or removes it from)
  your RomM favourites, the same Favourites collection the web interface uses; it is created if
  your user has none yet. The sort menu's **Favourites first** shows your favourites first, then
  all other games, each part A→Z.
- **Search**: the box above the grid (Ctrl+F) searches the current platform or collection;
  the sidebar box (Ctrl+Shift+F) searches the whole library.
- **Large libraries** load page by page as you scroll; the footer shows how much is loaded,
  has a **Load more** button, and shows an error with **Retry** if a page fails.
- **Filters** (toolbar): the RomM server's own filters for the current view. Yes/No switches
  (favourites, matched, played, has saves/states, RetroAchievements, duplicates, verified,
  missing files) and searchable lists filled from your library (genres, franchises, series,
  companies, developers, publishers, players, age ratings, regions, languages, your status,
  tags). Filters stay on when you switch platform; **Clear all** resets them.
  On arcade platforms the panel also has **arcade filters**, applied by the launcher (see
  [Arcade filters](#arcade-filters)).
- **Selecting several games**: Ctrl+click picks a game, Shift+click a range, and the round box
  on a cover does the same (Ctrl+A picks every game shown; Esc or a plain click clears the
  selection). A bar at the bottom then changes all of them at once: **Emulator…** (the
  emulator and core they start with, or back to their platform's), **Add to collection…**,
  **Remove from this collection**, **Favourite** / **Remove from favourites**, **Download** (one
  after another) and **Delete downloads**. A card with several versions counts as all of them.
  Works in the covers and in the details table.
- **Collections**: the **Collections** entry in the sidebar shows all your RomM collections as
  cards (cover, game count, private/public); click one to browse its games, use
  **+ New collection** to create one, and ✕ on your own collections to delete one (its games
  stay in the library). Right-click a game, or use **+ Add to collection** in its detail panel, to
  add it to one of your RomM collections or a new one (private or public). The detail panel
  lists the game's collections; ✕ removes it from one. Collections belong to the RomM user the
  launcher signs in with; public collections of other users are listed but read-only.
  **Smart collections** (RomM 5, built from filters) are listed too, marked *Smart*; their games
  follow their filters, so they are read-only here.
- **Sort and view**: the toolbar's sort menu, and covers (▦) or details (☰), are remembered
  between starts. Details is a table with a column for every field RomM has for the games in
  view (released, genres, developer, publisher, series, players, modes, rating, region,
  languages, revision, tags, file, size, added, last played, your status and rating); empty
  columns are left out. The table loads the whole platform or collection, so sorting and
  filtering cover every game, not just the first page:
  - **Sort**: click any column header; again to reverse; a third time goes back to the
    toolbar's order. Numbers and dates start with the highest/newest; empty values stay last.
  - **Filter**: the row under the headers has a box per column. Text matches anywhere in the
    value; number columns (players, rating, size, your rating) also take `>`, `>=`, `<`, `<=`,
    `=`, sizes with KB/MB/GB (e.g. `>100MB`). Filters combine; the count shows "M of N games";
    ✕ clears them, Esc clears one box.
- **Play time**: each play of 30 seconds or more is sent to RomM (5.5 or later) as a play
  session, so the server shows play time per game. Played offline, sessions wait and go up when
  RomM is reachable again. Turn it off in Settings → Storage.
- **Interrupted downloads** resume: the unfinished `.part` file is kept, and pressing Play (or
  Download) again fetches only the missing part.
- **Updates**: at start the launcher asks GitHub for a newer release and offers **Update and
  restart**, which downloads it, replaces `RomM-Launcher.exe` once the launcher has closed and
  starts the new one. **About**, in the menu bar, shows the version and turns the check off or
  runs it now.
- **Offline**: when RomM cannot be reached (checked at start, and whenever a request gets no
  answer), a banner says so and the launcher shows **Downloaded**. Those games still play, and
  their detail panel shows what RomM last said about them. Saves are used from this PC; the ones
  changed meanwhile upload by themselves once RomM answers again (checked every 20 seconds, or
  with **Retry now**). Collections, favourites and browsing the library need the server.

### Where games are downloaded

`<download folder>\<platform slug>\rom.ext`, with multi-file games in their own folder
(`<platform slug>\<game folder>\...`), the same layout as a RomM library. The download folder
is set in Settings → Storage; each platform can point somewhere else in Settings → Platforms.

Per platform, Settings → Platforms → **Multi-file games → Flat** puts a multi-file game's files
straight in the platform folder instead, without the game folder. A game whose files would
replace a different file another downloaded game uses (two games' `disc1.bin`) still gets its
own folder. The choice applies to games downloaded after it.

After moving games to a new folder, Settings → Storage → **Downloaded games → Check now** looks
for each downloaded game with the current folder settings: one found in its new place keeps
working, one found nowhere is marked as not downloaded. No files are deleted.

If a platform points at a folder that already holds your ROMs, a game whose file is already
there with the right size is used as-is, without downloading. **Delete local copy** only
removes files the launcher itself downloaded, never files that were already there.

### MAME sets with CHD disks

MAME looks for a set's disk images in a folder named after the set, next to the romset:
`sfiii.zip` + `sfiii\cap-sf3-3.chd`. RomM often keeps those folders apart (e.g. `roms/chd`), so
each CHD folder is a game of its own there. When an arcade romset (`.zip`/`.7z` on a `mame`,
`arcade`, `fbneo`, … platform) is downloaded, the launcher also fetches its CHD folder and puts
it next to the zip:

```
mame\sfiii.zip
mame\sfiiia.zip
mame\sfiii\cap-sf3-3.chd
```

The folder is found by name, as MAME does: the one named after the set, else, for a clone, the
longest folder name the set starts with (`sfiiia` → `sfiii`, `sfiii3jr1` → `sfiii3`). Games
downloaded before this existed get their CHD at their next launch. The CHD is never offered as
a file to launch, and a CHD shared by a parent and its clones is deleted only together with the
last downloaded game that uses it. Launching a CHD folder's own RomM entry is not supported:
play the romset.

## Save sync

Settings → Storage → **Save sync** is **Off**, **RomM** (the default), **WebDAV** or **Local folder**. With sync off,
every emulator uses its own native save folders and the launcher adds nothing to its command line.

### WebDAV (Nextcloud, ownCloud…) or a local folder

Syncs the **save folders of each emulator** with a WebDAV folder or a folder on this PC, two ways:

```
<folder>/<emulator>/<save folder>/...   e.g.  RomM Launcher Saves/pcsx2/memcards/Mcd001.ps2
```

- Set the WebDAV address (for Nextcloud: `https://<server>/remote.php/dav/files/<user>`),
  username, password (a Nextcloud *app password* is best) and folder, then **Save & test connection**.
  The password is stored encrypted, like the RomM one.
- **Local folder** works the same way, with a folder instead of a server: another drive, a NAS
  share (`\\nas\saves`), or a folder that the OneDrive, Google Drive or Dropbox desktop app syncs,
  which then carries your saves to the cloud. Pick it with **Browse…**, then **Save & check folder**.
  Everything below applies to both. A drive or share that is not there skips the sync with a message;
  it is never taken as an empty folder. Copies a cloud app makes when both sides changed
  ("conflicted copy") are ignored. WebDAV and the local folder keep separate sync records, so
  switching between them never mistakes one for the other.
- **Settings → Emulators** lists each emulator's save folders with a checkbox. The useful ones
  are ticked by default: RetroArch `saves`/`states`, Dolphin GameCube and Wii saves, PCSX2 and
  DuckStation memory cards, PPSSPP `SAVEDATA`, RPCS3 and shadPS4 save data, Cemu, Ryujinx and
  Azahar saves, MAME `nvram`/`cfg`/`sta`, and more. Both the portable layout (inside the emulator's
  folder) and the usual Documents/AppData locations are known. **Add folder…** adds any other.
- Syncing is not tied to games: it runs **when RomM Launcher starts** and **before it closes**
  (both on by default, Settings → Storage → *Automatic sync*; closing shows a small window with
  *Close without syncing*), and on demand with **⟳ Sync saves** in the menu bar. That one lists the
  emulators with save folders: tick the ones to sync. The choice is kept for the automatic syncs
  too. **Sync now** in a game's details syncs just that game's emulator.
- A file changed on one side only is copied to the other. **Nothing is ever deleted**: a file
  missing on one side is copied back from the other.
- A file changed **on both sides** since the last sync is a **conflict**: nothing is overwritten
  and the launcher asks which copy to keep (dates and sizes shown, the newer preselected). The other
  copy goes to `save-backups` in the launcher's data folder; *Decide later* leaves both as they are
  and asks again at the next sync.

**Native PC games** need no save folder: like RetroArch's DOSBox Pure, the launcher treats
whatever changes in the game's own folder as its saves.

- Before a native game's first launch, it notes every file in the folder (size and date).
- After you play, new or changed files and a list of deleted ones go into one zip, uploaded as
  `Native\<platform>\<game> [<id>].zip` in the WebDAV or local folder. Logs, temporary files, crash dumps
  and caches are left out, and a change bigger than 512 MB is not uploaded.
- Before you play, a zip that changed there (from another PC) is applied over the game folder,
  so a fresh download on a new PC starts with your saves.
- If both this PC and the synced copy changed, the newer wins and the other is kept in
  `save-backups\native\`.
- **Sync now** in the game's details does both at once.

Saves a game keeps outside its folder (Documents, AppData…) are not covered.

### RomM

With sync on, for every launch:

1. **Before the emulator starts**, the newest save and states on RomM for that game are
   downloaded, if they changed since the last sync.
2. **After the emulator exits**, local saves/states that changed are uploaded.

How saves are found is set per emulator (Settings → Emulators → Save sync):

- **RetroArch (automatic)**: the launcher adds `--appendconfig` with a small config that
  points `savefile_directory` / `savestate_directory` at a per-game folder. Your
  `retroarch.cfg` is not touched. The libretro core name is used as RomM's `emulator`, so
  saves are compatible with RomM's in-browser player for the same core. Saves made
  *before* using this launcher are still in RetroArch's own folder: copy them once into the
  game's save folder if you want them synced.
- **Custom file patterns**: e.g. `{romDir}/{romName}.sav` (mGBA and melonDS presets come
  with this). Placeholders as for arguments, plus `{saveDir}`. `*` is allowed in the file name.
- **Off**: e.g. Dolphin, PCSX2 and PPSSPP, which keep saves in memory cards or by game ID
  rather than one file per game.

Synced saves live in the save folder (default `saves\<platform>\<romId>` next to the exe),
not in the game folder, so deleting a game's local copy keeps them. If a pattern points
inside the game folder, those saves are uploaded before the copy is deleted (and nothing is
deleted if the upload fails).

**No save is ever lost**: before a server copy replaces a local file, the local file is
copied to `.backups\` in the game's save folder (last 10 per file). When both sides changed,
the newer one wins and the other stays in the backups. The game page lists the saves
on RomM, and **Sync saves** (or **Sync now** in its Saves section) syncs that one game whenever
you like: newer saves come down from RomM, then the ones changed here go up. For a downloaded game
whose saves cannot sync, the button is greyed and its tooltip says why (sync off, no save mode for
the emulator, offline, or the game is running).

Uses the `/api/saves` and `/api/states` endpoints (no device registration).

## Renaming games from MAME names

Settings → Tools → **Rename games from a MAME XML** sets RomM's game names from a MAME
XML or DAT (`mame -listxml`, or the DAT that came with your ROM set), e.g. `sf2` →
*Street Fighter II: The World Warrior (World 910522)*.

1. Choose the platform and where the names come from (**Names from**), then **Preview changes**:
   - **A MAME XML / DAT file**: pick it with Browse.
   - **MAME itself**: the MAME in Settings → Emulators (downloaded by the launcher or added by
     hand) is run once with `-listxml`; the result is kept in the data folder (`mame-cache`) and
     reused until that mame.exe changes.
   - **A MAME software list**: one of the lists in MAME's `hash` folder, for console and computer
     games named the MAME way (e.g. `sonic.zip`). The list matching the platform is preselected
     (e.g. `megadriv` for Mega Drive/Genesis); its "supported" flag gives the Working/Imperfect/
     Not Working tags.

   The choice is remembered per platform. Each game's file name (`sf2.zip` → `sf2`) is looked up
   in the XML; it is streamed, so a full several-hundred-MB `mame.xml` is fine.
2. Review the table: untick rows, edit a new name by hand, or **Unselect clones** to rename
   only parent sets. By default each game gets the full MAME description, brackets included,
   e.g. *Dynamite Cop (Export, Model 2B)*. The optional "Shorten names" removes trailing
   bracketed details, but only where the short name stays unique: when several sets would
   share it, the parent set gets the short name and the clones keep their full description.
3. **Rename** writes the names to the server (`PUT /api/roms/{id}` with only the `name` field;
   RomM keeps the old name as an alternative name). Games not in the file, or already named
   that way, are left alone.
4. **Undo** puts back the names of the last run; they are saved before anything is written.

Names change for every user of the server, and a later RomM *Update metadata* scan may replace
them with the metadata provider's titles. Renaming needs an account allowed to edit games.

### Arcade filters

On an arcade platform (MAME, FBNeo, Neo Geo, CPS, NAOMI… by its slug, or because its emulator
is MAME or FBNeo), the Filters panel has an **Arcade** section under RomM's filters. RomM does
not store these details, so the launcher filters: with an arcade filter on, the view loads
every page and shows the games that match.

- **Parent / clone** (Parent, Clone, BIOS) and **Driver** (MAME's source file, e.g.
  `capcom/cps1.cpp`) are always in view.
- **More arcade filters**: emulation status, imperfect or missing features (protection, sound,
  graphics…), save states, players, controls (joystick 4/8-way, trackball, light gun, dial,
  paddle, pedal…), buttons, screen orientation, display type (raster, vector, LCD), number of
  screens, resolution, refresh rate, sound (mono, stereo), what the set needs besides itself
  (its BIOS, a CHD, samples), cabinet (mechanical, cocktail), year, manufacturer and CPU. From
  Arcade Database: genre, series, languages and player modes.

Each value shows how many games have it. Within one filter any ticked value matches; with
several filters a game must match all of them.

The data comes from **MAME's machine list**, read once and kept on this PC
(`arcade-index.json`): **Read from MAME** asks the MAME in Settings → Emulators
(`mame -listxml`, cached until MAME changes), or **Choose a MAME XML / DAT…** reads a file.
Read it again after updating MAME. Sets are matched by file name (`sf2.zip` → `sf2`).
**Ask Arcade Database about N more sets** adds genre, series and languages for the platform's
sets it was not asked about yet, one request at a time and kept in `arcadedb-cache.json`
(the same cache as below); nothing is written to RomM.

A RomM server with the Arcade Database metadata provider (RomM 5.6 and later) sends that data
with each game; the launcher uses it when it is there, so no questions are needed for those
games. Genre, series, companies and players then also appear in RomM's own filters.

### Details, artwork and history from Arcade Database

Below the preview, **Also fill in from Arcade Database** takes data from
[Arcade Database](https://adb.arcadeitalia.net) (by motoschifo, used with the author's
permission) for every game found in the MAME list, renamed or not. Tick what you want:

- **Game details**: year, manufacturer, genre, series and video, into RomM's details (other
  details the game already has stay);
- **History as the summary**, followed by its copyright line and the source, as Arcade
  Database asks;
- **Cover art**: flyer, title screen, in-game, cabinet, marquee, box or logo (RomM downloads it);
- **Screenshots**: in-game, title, select, versus, boss, game over, ending, score, how to play
  (uploaded to the game, not twice);
- **Manual** (PDF), when there is one.

Sets are looked up one at a time and kept on this PC (`arcadedb-cache.json` in the data
folder), so a second run is quick and asks Arcade Database nothing new. Sets it doesn't know
are not asked for again. If it reports a bandwidth limit, the run stops; run it again later.
Changes go to the server for every user and are not covered by **Undo**.

### MAME tags in names

"Add MAME tags" appends what the XML says about each set to its name, in brackets:

| Group | Tags |
| --- | --- |
| Kind | (Parent), (Clone), (BIOS), (Device) |
| Mechanical | (Mechanical) |
| Emulation status | (Working), (Imperfect), (Not Working) |

e.g. *Street Fighter III: New Generation (Asia 970204) (Clone) (Imperfect)*. Each group can be
switched off. Mechanical sets and emulation status are only in a `mame -listxml` file; many DATs
leave them out (the tool says so).

These are part of the **name** only. RomM's own tags, regions and languages come from the brackets
in the *file name* (e.g. `Game (USA) [b].zip`), not from the game name, so they do not appear under
**Filters → Tags**. They are still searchable: type *Clone* or *Not Working* in the search box.

## Not included (yet)

Play-time reporting, 7z extraction, controller navigation, uploading saves while a game is
still running (only on exit).

`src/main/zip.ts` is copied from [rommapp/desktop](https://github.com/rommapp/desktop) (AGPL-3.0).
