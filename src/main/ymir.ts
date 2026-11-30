// Ymir (Sega Saturn) with RomM save sync.
//
// Ymir keeps every game's internal backup RAM in one shared file (state\bup-int.bin), or,
// per game, in a file named after the disc's title and serial, which the launcher cannot
// know before the game has run. Neither maps onto RomM's per-game saves. So for a launch
// with RomM sync, the launcher points Ymir's "InternalBackupRAMImagePath" setting at the
// game's own file in the launcher's save folder, and puts the user's setting back when
// Ymir closes. The file is the same raw 32 KB image RetroArch's Saturn cores use as .srm.

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { EmulatorDef } from "./config";
import { presetOf } from "./folderSync";
import { resolvePath } from "./paths";

const SETTINGS = "Ymir.toml";
/** The settings format the launcher writes when Ymir has none yet (Ymir 0.4). */
const CONFIG_VERSION = 6;

export const isYmir = (emulator: EmulatorDef): boolean => {
  const preset = presetOf(emulator);
  return (preset?.base ?? preset?.key) === "ymir";
};

/**
 * The profile folder Ymir will use, by its own rules: `-p <folder>`, else a portable
 * Ymir.toml in the executable's folder, else %APPDATA%\StrikerX3\Ymir.
 */
export function ymirProfileDir(emulator: EmulatorDef, args: string): string {
  const exeDir = dirname(resolvePath(emulator.path));
  const p = /(?:^|\s)(?:-p|--profile)(?:\s+|=)("([^"]*)"|(\S+))/.exec(args);
  if (p) {
    const raw = (p[2] ?? p[3] ?? "").replace(/\{emuDir\}/g, exeDir).replace(/[\\/]+$/, "");
    if (raw && !raw.includes("{")) return raw;
  }
  if (existsSync(join(exeDir, SETTINGS))) return exeDir;
  const appData = process.env.APPDATA ? join(process.env.APPDATA, "StrikerX3", "Ymir") : "";
  if (appData && existsSync(join(appData, SETTINGS))) return appData;
  return exeDir;
}

// InternalBackupRAMFolder: the per-save folder option of the housello/Ymir fork; upstream ignores it.
const KEYS = ["InternalBackupRAMImagePath", "InternalBackupRAMPerGame", "InternalBackupRAMFolder"] as const;
/** Keys and their raw TOML values, in file order. */
type Entries = Array<[(typeof KEYS)[number], string]>;

/** A TOML basic string (JSON's escaping is valid TOML). */
const tomlString = (s: string) => JSON.stringify(s);

/** The [System] table's own lines: from its header up to the next header. */
function systemRange(lines: string[]): { start: number; end: number } | null {
  const start = lines.findIndex((l) => /^\s*\[\s*System\s*\]\s*(#.*)?$/.test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end]!)) end++;
  return { start, end };
}

/**
 * Replace the keys in [System] with `entries`, where the first of them was (else right
 * under the header); returns the ones that were there, in their order.
 */
function setKeys(text: string, entries: Entries): { text: string; previous: Entries } {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text ? text.split(/\r?\n/) : [];
  const previous: Entries = [];
  let range = systemRange(lines);
  if (!range) {
    if (lines.length && lines[lines.length - 1] !== "") lines.push("");
    lines.push("[System]");
    range = { start: lines.length - 1, end: lines.length };
  }
  let at = range.start + 1;
  let found = false;
  for (let i = range.end - 1; i > range.start; i--) {
    const m = /^\s*(\w+)\s*=\s*(.*?)\s*$/.exec(lines[i]!);
    const key = m?.[1] as (typeof KEYS)[number] | undefined;
    if (key && KEYS.includes(key)) {
      previous.unshift([key, m![2]!]);
      lines.splice(i, 1);
      at = i;
      found = true;
    }
  }
  if (!found) at = range.start + 1;
  lines.splice(at, 0, ...entries.map(([k, v]) => `${k} = ${v}`));
  return { text: lines.join(eol), previous };
}

/**
 * Point Ymir at this game's backup RAM file until it closes. Returns the function that
 * puts the user's own setting back.
 */
export async function pinYmirBackupRam(emulator: EmulatorDef, args: string, file: string): Promise<() => Promise<void>> {
  const settings = join(ymirProfileDir(emulator, args), SETTINGS);
  const existed = existsSync(settings);
  const before = existed ? await readFile(settings, "utf8") : `ConfigVersion = ${CONFIG_VERSION}\n`;
  const { text, previous } = setKeys(before, [["InternalBackupRAMImagePath", tomlString(file)], ["InternalBackupRAMPerGame", "false"], ["InternalBackupRAMFolder", "false"]]);
  await writeFile(settings, text, "utf8");
  return async () => {
    // Ymir may have saved its settings meanwhile: only these keys go back.
    const now = existsSync(settings) ? await readFile(settings, "utf8") : "";
    if (!now) return;
    await writeFile(settings, setKeys(now, previous).text, "utf8");
  };
}
