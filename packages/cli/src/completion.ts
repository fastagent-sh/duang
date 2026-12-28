import type { DiscoverResult } from "@duang-ai/api";
import type { Command as CommanderCommand } from "commander";
import { asTeamApi, type CommandRegistrar, type Context } from "./command";
import { UsageError } from "./errors";
import { EXIT } from "./outcome";

const SUPPORTED_SHELLS = ["bash", "zsh", "fish"] as const;
type Shell = (typeof SUPPORTED_SHELLS)[number];

const CALL_STATES = [
  "succeeded",
  "no_result",
  "pending",
  "needs_user_action",
  "failed",
] as const;
const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const;

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_FETCH_TIMEOUT_MS = 2_500;

interface CompletionCache {
  readonly updatedAt: number;
  readonly topics: readonly string[];
  readonly providers: readonly string[];
  readonly capabilities: readonly string[];
}

function isShell(value: string): value is Shell {
  return (SUPPORTED_SHELLS as readonly string[]).includes(value);
}

function completionScript(shell: Shell): string {
  switch (shell) {
    case "bash":
      return `# duang bash completion
# Add to ~/.bashrc: eval "$(duang completion bash)"
_duang_completions() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  local -a words=("\${COMP_WORDS[@]:1:COMP_CWORD}")
  local out
  out="$(duang __complete -- "\${words[@]}" 2>/dev/null)" || return 0
  COMPREPLY=( $(compgen -W "$out" -- "$cur") )
}
complete -F _duang_completions duang`;
    case "zsh":
      return `#compdef duang
# duang zsh completion
# Add to ~/.zshrc: eval "$(duang completion zsh)"
_duang() {
  local -a words candidates
  words=("\${words[@]:2:$((CURRENT - 1))}")
  candidates=("\${(@f)$(duang __complete -- "\${words[@]}" 2>/dev/null)}")
  compadd -a candidates
}
compdef _duang duang`;
    case "fish":
      return `# duang fish completion
# Save to ~/.config/fish/completions/duang.fish or run: duang completion fish | source
function __duang_complete
  set -l tokens (commandline -opc)
  set -l current (commandline -ct)
  set -e tokens[1]
  duang __complete -- $tokens $current 2>/dev/null
end
complete -c duang -f -a '(__duang_complete)'`;
  }
}

function extractCacheFromDiscover(
  result: DiscoverResult,
): Omit<CompletionCache, "updatedAt"> {
  const raw = result as unknown as Record<string, unknown>;
  const topics: string[] = [];
  const providers = new Set<string>();
  const capabilities = new Set<string>();
  const rawTopics = Array.isArray(raw.topics) ? raw.topics : [];
  for (const item of rawTopics) {
    if (item === null || typeof item !== "object") continue;
    const topicObj = item as Record<string, unknown>;
    if (typeof topicObj.topic === "string") topics.push(topicObj.topic);
    if (Array.isArray(topicObj.capabilities)) {
      for (const cap of topicObj.capabilities) {
        if (
          cap !== null &&
          typeof cap === "object" &&
          typeof (cap as Record<string, unknown>).id === "string"
        ) {
          capabilities.add(String((cap as Record<string, unknown>).id));
        }
      }
    }
    if (Array.isArray(topicObj.providers)) {
      for (const prov of topicObj.providers) {
        if (
          prov !== null &&
          typeof prov === "object" &&
          typeof (prov as Record<string, unknown>).name === "string"
        ) {
          providers.add(String((prov as Record<string, unknown>).name));
        }
      }
    }
  }
  return {
    topics: [...new Set(topics)].sort(),
    providers: [...providers].sort(),
    capabilities: [...capabilities].sort(),
  };
}

async function loadCompletionCache(
  context: Context,
): Promise<CompletionCache | undefined> {
  const dir = context.io.cacheDir?.();
  const cachePath = dir === undefined ? undefined : `${dir}/completion.json`;
  const now = context.io.now();
  let cached: CompletionCache | undefined;
  if (cachePath !== undefined) {
    try {
      const raw = await context.io.readText({ file: cachePath });
      const parsed = JSON.parse(raw) as Partial<CompletionCache>;
      if (
        typeof parsed.updatedAt === "number" &&
        Array.isArray(parsed.topics) &&
        Array.isArray(parsed.providers) &&
        Array.isArray(parsed.capabilities)
      ) {
        cached = {
          updatedAt: parsed.updatedAt,
          topics: parsed.topics.map(String),
          providers: parsed.providers.map(String),
          capabilities: parsed.capabilities.map(String),
        };
        if (now - cached.updatedAt < CACHE_TTL_MS) return cached;
      }
    } catch {
      cached = undefined;
    }
  }
  // Best-effort bounded fetch of `/v1/discover`; never fail or hang tab completion.
  try {
    const asked = await asTeamApi<DiscoverResult>(context, {
      method: "GET",
      path: "/v1/discover",
      timeoutMs: CACHE_FETCH_TIMEOUT_MS,
    });
    if (asked.kind === "ok") {
      const fresh: CompletionCache = {
        updatedAt: now,
        ...extractCacheFromDiscover(asked.value),
      };
      if (cachePath !== undefined && context.io.writeText !== undefined) {
        await context.io
          .writeText(cachePath, JSON.stringify(fresh), { ensureDir: true })
          .catch(() => undefined);
      }
      return fresh;
    }
  } catch {
    return cached;
  }
  return cached;
}

function visibleSubcommands(cmd: CommanderCommand): string[] {
  return cmd.commands
    .map((sub) => sub.name())
    .filter((name) => !name.startsWith("__"));
}

function optionFlagsOf(
  program: CommanderCommand,
  cmd: CommanderCommand,
): string[] {
  const flags = new Set<string>();
  for (const opt of [...cmd.options, ...program.options]) {
    if (opt.long !== undefined) flags.add(opt.long);
    if (opt.short !== undefined) flags.add(opt.short);
  }
  return [...flags].sort();
}

function filterPrefix(items: readonly string[], prefix: string): string[] {
  const lower = prefix.toLowerCase();
  return [...new Set(items)]
    .filter((item) => item.toLowerCase().startsWith(lower))
    .sort();
}

async function computeCandidates(
  program: CommanderCommand,
  context: Context,
  words: readonly string[],
): Promise<string[]> {
  const current = words.at(-1) ?? "";
  const prior = words.slice(0, -1);

  // Walk down non-flag tokens to locate active command and subcommand.
  let active: CommanderCommand = program;
  const cmdPath: string[] = [];
  let pendingFlag: string | undefined;
  const positionals: string[] = [];

  for (let i = 0; i < prior.length; i++) {
    const token = prior[i] ?? "";
    if (pendingFlag !== undefined) {
      pendingFlag = undefined;
      continue;
    }
    if (token.startsWith("-")) {
      const opt = [...active.options, ...program.options].find(
        (one) => one.long === token || one.short === token,
      );
      if (opt !== undefined && (opt.required || opt.optional)) {
        pendingFlag = opt.long ?? opt.short;
      }
      continue;
    }
    const sub = active.commands.find(
      (one) => one.name() === token && !one.name().startsWith("__"),
    );
    if (sub !== undefined && positionals.length === 0) {
      active = sub;
      cmdPath.push(sub.name());
    } else {
      positionals.push(token);
    }
  }

  const joined = cmdPath.join(" ");

  // 1. Completing the value of a preceding option flag.
  if (pendingFlag !== undefined) {
    if (pendingFlag === "--state") return filterPrefix(CALL_STATES, current);
    if (pendingFlag === "--method" || pendingFlag === "-X")
      return filterPrefix(HTTP_METHODS, current);
    if (pendingFlag === "--include") return filterPrefix(["data"], current);
    if (pendingFlag === "--provider") {
      const cache = await loadCompletionCache(context);
      return filterPrefix(cache?.providers ?? [], current);
    }
    if (pendingFlag === "--topic") {
      const cache = await loadCompletionCache(context);
      return filterPrefix(cache?.topics ?? [], current);
    }
    if (pendingFlag === "--capability") {
      const cache = await loadCompletionCache(context);
      return filterPrefix(cache?.capabilities ?? [], current);
    }
    return [];
  }

  // 2. Completing an option flag.
  if (current.startsWith("-")) {
    return filterPrefix(optionFlagsOf(program, active), current);
  }

  // 3. Completing top-level command or subcommand names.
  const subs = visibleSubcommands(active);
  if (subs.length > 0 && positionals.length === 0) {
    return filterPrefix(subs, current);
  }

  // 4. Completing command-specific positional arguments.
  if (joined === "completion") {
    return filterPrefix(SUPPORTED_SHELLS, current);
  }
  if (joined === "help") {
    return filterPrefix(visibleSubcommands(program), current);
  }
  if (joined === "discover" && positionals.length === 0) {
    const cache = await loadCompletionCache(context);
    return filterPrefix(
      [...(cache?.topics ?? []), ...(cache?.providers ?? [])],
      current,
    );
  }
  if ((joined === "inspect" || joined === "call") && positionals.length === 0) {
    const cache = await loadCompletionCache(context);
    return filterPrefix(cache?.capabilities ?? [], current);
  }
  if (joined === "accounts connect" && positionals.length === 0) {
    const cache = await loadCompletionCache(context);
    return filterPrefix(cache?.providers ?? [], current);
  }

  return [];
}

export const completionCommands: CommandRegistrar = {
  register(program, { execute, setMeta }) {
    const completion = program
      .command("completion <shell>")
      .helpGroup("Other Commands:")
      .description("Print a shell completion script (bash, zsh, or fish)")
      .action(
        async (rawShell: string, _opts: unknown, cmd: CommanderCommand) => {
          await execute(cmd, async () => {
            const shell = rawShell.trim().toLowerCase();
            if (!isShell(shell))
              throw new UsageError(
                `Unknown shell "${rawShell}". Choose one of: ${SUPPORTED_SHELLS.join(", ")}.`,
              );
            const script = completionScript(shell);
            return {
              exit: EXIT.ok,
              value: { shell, script },
              text: script,
            };
          });
        },
      );
    setMeta(completion, {
      missingArgumentHint:
        "completion requires a shell name: `duang completion bash`, `duang completion zsh`, or `duang completion fish`.",
      examples: [
        'eval "$(duang completion zsh)"',
        'eval "$(duang completion bash)"',
        "duang completion fish | source",
      ],
    });

    // Hidden internal helper invoked by generated shell completion scripts.
    program
      .command("__complete [words...]", { hidden: true })
      .allowUnknownOption(true)
      .action(
        async (
          words: readonly string[],
          _opts: unknown,
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            const candidates = await computeCandidates(program, context, words);
            return {
              exit: EXIT.ok,
              value: { candidates },
              text: candidates.join("\n"),
            };
          });
        },
      );
  },
};
