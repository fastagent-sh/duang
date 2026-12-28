import {
  Command as CommanderCommand,
  CommanderError,
  type Option as CommanderOption,
} from "commander";
import { type CommandMeta, type Context, unreachable } from "./command";
import { commandRegistrars } from "./commands";
import { Credentials, StorageError } from "./credentials";
import { UsageError } from "./errors";
import { Unreachable } from "./http";
import type { Io } from "./io";
import { compileSelector, written } from "./jq";
import { LoginFailure, NetworkFailure } from "./login";
import { apiOrigin, DEFAULT_ORIGIN } from "./origin";
import { EXIT, failure, type Outcome } from "./outcome";
import { detectOutdatedSkills } from "./skill";
import { colorsEnabled, makeStyle } from "./style";
import { VERSION } from "./version";

export { VERSION } from "./version";

const SKIP_SKILL_DRIFT_COMMANDS = new Set([
  "skill",
  "completion",
  "__complete",
  "manifest",
  "version",
  "help",
]);

function topLevelCommandName(command: CommanderCommand): string {
  let current = command;
  while (current.parent !== null && current.parent.parent !== null) {
    current = current.parent;
  }
  return current.name();
}

interface GlobalOptions {
  readonly json?: boolean;
  readonly apiUrl?: string;
  readonly jq?: string;
  readonly verbose?: boolean;
  readonly version?: boolean;
}

function render(outcome: Outcome, text: boolean): string {
  return text
    ? `${outcome.text ?? JSON.stringify(outcome.value, null, 2)}\n`
    : `${JSON.stringify(outcome.value)}\n`;
}

function optionManifest(options: readonly CommanderOption[]) {
  return options
    .filter((option) => !option.hidden)
    .map((option) => {
      const long = option.long ?? option.flags;
      const valueMatch = /[<[]([^>\]]+)[>\]]/.exec(option.flags);
      return {
        name: long,
        type: option.required || option.optional ? "string" : "boolean",
        ...(valueMatch === null ? {} : { value: valueMatch[1] }),
        ...(option.short === undefined ? {} : { short: option.short }),
        ...(option.variadic || option.parseArg !== undefined
          ? { repeatable: true }
          : {}),
        description: option.description,
      };
    });
}

function collectLeafCommands(
  parent: CommanderCommand,
  prefix: readonly string[],
): { readonly path: string; readonly command: CommanderCommand }[] {
  const result: {
    readonly path: string;
    readonly command: CommanderCommand;
  }[] = [];
  for (const sub of parent.commands) {
    if (sub.name() === "help" || sub.name().startsWith("__")) continue;
    const path = [...prefix, sub.name()];
    if (sub.commands.length > 0) {
      result.push(...collectLeafCommands(sub, path));
    } else {
      result.push({ path: path.join(" "), command: sub });
    }
  }
  return result;
}

function buildManifest(
  program: CommanderCommand,
  metaMap: ReadonlyMap<CommanderCommand, CommandMeta>,
): unknown {
  const leaves = collectLeafCommands(program, []);
  return {
    name: "duang",
    version: VERSION,
    default_api_url: DEFAULT_ORIGIN,
    streams: {
      stdout:
        "The result on exit 0 only: readable text, a single JSON object with --json, selected lines with --jq. Empty on non-zero exit.",
      stderr:
        "All errors on non-zero exit (readable text; a single JSON object with --json or --jq), plus progress at a terminal and --verbose diagnostics.",
    },
    global_options: optionManifest(program.options),
    environment: {
      DUANG_API_URL: `The server URL (origin only) to use; the server last signed in to, or ${DEFAULT_ORIGIN}, when it is not given.`,
      DUANG_API_KEY:
        "A team key to use instead of what `duang login` saved; when it is given and the server does not accept it, nothing else is tried.",
    },
    exit_codes: {
      "0": "Success, no result, or a request that was only made.",
      "1": "Failure not named below.",
      "2": "The command was used wrongly.",
      "3": "The input must be fixed.",
      "4": "A person has to act: sign in, connect an account, or approve.",
      "5": "Trying again, or another provider, may work.",
      "6": "Waiting ran out while the work goes on.",
      "130": "Interrupted while waiting; the remote call continues.",
    },
    commands: leaves.map(({ path, command }) => {
      const usage = command.usage();
      const meta = metaMap.get(command);
      return {
        name: path,
        summary: command.description(),
        usage: `duang ${path}${usage === "" || usage === "[options]" ? "" : ` ${usage}`}`,
        options: optionManifest(command.options),
        examples: meta?.examples ?? [],
      };
    }),
  };
}

/**
 * Resolves the deepest commander command referenced by `argv` so unknown-option and missing-argument
 * hints match the subcommand the user actually invoked.
 */
function targetCommand(
  program: CommanderCommand,
  argv: readonly string[],
): CommanderCommand {
  let current = program;
  const globalValued = new Set(["--api-url", "--jq"]);
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i] as string;
    if (word === "--") break;
    if (globalValued.has(word)) {
      i++;
      continue;
    }
    if (word.startsWith("-")) continue;
    const child = current.commands.find(
      (cmd) => cmd.name() === word || cmd.aliases().includes(word),
    );
    if (child === undefined) break;
    current = child;
  }
  return current;
}

/**
 * Inspects argv before parsing finishes so `--json`, `--verbose`, and `--jq` still shape error
 * formatting when commander rejects an unknown option or subcommand early.
 */
function earlyOutputHints(argv: readonly string[]): {
  readonly json: boolean;
  readonly verbose: boolean;
  readonly hasJq: boolean;
} {
  let json = false;
  let verbose = false;
  let hasJq = false;
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i] as string;
    if (word === "--") break;
    if (word === "--json") json = true;
    else if (word === "--verbose") verbose = true;
    else if (word === "--jq" || word.startsWith("--jq=")) hasJq = true;
  }
  return { json, verbose, hasJq };
}

function cleanCommanderMessage(message: string): string {
  return message.replace(/^error:\s*/i, "").trim();
}

/**
 * Runs one command line, and says how it ended as an exit status.
 * On exit 0, results go to stdout. On any non-zero exit, stdout stays empty and errors go to
 * stderr (as one JSON object with `--json` or `--jq`). What is written is text unless JSON is
 * asked for, at a terminal or not: whether a person is at a terminal decides only whether a
 * command waits for them and shows progress, and whether text has colors.
 */
export async function run(argv: readonly string[], io: Io): Promise<number> {
  const hints = earlyOutputHints(argv);
  let text = !hints.json && !hints.hasJq;
  let human = io.stdout.isTTY && text;
  let verbose = hints.verbose;
  let select: ((value: unknown) => unknown[]) | undefined;
  let exitCode: number = EXIT.ok;
  let handled = false;
  let capturedStderr = "";

  const helpStyle = makeStyle(colorsEnabled(io.stdout.isTTY, io.env));

  const finish = (outcome: Outcome): number => {
    handled = true;
    if (outcome.exit !== EXIT.ok) {
      io.stderr.write(render(outcome, text));
      exitCode = outcome.exit;
      return outcome.exit;
    }
    if (select !== undefined && outcome.skipJq !== true) {
      try {
        io.stdout.write(written(select(outcome.value)));
      } catch (error) {
        if (!(error instanceof UsageError)) throw error;
        io.stderr.write(
          `${JSON.stringify({ error: { code: "usage", message: error.message } })}\n`,
        );
        exitCode = EXIT.usage;
        return EXIT.usage;
      }
      exitCode = outcome.exit;
      return outcome.exit;
    }
    io.stdout.write(render(outcome, text));
    exitCode = outcome.exit;
    return outcome.exit;
  };

  const versionOutcome = (): Outcome => ({
    exit: EXIT.ok,
    value: { version: VERSION },
    text: `duang ${VERSION}`,
  });

  const metaMap = new Map<CommanderCommand, CommandMeta>();
  const setMeta = (command: CommanderCommand, meta: CommandMeta) => {
    metaMap.set(command, meta);
    if (meta.examples.length > 0) {
      command.addHelpText(
        "after",
        `\n${helpStyle.bold("Examples:")}\n${meta.examples.map((example) => `  ${helpStyle.cyan(example)}`).join("\n")}`,
      );
    }
  };

  const applyGlobals = (
    globals: GlobalOptions,
    allowVersion: boolean,
  ): void => {
    if (globals.json === true) {
      text = false;
      human = false;
    }
    if (globals.verbose === true) verbose = true;
    if (globals.jq !== undefined) {
      select = compileSelector(globals.jq);
      text = false;
      human = false;
    }
    if (!allowVersion && globals.version === true) {
      throw new UsageError("--version is used without a command");
    }
  };

  const execute = async (
    command: CommanderCommand,
    fn: (context: Context) => Promise<Outcome>,
  ): Promise<void> => {
    const globals = command.optsWithGlobals<GlobalOptions>();
    applyGlobals(globals, false);
    const credentials = new Credentials(io.credentials);
    const saidOrigin = () => {
      const given = globals.apiUrl;
      return given === undefined &&
        (io.env.DUANG_API_URL === undefined || io.env.DUANG_API_URL === "")
        ? undefined
        : apiOrigin(io.env, given);
    };
    const style = makeStyle(human && colorsEnabled(io.stdout.isTTY, io.env));
    const context: Context = {
      io,
      credentials,
      saidOrigin,
      origin: async () => {
        const said = saidOrigin();
        if (said !== undefined) return said;
        const key = io.env.DUANG_API_KEY;
        if (key !== undefined && key !== "") return DEFAULT_ORIGIN;
        return (await credentials.current()) ?? DEFAULT_ORIGIN;
      },
      human,
      verbose,
      style,
    };
    const code = finish(await fn(context));
    if (
      code === EXIT.ok &&
      !SKIP_SKILL_DRIFT_COMMANDS.has(topLevelCommandName(command))
    ) {
      const activeVersion = io.cliVersion ?? VERSION;
      const outdated = await detectOutdatedSkills(io, activeVersion);
      if (outdated.length > 0) {
        const versions = [
          ...new Set(outdated.map((entry) => entry.installedVersion)),
        ].join(", ");
        io.stderr.write(
          `Note: local duang skill (${versions}) is out of date with CLI (${activeVersion}). Run \`duang skill sync\` to update.\n`,
        );
      }
    }
  };

  const program = new CommanderCommand("duang")
    .usage("<command> [options]")
    .description("Find, inspect, and call external data services and apps.")
    .option("--json", "Output one JSON object with everything, for programs")
    .option("--api-url <url>", `API server origin (default: ${DEFAULT_ORIGIN})`)
    .option("--jq <selector>", "Pick fields from JSON output (e.g. .output)")
    .option("--verbose", "Log HTTP request summaries to stderr")
    .option("-V, --version", "Print the CLI version")
    .helpOption("-h, --help", "Show help for a command")
    .helpCommand(false)
    .addHelpText(
      "after",
      `\n${helpStyle.dim("Start with `duang discover`, then `duang inspect <id>`, then `duang call <id>`.\nA program or an agent that reads a result adds `--json`.\nRun `duang <command> --help` for options and examples.")}`,
    );

  for (const registrar of commandRegistrars) {
    registrar.register(program, { execute, setMeta });
  }

  const manifestCmd = program
    .command("manifest")
    .helpGroup("Other Commands:")
    .description("Print machine-readable CLI schema")
    .action(async (_opts: unknown, cmd: CommanderCommand) => {
      await execute(cmd, async () => {
        const doc = buildManifest(program, metaMap);
        return {
          exit: EXIT.ok,
          value: doc,
          text: JSON.stringify(doc, null, 2),
        };
      });
    });
  setMeta(manifestCmd, { examples: ["duang manifest"] });

  const versionCmd = program
    .command("version")
    .helpGroup("Other Commands:")
    .description("Print the CLI version")
    .action((_opts: unknown, cmd: CommanderCommand) => {
      const globals = cmd.optsWithGlobals<GlobalOptions>();
      applyGlobals(globals, true);
      finish(versionOutcome());
    });
  setMeta(versionCmd, { examples: ["duang version"] });

  program
    .command("help [command...]")
    .helpGroup("Other Commands:")
    .description("Show help for a command")
    .action(
      (parts: readonly string[], _opts: unknown, cmd: CommanderCommand) => {
        const globals = cmd.optsWithGlobals<GlobalOptions>();
        applyGlobals(globals, false);
        let current = program;
        for (const part of parts) {
          const next = current.commands.find(
            (sub) => sub.name() === part || sub.aliases().includes(part),
          );
          if (next === undefined) {
            throw new UsageError(`unknown command '${parts.join(" ")}'`);
          }
          current = next;
        }
        current.outputHelp();
        handled = true;
        exitCode = EXIT.ok;
      },
    );

  const helpConfig = {
    showGlobalOptions: true,
    styleTitle: (str: string) => helpStyle.bold(str),
    styleCommandText: (str: string) => helpStyle.bold(str),
    styleSubcommandText: (str: string) => helpStyle.cyan(str),
    styleOptionText: (str: string) => helpStyle.cyan(str),
    styleArgumentText: (str: string) => helpStyle.yellow(str),
    styleDescriptionText: (str: string) => str,
  };

  // Group commands (`calls`) and the root program intentionally have no `.action()` so commander
  // reports unknown subcommands with `Did you mean ...?` suggestions and prints help when bare.
  const configureTree = (cmd: CommanderCommand) => {
    cmd
      .exitOverride()
      .showSuggestionAfterError(true)
      .showHelpAfterError(false)
      .configureHelp(helpConfig)
      .configureOutput({
        getOutHasColors: () => helpStyle.enabled,
        writeOut: (text) => io.stdout.write(text),
        writeErr: (text) => {
          capturedStderr += text;
        },
        outputError: (text) => {
          capturedStderr += text;
        },
      });
    for (const sub of cmd.commands) {
      configureTree(sub);
    }
  };

  configureTree(program);

  try {
    // Handle standalone `-V` / `--version` (with optional global flags, no subcommand).
    const target = targetCommand(program, argv);
    const hasVersionFlag = argv.some(
      (word, idx) =>
        (word === "-V" || word === "--version") &&
        !argv.slice(0, idx).includes("--"),
    );
    if (hasVersionFlag && target !== program && target !== versionCmd) {
      throw new UsageError("--version is used without a command");
    }
    if (
      hasVersionFlag &&
      target === program &&
      !argv.includes("-h") &&
      !argv.includes("--help")
    ) {
      const withoutVersion = argv.filter(
        (word) => word !== "-V" && word !== "--version",
      );
      await program.parseAsync(["version", ...withoutVersion], {
        from: "user",
      });
      return exitCode;
    }

    await program.parseAsync(argv, { from: "user" });
    if (!handled) {
      program.outputHelp();
      return EXIT.ok;
    }
    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (
        error.code === "commander.helpDisplayed" ||
        error.code === "commander.version"
      ) {
        return EXIT.ok;
      }
      if (
        error.code === "commander.help" &&
        !/^\s*error:/i.test(capturedStderr)
      ) {
        const target = targetCommand(program, argv);
        target.outputHelp();
        return EXIT.ok;
      }
      const target = targetCommand(program, argv);
      const meta = metaMap.get(target);
      if (
        error.code === "commander.missingArgument" &&
        meta?.missingArgumentHint !== undefined
      ) {
        return finish(failure(EXIT.usage, "usage", meta.missingArgumentHint));
      }
      const rawMessage = cleanCommanderMessage(
        capturedStderr !== "" ? capturedStderr : error.message,
      );
      const hintSource =
        error.code === "commander.unknownOption"
          ? meta?.unknownOptionHint
          : undefined;
      const hint =
        typeof hintSource === "function" ? hintSource(rawMessage) : hintSource;
      const message =
        hint === undefined
          ? rawMessage
          : `${/[.!?]$/.test(rawMessage) ? rawMessage : `${rawMessage}.`} ${hint}`;
      if (verbose) io.stderr.write(`${error.stack ?? message}\n`);
      return finish(failure(EXIT.usage, "usage", message));
    }
    if (verbose && error instanceof Error)
      io.stderr.write(`${error.stack ?? error.message}\n`);
    return finish(outcomeOfError(error));
  }
}

function outcomeOfError(error: unknown): Outcome {
  if (error instanceof UsageError)
    return failure(EXIT.usage, "usage", error.message);
  if (error instanceof NetworkFailure) return unreachable(error);
  if (error instanceof Unreachable)
    return failure(EXIT.retry, "unreachable", error.message);
  if (error instanceof StorageError)
    return failure(EXIT.failed, "storage", error.message);
  if (error instanceof LoginFailure)
    return failure(EXIT.failed, "login_failed", error.message);
  return failure(EXIT.failed, "internal", "The command failed.");
}
