// Arcade filters: what MAME's machine list (-listxml or a MAME XML/DAT) and Arcade Database
// say about each romset, kept locally so the library can be filtered by things RomM does not
// store (driver, parent/clone, controls, screen, emulation status…).
//
// The index (arcade-index.json) is built once from the XML and holds every runnable set, keyed
// by short name, which is the file name on arcade platforms. Arcade Database adds genre,
// series, languages and player modes for the sets it was asked about (arcadedb-cache.json);
// a RomM server with the Arcade Database provider sends the same data with each game.

import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AdbLimitError, cachedInfo, lookup } from "./arcadedb";
import { loadConfig } from "./config";
import { attr, child, platformRoms, shortName, streamMameXml, type RawRom } from "./mame";
import { dataDir } from "./paths";

/** One romset, as read from the XML. Short keys: the index holds tens of thousands of these. */
interface ArcadeSet {
  /** Driver source file, e.g. "capcom/cps1.cpp". */
  src?: string;
  clone?: string;
  romof?: string;
  isbios?: 1;
  mech?: 1;
  year?: string;
  maker?: string;
  /** <driver status>: good, imperfect, preliminary. */
  status?: string;
  savestate?: 0 | 1;
  cocktail?: 1;
  /** Display type of the first screen: raster, vector, lcd, svg. */
  display?: string;
  rotate?: number;
  screens?: number;
  res?: string;
  hz?: number;
  channels?: number;
  players?: number;
  /** Control types, e.g. "joy 8", "trackball", "lightgun". */
  controls?: string[];
  buttons?: number;
  /** Imperfect or missing features, e.g. "protection unemulated". */
  features?: string[];
  chd?: 1;
  samples?: 1;
  cpus?: string[];
}

interface IndexFile {
  /** Where it came from: "MAME 0.289 (-listxml)" or a file name. */
  source: string;
  built: string;
  sets: Record<string, ArcadeSet>;
}

const indexFile = () => join(dataDir(), "arcade-index.json");
let index: IndexFile | null | undefined;

function loadIndex(): IndexFile | null {
  if (index !== undefined) return index;
  try {
    index = existsSync(indexFile()) ? (JSON.parse(readFileSync(indexFile(), "utf8")) as IndexFile) : null;
  } catch {
    index = null;
  }
  return index;
}

export function arcadeIndexInfo(): { source: string; built: string; sets: number } | null {
  const i = loadIndex();
  return i ? { source: i.source, built: i.built, sets: Object.keys(i.sets).length } : null;
}

const num = (v: string) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Every self-closing (or opening) tag `name` in an entry, as its tag text. */
const tags = (body: string, name: string) => body.match(new RegExp(`<${name}\\s[^>]*>`, "g")) ?? [];

function readSet(open: string, body: string): ArcadeSet {
  const s: ArcadeSet = {};
  const put = <K extends keyof ArcadeSet>(k: K, v: ArcadeSet[K] | undefined | "") => {
    if (v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)) s[k] = v as ArcadeSet[K];
  };
  put("src", attr(open, "sourcefile"));
  put("clone", attr(open, "cloneof").toLowerCase());
  put("romof", attr(open, "romof").toLowerCase());
  if (attr(open, "isbios") === "yes") s.isbios = 1;
  if (attr(open, "ismechanical") === "yes") s.mech = 1;
  put("year", child(body, "year"));
  put("maker", child(body, "manufacturer"));

  const driver = tags(body, "driver")[0];
  if (driver) {
    put("status", attr(driver, "status").toLowerCase());
    const save = attr(driver, "savestate");
    if (save) s.savestate = save === "supported" ? 1 : 0;
    if (attr(driver, "cocktail")) s.cocktail = 1;
  }
  const displays = tags(body, "display");
  if (displays.length) {
    const d = displays[0]!;
    put("display", attr(d, "type"));
    put("rotate", num(attr(d, "rotate")));
    s.screens = displays.length;
    const w = attr(d, "width");
    const h = attr(d, "height");
    if (w && h) s.res = `${w}×${h}`;
    put("hz", num(attr(d, "refresh")));
  }
  const sound = tags(body, "sound")[0];
  if (sound) put("channels", num(attr(sound, "channels")));

  const input = tags(body, "input")[0];
  if (input) put("players", num(attr(input, "players")));
  const controls = new Set<string>();
  let buttons = 0;
  for (const c of tags(body, "control")) {
    const type = attr(c, "type");
    if (!type) continue;
    const ways = attr(c, "ways");
    controls.add(ways && /joy/.test(type) ? `${type} ${ways}` : type);
    buttons = Math.max(buttons, num(attr(c, "buttons")) ?? 0);
  }
  put("controls", [...controls]);
  if (controls.size || input) s.buttons = buttons;

  const features = tags(body, "feature")
    .map((f) => {
      const how = attr(f, "status") || attr(f, "overall");
      return how ? `${attr(f, "type")} ${how}` : "";
    })
    .filter(Boolean);
  put("features", features);
  if (/<disk\s/.test(body)) s.chd = 1;
  if (attr(open, "sampleof") || /<sample\s/.test(body)) s.samples = 1;
  put("cpus", [...new Set(tags(body, "chip").filter((c) => attr(c, "type") === "cpu").map((c) => attr(c, "name")).filter(Boolean))]);
  return s;
}

/** Read a MAME XML/DAT into the index. Devices and parts that cannot run on their own are left out. */
export async function buildArcadeIndex(xmlPath: string, source: string, progress: (label: string, fraction: number) => void): Promise<{ sets: number }> {
  const sets: Record<string, ArcadeSet> = {};
  let build = "";
  await streamMameXml(xmlPath, (tagName, open, body) => {
    if (tagName === "software") return;
    if (attr(open, "isdevice") === "yes" || attr(open, "runnable") === "no") return;
    const name = attr(open, "name").toLowerCase();
    if (name) sets[name] = readSet(open, body);
  }, (f) => progress(`Reading the machine list… ${Math.round(f * 100)}%`, f));
  if (!Object.keys(sets).length) throw new Error("No arcade machines found in this file: it looks like a software list, not MAME's machine list.");
  // The build MAME wrote in the file's header, when it has one.
  try {
    const fd = openSync(xmlPath, "r");
    const head = Buffer.alloc(4096);
    const n = readSync(fd, head, 0, head.length, 0);
    closeSync(fd);
    build = head.subarray(0, n).toString("utf8").match(/<mame\s[^>]*build="([^"]*)"/)?.[1] ?? "";
  } catch {
    // the header only labels the source
  }
  index = { source: build ? `MAME ${build}` : source, built: new Date().toISOString(), sets };
  await writeFile(indexFile(), JSON.stringify(index));
  progress("Done", 1);
  return { sets: Object.keys(sets).length };
}

// ------------------------------------------------------------------ facets

export interface ArcadeField {
  key: string;
  label: string;
  /** Shown above the Arcade group, so it is easy to find. */
  top?: boolean;
}

/** The filters, in the order the panel shows them. */
export const ARCADE_FIELDS: ArcadeField[] = [
  { key: "kind", label: "Parent / clone", top: true },
  { key: "driver", label: "Driver (source file)", top: true },
  { key: "status", label: "Emulation status" },
  { key: "issues", label: "Imperfect or missing features" },
  { key: "savestate", label: "Save states" },
  { key: "genre", label: "Genre" },
  { key: "series", label: "Series" },
  { key: "players", label: "Players" },
  { key: "playmodes", label: "Player modes" },
  { key: "controls", label: "Controls" },
  { key: "buttons", label: "Buttons" },
  { key: "orientation", label: "Screen orientation" },
  { key: "display", label: "Display type" },
  { key: "screens", label: "Screens" },
  { key: "resolution", label: "Resolution" },
  { key: "refresh", label: "Refresh rate" },
  { key: "sound", label: "Sound" },
  { key: "needs", label: "Needs" },
  { key: "other", label: "Cabinet" },
  { key: "year", label: "Year" },
  { key: "maker", label: "Manufacturer" },
  { key: "languages", label: "Languages" },
  { key: "cpu", label: "CPU" },
];

const STATUS: Record<string, string> = { good: "Working", imperfect: "Imperfect", preliminary: "Not working" };

const CONTROL: Record<string, string> = {
  joy: "Joystick", doublejoy: "Double joystick", triplejoy: "Triple joystick", stick: "Analog stick", paddle: "Paddle", pedal: "Pedal",
  lightgun: "Light gun", positional: "Positional", dial: "Dial", trackball: "Trackball", mouse: "Mouse", only_buttons: "Buttons only",
  keypad: "Keypad", keyboard: "Keyboard", mahjong: "Mahjong panel", hanafuda: "Hanafuda panel", gambling: "Gambling panel",
};
function controlLabel(c: string): string {
  const [type, ways] = c.split(" ");
  const name = CONTROL[type!] ?? type!;
  if (!ways) return name;
  const w = ways.replace(/^vertical2$/, "2-way vertical").replace(/^(\d+)$/, "$1-way").replace(/^(\d+) \(half(\d+)\)$/, "$1-way");
  return `${name} (${w})`;
}

const FEATURE: Record<string, string> = {
  protection: "Protection", timing: "Timing", graphics: "Graphics", palette: "Colours", sound: "Sound", capture: "Capture", camera: "Camera",
  microphone: "Microphone", controls: "Controls", keyboard: "Keyboard", mouse: "Mouse", media: "Media", disk: "Disk", printer: "Printer",
  tape: "Tape", punch: "Punch tape", drum: "Drum", rom: "ROM", comms: "Communication", lan: "Network", wan: "Network",
};

/** Arcade Database's answer, from the launcher's cache or the RomM game itself. */
interface AdbInfo {
  genre?: string;
  serie?: string;
  languages?: string;
  nplayers?: string;
  players?: number;
  input_controls?: string;
  input_buttons?: number;
  status?: string;
  screen_orientation?: string;
  cloneof?: string;
  year?: string;
  manufacturer?: string;
}

/** RomM's own Arcade Database metadata (RomM 5.6+) in the launcher cache's shape. */
function adbFromRomm(m: any): AdbInfo | null {
  if (!m || typeof m !== "object" || !Object.keys(m).length) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : undefined);
  return {
    genre: list(m.genres),
    serie: list(m.franchises),
    languages: list(m.languages),
    nplayers: m.player_modes,
    players: m.players,
    input_controls: m.controls,
    input_buttons: m.buttons,
    status: m.emulation_status,
    screen_orientation: m.screen_orientation,
    cloneof: m.parent,
    year: m.year,
    manufacturer: m.companies?.[0],
  };
}

const sets = () => loadIndex()?.sets ?? {};

/** The BIOS set a game needs, following clone → parent → BIOS. */
function biosOf(name: string, all: Record<string, ArcadeSet>): string {
  let cur = all[name];
  for (let i = 0; cur && i < 5; i++) {
    const next = cur.romof;
    if (!next) return "";
    if (all[next]?.isbios) return next;
    cur = all[next];
  }
  return "";
}

function facetsOf(name: string, set: ArcadeSet | undefined, adb: AdbInfo | null, all: Record<string, ArcadeSet>): Record<string, string[]> {
  const f: Record<string, string[]> = {};
  const add = (key: string, ...values: Array<string | undefined | null | false>) => {
    const v = values.filter((x): x is string => !!x && !!String(x).trim()).map((x) => String(x).trim());
    if (v.length) f[key] = [...new Set([...(f[key] ?? []), ...v])];
  };
  const split = (v: string | undefined) => (v ? v.split(/\s*[,;]\s*/) : []);

  if (set?.isbios) add("kind", "BIOS");
  else if (set) add("kind", set.clone ? "Clone" : "Parent");
  else if (adb) add("kind", adb.cloneof ? "Clone" : "Parent");
  add("driver", set?.src);

  const status = set?.status ? STATUS[set.status] : adb?.status ? STATUS[adb.status.toLowerCase()] : undefined;
  add("status", status);
  add("issues", ...(set?.features ?? []).map((x) => {
    const [type, how] = x.split(" ");
    return `${FEATURE[type!] ?? type}: ${how === "unemulated" ? "missing" : "imperfect"}`;
  }));
  if (set?.savestate !== undefined) add("savestate", set.savestate ? "Supported" : "Not supported");

  add("genre", ...(adb?.genre ? [adb.genre.split(/\s*\/\s*/)[0], adb.genre] : []));
  add("series", adb?.serie);
  add("languages", ...split(adb?.languages));
  add("playmodes", adb?.nplayers);

  const players = set?.players ?? adb?.players;
  if (players !== undefined) add("players", players === 0 ? "None" : String(players));
  if (set?.controls?.length) add("controls", ...set.controls.map(controlLabel));
  else add("controls", ...split(adb?.input_controls).map((c) => c.replace(/^./, (x) => x.toUpperCase())));
  const buttons = set?.buttons ?? adb?.input_buttons;
  if (buttons !== undefined && (set?.controls?.length || adb?.input_controls || buttons > 0)) add("buttons", String(buttons));

  const vertical = set?.rotate !== undefined ? set.rotate % 180 === 90 : adb?.screen_orientation ? /vert/i.test(adb.screen_orientation) : undefined;
  if (vertical !== undefined) add("orientation", vertical ? "Vertical" : "Horizontal");
  add("display", set?.display ? ({ raster: "Raster", vector: "Vector", lcd: "LCD", svg: "SVG" } as Record<string, string>)[set.display] ?? set.display : undefined);
  if (set?.screens) add("screens", set.screens === 1 ? "1 screen" : `${set.screens} screens`);
  add("resolution", set?.res);
  if (set?.hz) add("refresh", `${Math.round(set.hz * 10) / 10} Hz`);
  if (set?.channels !== undefined) add("sound", set.channels === 0 ? "No sound" : set.channels === 1 ? "Mono" : set.channels === 2 ? "Stereo" : `${set.channels} channels`);

  if (set) {
    const bios = biosOf(name, all);
    const needs = [bios && `BIOS: ${bios}`, set.chd && "CHD (disk image)", set.samples && "Samples"].filter(Boolean) as string[];
    add("needs", ...(needs.length ? needs : ["Nothing else"]));
    add("other", set.mech && "Mechanical", set.cocktail && "Cocktail mode");
  }
  add("year", set?.year ?? adb?.year);
  add("maker", set?.maker ?? adb?.manufacturer);
  add("cpu", ...(set?.cpus ?? []));
  return f;
}

/** Platforms whose games are MAME romsets: by slug, or by the emulator they start with. */
export function isArcadePlatform(slug: string): boolean {
  if (/^(arcade|mame|fbneo|fba|finalburn|neo-?geo-?mvs|neogeo$|cps[123]?$|naomi2?|atomiswave|hikaru|model[123]|chihiro|triforce|pgm|zinc)/i.test(slug)) return true;
  const config = loadConfig();
  const p = config.platforms?.[slug];
  const emu = p && config.emulators.find((e) => e.id === p.emulatorId);
  return !!emu && (/mame|fbneo|finalburn/i.test(`${emu.path} ${emu.managed?.key ?? ""}`) || /mame|fbneo|fbalpha/i.test(p.core ?? ""));
}

const rosters = new Map<number, { at: number; roms: RawRom[] }>();
const ROSTER_TTL = 10 * 60_000;

export interface ArcadeFacets {
  /** False: not an arcade platform, the panel shows no arcade filters. */
  arcade: boolean;
  index: { source: string; built: string; sets: number } | null;
  games: number;
  /** Games the index or Arcade Database knows. */
  matched: number;
  /** Games Arcade Database has not been asked about yet. */
  adbMissing: number;
  fields: ArcadeField[];
  /** "key\tvalue" strings; games and counts refer to them by position. */
  dict: string[];
  counts: number[];
  /** RomM game id → its values (positions in dict). */
  byGame: Record<number, number[]>;
}

/** Arcade facets of a platform's games, for the filter panel and for filtering. */
export async function arcadeFacets(platformId: number, slug: string, refresh: boolean, progress: (label: string, fraction: number) => void): Promise<ArcadeFacets> {
  const empty: ArcadeFacets = { arcade: false, index: arcadeIndexInfo(), games: 0, matched: 0, adbMissing: 0, fields: ARCADE_FIELDS, dict: [], counts: [], byGame: {} };
  if (!isArcadePlatform(slug)) return empty;
  // The platform's games, read again after a while so new ones are found too.
  const cached = rosters.get(platformId);
  let roster = cached?.roms;
  if (!roster || refresh || Date.now() - cached!.at > ROSTER_TTL) {
    roster = await platformRoms(platformId, (done, total) => progress(`Reading the platform's games from RomM… ${done}/${total}`, total ? done / total : 0));
    rosters.set(platformId, { at: Date.now(), roms: roster });
  }
  const all = sets();
  const dict: string[] = [];
  const counts: number[] = [];
  const pos = new Map<string, number>();
  const byGame: Record<number, number[]> = {};
  let matched = 0;
  let adbMissing = 0;
  for (const rom of roster) {
    const name = shortName(rom);
    const set = all[name];
    const fromRomm = adbFromRomm((rom as any).arcadedb_metadata);
    const cached = fromRomm ? undefined : cachedInfo(name);
    if (!fromRomm && cached === undefined) adbMissing++;
    const adb = fromRomm ?? (cached as AdbInfo | null | undefined) ?? null;
    if (!set && !adb) continue;
    matched++;
    const ids: number[] = [];
    for (const [key, values] of Object.entries(facetsOf(name, set, adb, all))) {
      for (const v of values) {
        const k = `${key}\t${v}`;
        let p = pos.get(k);
        if (p === undefined) {
          p = dict.length;
          pos.set(k, p);
          dict.push(k);
          counts.push(0);
        }
        counts[p]!++;
        ids.push(p);
      }
    }
    byGame[rom.id] = ids;
  }
  progress("Done", 1);
  return { ...empty, arcade: true, games: roster.length, matched, adbMissing, dict, counts, byGame };
}

/** Ask Arcade Database about the platform's sets it was not asked about yet (one at a time, cached). */
export async function fetchAdbForPlatform(platformId: number, progress: (label: string, fraction: number) => void): Promise<{ asked: number; found: number; stopped?: string }> {
  const roster = rosters.get(platformId)?.roms ?? (await platformRoms(platformId));
  rosters.set(platformId, { at: rosters.get(platformId)?.at ?? Date.now(), roms: roster });
  const names = [...new Set(roster.filter((r) => !adbFromRomm((r as any).arcadedb_metadata)).map(shortName))].filter((n) => cachedInfo(n) === undefined);
  let found = 0;
  for (const [i, name] of names.entries()) {
    progress(`Arcade Database ${i + 1}/${names.length}: ${name}`, i / names.length);
    try {
      if ((await lookup(name, false)).info) found++;
    } catch (error) {
      if (error instanceof AdbLimitError) return { asked: i, found, stopped: error.message };
      throw error;
    }
  }
  progress("Done", 1);
  return { asked: names.length, found };
}
