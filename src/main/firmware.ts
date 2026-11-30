// Firmware (BIOS) from RomM: what an emulator needs, whether it is there, and fetching the
// missing files from the firmware uploaded to RomM for the platform.
//
// - RetroArch: each core's libretro .info file lists its firmware (path inside RetroArch's
//   system folder, optional or not). The expected hashes come from libretro's System.dat,
//   so a file RomM has under another name is still recognised.
// - Standalone emulators that take any valid BIOS from a folder (PCSX2, DuckStation, Ymir)
//   get the platform's RomM firmware copied there; Flycast wants fixed names in data\.
//
// Files already on disk are never replaced, and nothing goes from this PC to RomM. A file
// is placed only when its name or hash matches what the emulator expects, or, for an
// "any BIOS" folder, when RomM has it under that platform.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import { apiFetch, apiGet } from "./api";
import { loadConfig, type EmulatorDef, type PlatformMapping } from "./config";
import { presetOf } from "./folderSync";
import { dataDir, resolvePath } from "./paths";
import { ymirProfileDir } from "./ymir";

interface RommFirmware {
  id: number;
  platform_id: number;
  file_name: string;
  file_size_bytes: number;
  md5_hash: string;
  sha1_hash: string;
  is_verified: boolean;
  missing_from_fs?: boolean;
}

/** One file an emulator wants, or a folder where any valid BIOS will do. */
export interface Requirement {
  /** Shown to the user: "sega_101.bin (Saturn JP BIOS)". */
  label: string;
  /** Where it goes. For `anyName`, the folder. */
  dest: string;
  /** Not needed to run (often one of several regional BIOS). */
  optional: boolean;
  /** Expected MD5s (lowercase), from libretro's System.dat. */
  md5: string[];
  /** A folder the emulator scans: any file RomM has for the platform will do. */
  anyName?: boolean;
  /** The platform it is for (RomM slug). */
  slug: string;
}

export interface FirmwareStatus extends Requirement {
  present: boolean;
  /** RomM files that would be placed for it. */
  available: { id: number; fileName: string; verified: boolean; md5: string }[];
}

// ------------------------------------------------------------------ standalone emulators

const STANDALONE: Record<string, { slugs: string[]; dir: (exeDir: string, emulator: EmulatorDef) => string; files?: { name: string; label: string; optional: boolean }[] }> = {
  pcsx2: { slugs: ["ps2"], dir: (d) => join(d, "bios") },
  duckstation: { slugs: ["psx", "ps"], dir: (d) => join(d, "bios") },
  ymir: { slugs: ["saturn"], dir: (_d, e) => join(ymirProfileDir(e, e.args), "roms", "ipl") },
  flycast: {
    slugs: ["dc", "dreamcast"],
    dir: (d) => join(d, "data"),
    files: [
      { name: "dc_boot.bin", label: "dc_boot.bin (Dreamcast BIOS)", optional: true },
      { name: "dc_flash.bin", label: "dc_flash.bin (Dreamcast flash)", optional: true },
    ],
  },
};

// ------------------------------------------------------------------ RetroArch

/** RetroArch's system (BIOS) folder, from retroarch.cfg; ":\" means its own folder. */
export function retroarchSystemDir(exe: string): string {
  const dir = dirname(exe);
  try {
    const cfg = readFileSync(join(dir, "retroarch.cfg"), "utf8");
    const m = /^\s*system_directory\s*=\s*"([^"]*)"/m.exec(cfg);
    const value = m?.[1]?.trim();
    if (value && value !== "default") return value.startsWith(":") ? join(dir, value.slice(1).replace(/^[\\/]+/, "")) : value;
  } catch {
    // no retroarch.cfg yet: the default
  }
  return join(dir, "system");
}

const cacheDir = () => join(dataDir(), "firmware-cache");

/** A text file from libretro's GitHub, kept for a week. */
async function cachedText(name: string, url: string): Promise<string | null> {
  const file = join(cacheDir(), name);
  try {
    if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 7 * 86_400_000) return await readFile(file, "utf8");
  } catch {
    // read again below
  }
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (response.status === 404) {
      await mkdir(cacheDir(), { recursive: true });
      await writeFile(file, "");
      return "";
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    await mkdir(cacheDir(), { recursive: true });
    await writeFile(file, text);
    return text;
  } catch {
    return existsSync(file) ? readFile(file, "utf8") : null;
  }
}

/** A core's firmware list: its .info file in RetroArch's info folder, else libretro's. */
async function coreFirmware(exe: string, core: string): Promise<{ path: string; desc: string; optional: boolean }[]> {
  const local = join(dirname(exe), "info", `${core}_libretro.info`);
  const text = existsSync(local)
    ? readFileSync(local, "utf8")
    : await cachedText(`${core}_libretro.info`, `https://raw.githubusercontent.com/libretro/libretro-core-info/master/${core}_libretro.info`);
  if (!text) return [];
  const value = (key: string) => new RegExp(`^\\s*${key}\\s*=\\s*"?([^"\\r\\n]*)"?`, "m").exec(text)?.[1]?.trim();
  const count = Number(value("firmware_count") ?? 0);
  const out: { path: string; desc: string; optional: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    const path = value(`firmware${i}_path`);
    if (!path) continue;
    out.push({ path, desc: value(`firmware${i}_desc`) ?? path, optional: value(`firmware${i}_opt`) === "true" });
  }
  return out;
}

/** libretro's System.dat: expected MD5s per path inside the system folder. */
let systemDat: Promise<Map<string, string[]>> | null = null;
function systemHashes(): Promise<Map<string, string[]>> {
  systemDat ??= cachedText("System.dat", "https://raw.githubusercontent.com/libretro/libretro-database/master/dat/System.dat").then((text) => {
    const map = new Map<string, string[]>();
    // rom ( name dc/dc_boot.bin size 2097152 crc … md5 … sha1 … ); names with spaces are quoted.
    for (const m of (text ?? "").matchAll(/rom\s*\(\s*name\s+("([^"]+)"|(\S+))\s+size\s+\d+[^)]*?md5\s+([0-9a-fA-F]{32})/g)) {
      const key = (m[2] ?? m[3]!).replace(/\\/g, "/").toLowerCase();
      map.set(key, [...(map.get(key) ?? []), m[4]!.toLowerCase()]);
    }
    return map;
  });
  return systemDat;
}

// ------------------------------------------------------------------ requirements

/** What an emulator needs for the given platforms (RomM slugs, with their core for RetroArch). */
export async function requirementsFor(emulator: EmulatorDef, platforms: { slug: string; core?: string }[]): Promise<Requirement[]> {
  const exe = resolvePath(emulator.path);
  const preset = presetOf(emulator);
  const key = preset?.base ?? preset?.key ?? "";
  const out: Requirement[] = [];
  if (key === "retroarch") {
    const system = retroarchSystemDir(exe);
    const hashes = await systemHashes();
    for (const { slug, core } of platforms) {
      if (!core) continue;
      for (const f of await coreFirmware(exe, core)) {
        const dest = join(system, ...f.path.split(/[\\/]/));
        if (out.some((r) => r.dest.toLowerCase() === dest.toLowerCase())) continue;
        out.push({ label: f.desc.includes(basename(f.path)) ? f.desc : `${f.path} (${f.desc})`, dest, optional: f.optional, md5: hashes.get(f.path.replace(/\\/g, "/").toLowerCase()) ?? [], slug });
      }
    }
    return out;
  }
  const spec = STANDALONE[key];
  if (!spec) return out;
  const dir = spec.dir(dirname(exe), emulator);
  for (const { slug } of platforms) {
    if (!spec.slugs.includes(slug)) continue;
    if (spec.files) {
      for (const f of spec.files) out.push({ label: f.label, dest: join(dir, f.name), optional: f.optional, md5: [], slug });
    } else {
      out.push({ label: `Any ${slug.toUpperCase()} BIOS in ${dir.split(sep).slice(-2).join("\\")}`, dest: dir, optional: false, md5: [], anyName: true, slug });
    }
    break;
  }
  return out;
}

// ------------------------------------------------------------------ RomM side

let platformIds: Promise<Map<string, number>> | null = null;
async function platformIdOf(slug: string): Promise<number | undefined> {
  platformIds ??= apiGet<any[]>("/api/platforms").then((list) => {
    const map = new Map<string, number>();
    for (const p of list ?? []) for (const s of [p.slug, p.fs_slug]) if (s && !map.has(s)) map.set(String(s), Number(p.id));
    return map;
  }).catch((error) => {
    platformIds = null;
    throw error;
  });
  return (await platformIds).get(slug);
}

async function rommFirmware(slug: string): Promise<RommFirmware[]> {
  const id = await platformIdOf(slug);
  if (id === undefined) return [];
  const list = await apiGet<RommFirmware[]>(`/api/firmware?platform_id=${id}`);
  return (Array.isArray(list) ? list : []).filter((f) => !f.missing_from_fs);
}

const hasAnyFile = (dir: string) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).some((e) => e.isFile());
  } catch {
    return false;
  }
};

/** RomM files that satisfy a requirement: by hash, else by file name; any for an "any BIOS" folder. */
function matches(req: Requirement, files: RommFirmware[]): RommFirmware[] {
  if (req.anyName) return files;
  const byHash = files.filter((f) => req.md5.includes(String(f.md5_hash).toLowerCase()));
  if (byHash.length) return byHash.slice(0, 1);
  const name = basename(req.dest).toLowerCase();
  return files.filter((f) => f.file_name.toLowerCase() === name).slice(0, 1);
}

/** Each requirement, whether it is on disk, and what RomM could supply for it. */
export async function firmwareStatus(emulator: EmulatorDef, platforms: { slug: string; core?: string }[]): Promise<FirmwareStatus[]> {
  const reqs = await requirementsFor(emulator, platforms);
  const bySlug = new Map<string, RommFirmware[]>();
  const out: FirmwareStatus[] = [];
  for (const req of reqs) {
    if (!bySlug.has(req.slug)) bySlug.set(req.slug, await rommFirmware(req.slug).catch(() => []));
    const present = req.anyName ? hasAnyFile(req.dest) : existsSync(req.dest);
    const available = matches(req, bySlug.get(req.slug)!)
      // An "any BIOS" folder only gets what it does not have yet.
      .filter((f) => !req.anyName || !existsSync(join(req.dest, f.file_name)))
      .map((f) => ({ id: f.id, fileName: f.file_name, verified: f.is_verified, md5: String(f.md5_hash ?? "") }));
    out.push({ ...req, present, available });
  }
  return out;
}

async function download(file: { id: number; fileName: string }, dest: string, expectMd5?: string): Promise<void> {
  const response = await apiFetch(`/api/firmware/${file.id}/content/${encodeURIComponent(file.fileName)}`, { headers: { Accept: "*/*" } });
  if (!response.ok) throw new Error(`${file.fileName}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (expectMd5 && createHash("md5").update(bytes).digest("hex") !== expectMd5.toLowerCase()) {
    throw new Error(`${file.fileName}: the download does not match RomM's checksum`);
  }
  await mkdir(dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  await writeFile(part, bytes);
  await rename(part, dest);
}

/**
 * Place what is missing and RomM has (statuses from firmwareStatus).
 * Returns the files placed and the required ones still missing.
 */
export async function fetchFirmware(statuses: FirmwareStatus[]): Promise<{ placed: string[]; stillMissing: string[]; errors: string[] }> {
  const placed: string[] = [];
  const errors: string[] = [];
  for (const s of statuses) {
    if (s.present && !s.anyName) continue;
    for (const file of s.available) {
      const dest = s.anyName ? join(s.dest, file.fileName) : s.dest;
      if (existsSync(dest)) continue; // never replaced
      try {
        await download(file, dest, file.md5 || undefined);
        placed.push(s.anyName ? `${file.fileName} → ${s.dest}` : `${basename(dest)} → ${dirname(dest)}`);
      } catch (error) {
        errors.push((error as Error).message);
      }
    }
  }
  return { placed, stillMissing: missingNow(statuses), errors };
}

/** Platforms whose cores list each regional BIOS as optional, though one of them is needed. */
const NEEDS_A_BIOS = new Set(["saturn", "segacd", "psx", "ps", "ps2", "3do", "dc", "pc-fx", "pcfx", "neo-geo-cd"]);

/**
 * Required files not on disk. When every file is optional (a core that takes any one of
 * several regional BIOS) and none is there, that is missing too.
 */
function missingNow(statuses: Requirement[]): string[] {
  const has = (s: Requirement) => (s.anyName ? hasAnyFile(s.dest) : existsSync(s.dest));
  const missing = statuses.filter((s) => !s.optional && !has(s)).map((s) => s.label);
  // Only for systems that cannot boot without a BIOS: elsewhere optional files are add-ons (BS-X…).
  if (!missing.length && statuses.length && statuses.every((s) => s.optional && NEEDS_A_BIOS.has(s.slug)) && !statuses.some(has)) {
    missing.push(`one of: ${statuses.map((s) => basename(s.dest)).join(", ")}`);
  }
  return missing;
}

/** The platforms an emulator is assigned to, with their core: what Settings → Firmware checks. */
export function platformsOf(emulatorId: string): { slug: string; core?: string }[] {
  return Object.entries(loadConfig().platforms)
    .filter(([, m]) => m.emulatorId === emulatorId)
    .map(([slug, m]) => ({ slug, core: m.core }));
}

/** Before a launch: fetch what the game's emulator is missing for its platform. Never throws. */
export async function firmwareBeforeLaunch(emulator: EmulatorDef, mapping: PlatformMapping, slug: string): Promise<{ placed: string[]; stillMissing: string[]; errors: string[] } | null> {
  try {
    const statuses = await firmwareStatus(emulator, [{ slug, core: mapping.core }]);
    if (!statuses.length) return null;
    if (!statuses.some((s) => !s.present && s.available.length)) {
      const missing = missingNow(statuses);
      return missing.length ? { placed: [], stillMissing: missing, errors: [] } : null;
    }
    const result = await fetchFirmware(statuses.filter((s) => !s.present));
    return { ...result, stillMissing: missingNow(statuses) };
  } catch (error) {
    return { placed: [], stillMissing: [], errors: [(error as Error).message] };
  }
}
