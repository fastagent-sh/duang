import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** One call of a tool that the agent made, and what came back. */
export interface ToolCall {
  readonly name: string;
  readonly arguments: unknown;
  /** The text of the result; empty when the tool gave none. */
  readonly result: string;
  readonly isError: boolean;
}

/** What one run of the agent did. */
export interface Run {
  readonly toolCalls: readonly ToolCall[];
  /** What the agent said last, which is the answer to the person. */
  readonly answer: string;
  readonly tokens: number;
  readonly costUsd: number;
  /** Isolated working directory the agent ran in (for checking files it saved). */
  readonly workspace?: string;
}

interface Message {
  readonly role: string;
  readonly content?: unknown;
  readonly toolCallId?: string;
  readonly isError?: boolean;
  readonly stopReason?: string;
  readonly errorMessage?: string;
  readonly usage?: { totalTokens?: number; cost?: { total?: number } };
}

const textOf = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .filter((part) => part?.type === "text")
        .map((part) => String(part.text))
        .join("")
    : "";

/**
 * What the agent did, from the events `pi --mode json` wrote: one JSON object a line, of which
 * the finished messages are all that is read.
 */
export function parseRun(jsonl: string): Run {
  const messages = jsonl
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as { type: string; message?: Message })
    .filter((event) => event.type === "message_end" && event.message)
    .map((event) => event.message as Message);
  const results = new Map(
    messages
      .filter((message) => message.role === "toolResult")
      .map((message) => [message.toolCallId, message]),
  );
  const toolCalls = messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) =>
      Array.isArray(message.content) ? message.content : [],
    )
    .filter((part) => part?.type === "toolCall")
    .map((part): ToolCall => {
      const result = results.get(part.id);
      return {
        name: String(part.name),
        arguments: part.arguments,
        result: textOf(result?.content),
        isError: result?.isError === true,
      };
    });
  const assistant = messages.filter((message) => message.role === "assistant");
  const last = assistant.at(-1);
  if (last?.stopReason === "error") {
    throw new Error(last.errorMessage ?? "assistant stopped with error");
  }
  return {
    toolCalls,
    answer: textOf(last?.content).trim(),
    tokens: assistant.reduce(
      (sum, message) => sum + (message.usage?.totalTokens ?? 0),
      0,
    ),
    costUsd: assistant.reduce(
      (sum, message) => sum + (message.usage?.cost?.total ?? 0),
      0,
    ),
  };
}

/** The model the agent is run with, taken from the person's own pi unless it is given. */
export interface Model {
  readonly provider: string;
  readonly model: string;
  readonly thinking: string;
}

export function modelFromSettings(overrides: Partial<Model> = {}): Model {
  const folder =
    process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi/agent");
  const settings = JSON.parse(
    readFileSync(join(folder, "settings.json"), "utf8"),
  ) as { defaultProvider?: string; defaultModel?: string };
  const provider = overrides.provider ?? settings.defaultProvider;
  const model = overrides.model ?? settings.defaultModel;
  if (provider === undefined || model === undefined)
    throw new Error(
      "No model: set one in pi, or give --provider and --model to the evaluations",
    );
  return { provider, model, thinking: overrides.thinking ?? "medium" };
}

/** How the agent reaches duang. */
export type Arm = "mcp" | "cli";

/**
 * What an agent is told of duang before it is asked anything, which is only that it has it: how to
 * use it is what the tools and the command have to say themselves.
 */
export const INTRODUCTION: Record<Arm, string> = {
  mcp: "You have the duang tools, which are already signed in.",
  cli: "You have the `duang` command-line tool on this machine, which is already signed in.",
};

export interface PiOptions {
  readonly arm: Arm;
  readonly model: Model;
  /** Where duang is, and the key of the team the agent acts for. */
  readonly duang: { readonly origin: string; readonly key: string };
  /** A folder with the built `duang` command, for the `cli` arm. */
  readonly cliFolder?: string;
  readonly prompt: string;
  readonly timeoutMs: number;
  /** The `SKILL.md` of a skill the agent is given. */
  readonly skill?: string;
  /** Extra `pi` extensions (for example, a custom model provider) loaded into the isolated run. */
  readonly extensions?: readonly string[];
}

/**
 * What `pi` is told to give the agent a skill, and the way to read it: `pi` shows an agent only a
 * skill's name and description, and the agent reads the rest from its file, which it can only do
 * with a tool that reads. Nothing is added for an agent that has no skill.
 */
export function skillArguments(skill: string | undefined): {
  readonly flags: string[];
  readonly tool: string | undefined;
} {
  return skill === undefined
    ? { flags: [], tool: undefined }
    : { flags: ["--skill", skill], tool: "read" };
}

/**
 * Runs `pi` once, alone: with nothing of the person's own (extensions, skills, context files,
 * sessions) and only the way to duang that the arm names. Its login is the person's, linked into
 * a folder of its own so that nothing else in their pi is read.
 */
export async function runPi(options: PiOptions): Promise<Run> {
  const home = join(tmpdir(), `duang-evals-${crypto.randomUUID()}`);
  const work = join(home, "work");
  mkdirSync(work, { recursive: true });
  const own = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi/agent");
  for (const file of [
    "auth.json",
    "antigravity-accounts.json",
    "oauth-accounts.json",
    "models.json",
    "models-store.json",
  ]) {
    const source = join(own, file);
    if (existsSync(source)) symlinkSync(source, join(home, file));
  }
  writeFileSync(join(home, "settings.json"), "{}");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PI_CODING_AGENT_DIR: home,
  };
  const args = [
    "--mode",
    "json",
    "--no-session",
    "-ns",
    "-np",
    "-nc",
    "--provider",
    options.model.provider,
    "--model",
    options.model.model,
    "--thinking",
    options.model.thinking,
  ];
  const skill = skillArguments(options.skill);
  const tools = (names: string) =>
    skill.tool === undefined ? names : `${names},${skill.tool}`;
  args.push(...skill.flags);
  const extraExtensions = (options.extensions ?? []).flatMap((ext) => [
    "-e",
    ext,
  ]);
  if (options.arm === "mcp") {
    writeFileSync(
      join(home, "mcp.json"),
      JSON.stringify({
        mcpServers: {
          duang: {
            url: `${options.duang.origin}/mcp`,
            // Declared to the model as its own tools, as a host such as Claude or Cursor does.
            exposure: "direct",
            // The key is of a team in a database that is dropped after the run.
            headers: { Authorization: `Bearer ${options.duang.key}` },
          },
        },
      }),
    );
    args.push(
      "-ne",
      "-e",
      "builtin:mcp",
      ...extraExtensions,
      "--tools",
      tools("mcp__duang__*"),
    );
  } else {
    if (options.cliFolder === undefined)
      throw new Error("The cli arm needs the folder of the built command");
    env.PATH = `${options.cliFolder}:${process.env.PATH ?? ""}`;
    env.DUANG_API_URL = options.duang.origin;
    env.DUANG_API_KEY = options.duang.key;
    env.DUANG_CONFIG_DIR = join(home, "duang");
    args.push("-ne", ...extraExtensions, "--no-mcp", "--tools", tools("bash"));
  }
  args.push(`${INTRODUCTION[options.arm]}\n\n${options.prompt}`);

  const child = spawn("pi", args, {
    cwd: work,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  let err = "";
  child.stdout.on("data", (chunk) => {
    out += chunk;
  });
  child.stderr.on("data", (chunk) => {
    err += chunk;
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), options.timeoutMs);
  const code = await new Promise<number | null>((resolve) =>
    child.once("close", (status) => resolve(status)),
  );
  clearTimeout(timer);
  if (code !== 0)
    throw new Error(
      `pi ended with ${code}${err.trim() === "" ? "" : `: ${err.trim().slice(0, 400)}`}`,
    );
  return { ...parseRun(out), workspace: work };
}
