import type { Command as CommanderCommand } from "commander";
import type { CommandRegistrar } from "./command";
import { UsageError } from "./errors";
import { EXIT, failure } from "./outcome";
import {
  classifySkillVersion,
  defaultSkillDirs,
  extractSkillVersion,
  findInstalledSkills,
  joinPath,
  loadBundledSkill,
  type SkillCheckEntry,
} from "./skill";
import { VERSION } from "./version";

interface SyncOptions {
  readonly dir?: string;
  readonly all?: boolean;
}

interface CheckOptions {
  readonly dir?: string;
}

export const skillCommands: CommandRegistrar = {
  register(program, { execute, setMeta }) {
    const skill = program
      .command("skill")
      .helpGroup("Other Commands:")
      .description("Sync or check local duang Agent Skill files");

    const syncCmd = skill
      .command("sync")
      .description(
        "Install or update bundled duang SKILL.md and references into local skill directories",
      )
      .option(
        "--dir <path>",
        "Target skill directory (default: existing installs, or ~/.agents/skills/duang)",
      )
      .option(
        "--all",
        "Install into both ~/.agents/skills/duang and ~/.claude/skills/duang",
      )
      .action(async (options: SyncOptions, cmd: CommanderCommand) => {
        await execute(cmd, async (context) => {
          if (options.dir !== undefined && options.all === true) {
            throw new UsageError("--dir cannot be combined with --all");
          }
          if (context.io.writeText === undefined) {
            return failure(
              EXIT.failed,
              "storage",
              "Writing skill files is not supported in this environment.",
            );
          }
          const activeVersion = context.io.cliVersion ?? VERSION;
          const bundled = await loadBundledSkill(context.io, activeVersion);
          if (bundled === undefined) {
            return failure(
              EXIT.failed,
              "internal",
              "Bundled duang skill files are unavailable in this build.",
            );
          }

          let targetDirs: readonly string[];
          if (options.dir !== undefined) {
            const trimmed = options.dir.trim();
            if (trimmed === "") {
              throw new UsageError("--dir must be a non-empty directory path");
            }
            targetDirs = [trimmed];
          } else {
            if (context.io.homeDir === undefined) {
              return failure(
                EXIT.failed,
                "storage",
                "Could not determine home directory; pass --dir <path>.",
              );
            }
            const defaults = defaultSkillDirs(context.io.homeDir());
            if (options.all === true) {
              targetDirs = defaults;
            } else {
              const existing = await findInstalledSkills(context.io, defaults);
              targetDirs =
                existing.length > 0
                  ? existing.map((entry) => entry.dir)
                  : [defaults[0] as string];
            }
          }

          const synced: {
            readonly dir: string;
            readonly previous_version: string | null;
            readonly files: readonly string[];
          }[] = [];
          const existedByDir = new Map<string, boolean>();

          for (const dir of targetDirs) {
            const skillPath = joinPath(dir, "SKILL.md");
            const refPath = joinPath(dir, "references", "command-line.md");
            const previousContent =
              context.io.readFileIfExists === undefined
                ? undefined
                : await context.io
                    .readFileIfExists(skillPath)
                    .catch(() => undefined);
            existedByDir.set(dir, previousContent !== undefined);
            const previousVersion =
              previousContent === undefined
                ? null
                : (extractSkillVersion(previousContent) ?? null);

            await context.io.writeText(skillPath, bundled.skillMd, {
              ensureDir: true,
            });
            await context.io.writeText(refPath, bundled.commandLineRefMd, {
              ensureDir: true,
            });
            synced.push({
              dir,
              previous_version: previousVersion,
              files: ["SKILL.md", "references/command-line.md"],
            });
          }

          const lines = [
            `Synced duang skill (v${bundled.version}):`,
            ...synced.map((entry) => {
              const existed = existedByDir.get(entry.dir) === true;
              const change =
                entry.previous_version === null
                  ? existed
                    ? `unversioned -> ${bundled.version}`
                    : "installed"
                  : entry.previous_version === bundled.version
                    ? "refreshed"
                    : `${entry.previous_version} -> ${bundled.version}`;
              return `  ${entry.dir} (${change})`;
            }),
          ];

          return {
            exit: EXIT.ok,
            value: {
              version: bundled.version,
              synced,
            },
            text: lines.join("\n"),
          };
        });
      });
    setMeta(syncCmd, {
      examples: [
        "duang skill sync",
        "duang skill sync --all --json",
        "duang skill sync --dir .agents/skills/duang",
      ],
    });

    const checkCmd = skill
      .command("check")
      .description(
        "Check whether locally installed duang SKILL.md files match the current CLI version",
      )
      .option(
        "--dir <path>",
        "Specific skill directory to check (default: ~/.agents/skills/duang and ~/.claude/skills/duang)",
      )
      .action(async (options: CheckOptions, cmd: CommanderCommand) => {
        await execute(cmd, async (context) => {
          const activeVersion = context.io.cliVersion ?? VERSION;
          let dirs: readonly string[];
          if (options.dir !== undefined) {
            const trimmed = options.dir.trim();
            if (trimmed === "") {
              throw new UsageError("--dir must be a non-empty directory path");
            }
            dirs = [trimmed];
          } else {
            if (context.io.homeDir === undefined) {
              return failure(
                EXIT.failed,
                "storage",
                "Could not determine home directory; pass --dir <path>.",
              );
            }
            dirs = defaultSkillDirs(context.io.homeDir());
          }

          const installs: SkillCheckEntry[] = [];
          for (const dir of dirs) {
            const skillPath = joinPath(dir, "SKILL.md");
            const content =
              context.io.readFileIfExists === undefined
                ? undefined
                : await context.io
                    .readFileIfExists(skillPath)
                    .catch(() => undefined);
            if (content === undefined) {
              if (options.dir !== undefined) {
                installs.push({
                  dir,
                  installedVersion: undefined,
                  status: "not_installed",
                });
              }
              continue;
            }
            const installedVersion = extractSkillVersion(content);
            installs.push({
              dir,
              installedVersion,
              status: classifySkillVersion(installedVersion, activeVersion),
            });
          }

          const needsSync = installs.some(
            (entry) =>
              entry.status === "outdated" || entry.status === "unversioned",
          );
          const lines: string[] = [`CLI version: ${activeVersion}`];
          if (installs.length === 0) {
            lines.push(
              "No local duang skill installs found. Run `duang skill sync` to install.",
            );
          } else {
            for (const entry of installs) {
              const summary =
                entry.installedVersion === undefined
                  ? entry.status
                  : `${entry.installedVersion} (${entry.status})`;
              lines.push(`  ${entry.dir}: ${summary}`);
            }
            if (needsSync) {
              lines.push("Run `duang skill sync` to update.");
            }
          }

          return {
            exit: EXIT.ok,
            value: {
              cli_version: activeVersion,
              installs: installs.map((entry) => ({
                dir: entry.dir,
                installed_version: entry.installedVersion ?? null,
                status: entry.status,
              })),
            },
            text: lines.join("\n"),
          };
        });
      });
    setMeta(checkCmd, {
      examples: [
        "duang skill check",
        "duang skill check --json",
        "duang skill check --dir .agents/skills/duang",
      ],
    });
  },
};
