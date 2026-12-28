import { resolve } from "node:path";
import type { Arm, Model } from "./pi";

export const USAGE =
  "Usage: bun run evals [--arm mcp|cli|both] [--repeat N] [--task ID]... [--provider P] [--model M] [--thinking LEVEL] [--timeout-s N] [--skill PATH] [--extension PATH]...";

export interface Options {
  readonly arms: readonly Arm[];
  readonly repeat: number;
  readonly timeoutMs: number;
  /** The tasks asked for; all of them when none is. */
  readonly taskIds: readonly string[];
  readonly model: Partial<Model>;
  /** A skill the agent is given, as the path of its `SKILL.md`. */
  readonly skill?: string;
  /** Optional extra `pi` extensions (e.g. a custom model provider) loaded into the isolated run. */
  readonly extensions: readonly string[];
}

const NAMES = [
  "arm",
  "repeat",
  "task",
  "provider",
  "model",
  "thinking",
  "timeout-s",
  "skill",
  "extension",
];

/** What was asked of the run, from its arguments, which come as `--name value` pairs. */
export function parseOptions(
  argv: readonly string[],
  taskIds: readonly string[],
): Options {
  const given = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === undefined || !name.startsWith("--") || value === undefined)
      throw new Error(USAGE);
    if (!NAMES.includes(name.slice(2)))
      throw new Error(`${USAGE}\nUnknown option ${name}`);
    given.set(name.slice(2), [...(given.get(name.slice(2)) ?? []), value]);
  }
  const only = (name: string) => given.get(name)?.[0];
  const arm = only("arm") ?? "both";
  if (arm !== "mcp" && arm !== "cli" && arm !== "both")
    throw new Error(`${USAGE}\n--arm is mcp, cli or both`);
  const repeat = Number(only("repeat") ?? 3);
  if (!Number.isInteger(repeat) || repeat < 1)
    throw new Error(`${USAGE}\n--repeat is a whole number of at least 1`);
  const timeout = Number(only("timeout-s") ?? 300);
  if (!(timeout > 0))
    throw new Error(`${USAGE}\n--timeout-s is a number of seconds above 0`);
  const wanted = given.get("task") ?? [];
  for (const id of wanted)
    if (!taskIds.includes(id))
      throw new Error(`No task ${id}; there are ${taskIds.join(", ")}`);
  const provider = only("provider");
  const model = only("model");
  const thinking = only("thinking");
  const skill = only("skill");
  const extensions = (given.get("extension") ?? []).map((entry) =>
    resolve(entry),
  );
  return {
    arms: arm === "both" ? ["mcp", "cli"] : [arm],
    repeat,
    timeoutMs: timeout * 1000,
    taskIds: wanted,
    ...(skill === undefined ? {} : { skill: resolve(skill) }),
    extensions,
    model: {
      ...(provider === undefined ? {} : { provider }),
      ...(model === undefined ? {} : { model }),
      ...(thinking === undefined ? {} : { thinking }),
    },
  };
}
