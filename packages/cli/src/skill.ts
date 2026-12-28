import type { Io } from "./io";

declare const __DUANG_BUNDLED_SKILL_MD__: string | undefined;
declare const __DUANG_BUNDLED_CLI_REF_MD__: string | undefined;

export interface BundledSkillSource {
  readonly skillMd: string;
  readonly commandLineRefMd: string;
}

export interface BundledSkillFiles {
  readonly skillMd: string;
  readonly commandLineRefMd: string;
  readonly version: string;
}

export interface InstalledSkill {
  readonly dir: string;
  readonly skillPath: string;
  readonly installedVersion: string | undefined;
}

export type SkillVersionStatus =
  | "up_to_date"
  | "outdated"
  | "unversioned"
  | "ahead"
  | "not_installed";

export interface SkillCheckEntry {
  readonly dir: string;
  readonly installedVersion: string | undefined;
  readonly status: SkillVersionStatus;
}

function trimTrailingSlash(path: string): string {
  return path.replace(/[\\/]+$/, "");
}

export function joinPath(base: string, ...parts: readonly string[]): string {
  const clean = [
    trimTrailingSlash(base),
    ...parts.map((p) => p.replace(/^[\\/]+|[\\/]+$/g, "")),
  ].filter((part) => part.length > 0);
  return clean.join("/");
}

/** Standard global skill directories where agents discover `duang/SKILL.md`. */
export function defaultSkillDirs(homeDir: string): readonly string[] {
  const home = trimTrailingSlash(homeDir);
  return [`${home}/.agents/skills/duang`, `${home}/.claude/skills/duang`];
}

/**
 * Extracts `metadata.version` from YAML frontmatter of a `SKILL.md` file.
 * Returns undefined when frontmatter or `metadata.version` is absent.
 */
export function extractSkillVersion(markdown: string): string | undefined {
  const frontMatch = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (frontMatch === null) return undefined;
  const lines = (frontMatch[1] ?? "").split(/\r?\n/);
  let inMetadata = false;
  for (const line of lines) {
    if (/^metadata:\s*$/.test(line)) {
      inMetadata = true;
      continue;
    }
    if (!inMetadata) continue;
    if (/^\S/.test(line)) break;
    const versionMatch = /^\s+version:\s*(.+?)\s*$/.exec(line);
    if (versionMatch !== null) {
      const raw = versionMatch[1] ?? "";
      const unquoted =
        (raw.startsWith('"') && raw.endsWith('"')) ||
        (raw.startsWith("'") && raw.endsWith("'"))
          ? raw.slice(1, -1)
          : raw;
      return unquoted.trim() === "" ? undefined : unquoted.trim();
    }
  }
  return undefined;
}

/**
 * Stamps `metadata.version` in the YAML frontmatter of `SKILL.md` so local installs record which
 * CLI version wrote them.
 */
export function stampSkillVersion(markdown: string, version: string): string {
  const frontMatch = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n[\s\S]*)$/.exec(
    markdown,
  );
  if (frontMatch === null) return markdown;
  const front = frontMatch[1] ?? "";
  const rest = frontMatch[2] ?? "";
  const lines = front.split(/\r?\n/);
  const quoted = JSON.stringify(version);
  const metadataIndex = lines.findIndex((line) => /^metadata:\s*$/.test(line));

  if (metadataIndex === -1) {
    lines.push("metadata:", `  version: ${quoted}`);
  } else {
    let end = metadataIndex + 1;
    let replaced = false;
    while (
      end < lines.length &&
      (/^\s+/.test(lines[end] ?? "") || (lines[end] ?? "").trim() === "")
    ) {
      if (/^\s+version:\s*/.test(lines[end] ?? "")) {
        lines[end] = `  version: ${quoted}`;
        replaced = true;
        break;
      }
      end += 1;
    }
    if (!replaced) {
      lines.splice(metadataIndex + 1, 0, `  version: ${quoted}`);
    }
  }
  return `---\n${lines.join("\n")}\n---${rest}`;
}

interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: string | undefined;
}

function parseSemver(raw: string): ParsedSemver | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(
    raw.trim(),
  );
  if (match === null) return undefined;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
  };
}

/**
 * Compares two semver strings; returns negative when `a < b`, 0 when equal, positive when `a > b`,
 * or undefined when either string is not valid semver.
 */
export function compareSemver(a: string, b: string): number | undefined {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa === undefined || pb === undefined) return undefined;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (pa.prerelease === pb.prerelease) return 0;
  if (pa.prerelease === undefined) return 1;
  if (pb.prerelease === undefined) return -1;
  return pa.prerelease < pb.prerelease ? -1 : 1;
}

export function classifySkillVersion(
  installedVersion: string | undefined,
  cliVersion: string,
): Exclude<SkillVersionStatus, "not_installed"> {
  if (installedVersion === undefined) return "unversioned";
  if (installedVersion === cliVersion) return "up_to_date";
  const cmp = compareSemver(installedVersion, cliVersion);
  if (cmp === undefined) return "outdated";
  if (cmp < 0) return "outdated";
  if (cmp > 0) return "ahead";
  return "up_to_date";
}

export async function loadBundledSkill(
  io: Io,
  cliVersion: string,
): Promise<BundledSkillFiles | undefined> {
  const compiledSkill =
    typeof __DUANG_BUNDLED_SKILL_MD__ === "string"
      ? __DUANG_BUNDLED_SKILL_MD__
      : undefined;
  const compiledCliRef =
    typeof __DUANG_BUNDLED_CLI_REF_MD__ === "string"
      ? __DUANG_BUNDLED_CLI_REF_MD__
      : undefined;
  const fromIo =
    compiledSkill !== undefined && compiledCliRef !== undefined
      ? undefined
      : io.bundledSkill === undefined
        ? undefined
        : await io.bundledSkill();
  const rawSkill = compiledSkill ?? fromIo?.skillMd;
  const rawCliRef = compiledCliRef ?? fromIo?.commandLineRefMd;
  if (rawSkill === undefined || rawCliRef === undefined) return undefined;
  return {
    skillMd: stampSkillVersion(rawSkill, cliVersion),
    commandLineRefMd: rawCliRef,
    version: cliVersion,
  };
}

export async function findInstalledSkills(
  io: Io,
  dirs?: readonly string[],
): Promise<readonly InstalledSkill[]> {
  if (io.readFileIfExists === undefined) return [];
  const targets =
    dirs ?? (io.homeDir === undefined ? [] : defaultSkillDirs(io.homeDir()));
  const found: InstalledSkill[] = [];
  for (const dir of targets) {
    const skillPath = joinPath(dir, "SKILL.md");
    const content = await io.readFileIfExists(skillPath).catch(() => undefined);
    if (content === undefined) continue;
    found.push({
      dir,
      skillPath,
      installedVersion: extractSkillVersion(content),
    });
  }
  return found;
}

export async function detectOutdatedSkills(
  io: Io,
  cliVersion: string,
): Promise<
  readonly { readonly dir: string; readonly installedVersion: string }[]
> {
  if (
    cliVersion === "0.0.0-source" ||
    io.homeDir === undefined ||
    io.readFileIfExists === undefined
  ) {
    return [];
  }
  const installed = await findInstalledSkills(io).catch(() => []);
  const outdated: {
    readonly dir: string;
    readonly installedVersion: string;
  }[] = [];
  for (const entry of installed) {
    if (entry.installedVersion === undefined) {
      outdated.push({
        dir: entry.dir,
        installedVersion: "unversioned",
      });
      continue;
    }
    const cmp = compareSemver(entry.installedVersion, cliVersion);
    if (cmp !== undefined && cmp < 0) {
      outdated.push({
        dir: entry.dir,
        installedVersion: entry.installedVersion,
      });
    }
  }
  return outdated;
}
