import type { Command as CommanderCommand } from "commander";
import {
  type CommandRegistrar,
  keyFor,
  signInRequired,
  unreachable,
  verboseLogger,
} from "./command";
import { UsageError } from "./errors";
import { send, Unreachable } from "./http";
import type { Io } from "./io";
import {
  checkLogin,
  type LoginState,
  logout,
  NetworkFailure,
  requestLogin,
} from "./login";
import { EXIT, failure, type Outcome } from "./outcome";
import { type Style, startSpinner } from "./style";

function describe(state: LoginState, style?: Style): string {
  switch (state.status) {
    case "pending":
      // The ticket and the command that uses it are what a program has to go on with: it cannot
      // wait at a terminal, and without them the sign-in it started cannot be finished.
      return `Open ${style ? style.cyan(state.verification_uri_complete) : state.verification_uri_complete} and approve code ${style ? style.bold(state.user_code) : state.user_code}.\nThen run \`duang login --check ${state.ticket}\` to finish signing in.`;
    case "authorized":
      return `${style ? style.green("Signed in") : "Signed in"} for ${style ? style.bold(state.team_name) : state.team_name}.`;
    case "denied":
      return "The request was denied.";
    case "expired":
      return "The request expired. Run `duang login` again to sign in.";
  }
}

function outcomeOf(state: LoginState, style?: Style): Outcome {
  // A request that is made, waiting or answered is no failure of the command; being turned down
  // or too late is a person's doing, and is said to the caller as that.
  const exit =
    state.status === "denied" || state.status === "expired"
      ? EXIT.humanAction
      : EXIT.ok;
  return { exit, value: state, text: describe(state, style) };
}

async function opened(io: Io, url: string) {
  try {
    const target = new URL(url);
    if (target.protocol !== "https:" && target.protocol !== "http:")
      return { opened: false, reason: "The address is not a web address" };
    return await io.open(target.href);
  } catch {
    return { opened: false, reason: "The browser could not be started" };
  }
}

interface LoginOptions {
  readonly request?: boolean;
  readonly open?: boolean;
  readonly check?: string;
  readonly label?: string;
  readonly browser?: boolean;
}

export const accountCommands: CommandRegistrar = {
  register(program, { execute, setMeta }) {
    const login = program
      .command("login")
      .helpGroup("Account Commands:")
      .description("Sign in this machine to a duang team")
      .option("--request", "Start sign-in and return a ticket without waiting")
      .option("--open", "With --request, also open the approval page")
      .option(
        "--check <ticket>",
        "Check whether a --request ticket was approved",
      )
      .option("--label <name>", "Label for this machine on the approval page")
      .option("--no-browser", "Do not open the browser automatically")
      .action(async (opts: LoginOptions, cmd: CommanderCommand) => {
        await execute(cmd, async (context) => {
          const { io, credentials, style } = context;
          const noBrowser = cmd.getOptionValueSource("browser") === "cli";
          if (opts.check !== undefined) {
            if (
              opts.request === true ||
              opts.open === true ||
              noBrowser ||
              opts.label !== undefined
            )
              throw new UsageError("--check is used alone");
            // A request is checked at the server it was made to, which an agent need not say again.
            const origin =
              context.saidOrigin() ??
              (await credentials.originOfTicket(opts.check)) ??
              (await context.origin());
            return outcomeOf(
              await checkLogin(
                io,
                credentials,
                origin,
                opts.check,
                verboseLogger(context),
              ),
              style,
            );
          }
          if (opts.open === true && opts.request !== true)
            throw new UsageError("--open goes with --request");
          if (noBrowser && opts.request === true)
            throw new UsageError(
              "--no-browser is only for waiting at a terminal, not with --request",
            );
          const origin = await context.origin();
          const nonBlocking = opts.request === true || !context.human;
          const verbose = verboseLogger(context);
          const state = await requestLogin(io, credentials, origin, {
            label: opts.label,
            verbose,
          });
          if (state.status !== "pending") return outcomeOf(state, style);
          if (nonBlocking) {
            const tried =
              opts.open === true
                ? await opened(io, state.verification_uri_complete)
                : undefined;
            return {
              exit: EXIT.ok,
              value: {
                ...state,
                ...(tried === undefined ? {} : { browser: tried }),
              },
              text: describe(state, style),
            };
          }
          // At a terminal: show the one-time code first so the user can read it before the browser
          // steals focus, then wait for Enter to open the browser while polling in parallel.
          let interrupted = false;
          const controller = new AbortController();
          const onStop = () => {
            interrupted = true;
            controller.abort();
          };
          const offInt = io.onSignal?.("SIGINT", onStop);
          const offTerm = io.onSignal?.("SIGTERM", onStop);
          let spinner: ReturnType<typeof startSpinner> | undefined;
          const promptBeforeOpen = !noBrowser && io.waitForEnter !== undefined;
          let browserPrompt: Promise<void> | undefined;
          if (promptBeforeOpen) {
            io.stderr.write(
              `One-time code: ${style.bold(state.user_code)}\nPress Enter to open ${style.cyan(state.verification_uri_complete)} in your browser (Ctrl+C to stop)\n`,
            );
            browserPrompt = io
              .waitForEnter?.(controller.signal)
              .then(async (pressed) => {
                if (!pressed || controller.signal.aborted) return;
                await opened(io, state.verification_uri_complete);
                if (controller.signal.aborted) return;
                spinner = startSpinner(
                  io,
                  context.human,
                  style,
                  "Waiting for approval… (Ctrl+C to stop)",
                );
              });
          } else {
            io.stderr.write(
              `One-time code: ${style.bold(state.user_code)}\nOpen ${style.cyan(state.verification_uri_complete)}\n`,
            );
            if (!noBrowser) await opened(io, state.verification_uri_complete);
            spinner = startSpinner(
              io,
              context.human,
              style,
              "Waiting for approval… (Ctrl+C to stop)",
            );
          }
          let nextCheckAt = state.next_check_at;
          try {
            while (!interrupted) {
              const wait = Date.parse(nextCheckAt) - io.now();
              if (wait > 0) await io.sleep(wait, controller.signal);
              if (interrupted) break;
              try {
                const next = await checkLogin(
                  io,
                  credentials,
                  origin,
                  state.ticket,
                  verbose,
                );
                if (next.status !== "pending") return outcomeOf(next, style);
                nextCheckAt = next.next_check_at;
              } catch (error) {
                // A network that fails is waited out, and never taken for an answer.
                if (!(error instanceof NetworkFailure)) throw error;
                if (error.nextCheckAt !== undefined)
                  nextCheckAt = error.nextCheckAt;
                if (io.now() >= Date.parse(state.expires_at))
                  return outcomeOf({ status: "expired" }, style);
              }
            }
            return failure(
              EXIT.interrupted,
              "interrupted",
              `Interrupted while waiting for approval. Once approved, run \`duang login --check ${state.ticket}\`.`,
              { ticket: state.ticket },
            );
          } finally {
            controller.abort();
            await browserPrompt;
            spinner?.stop();
            offInt?.();
            offTerm?.();
          }
        });
      });
    setMeta(login, {
      examples: [
        "duang login",
        "duang login --request --open",
        "duang login --check tk_AbC123",
      ],
    });

    const logoutCmd = program
      .command("logout")
      .helpGroup("Account Commands:")
      .description("Revoke and remove this machine's saved key")
      .action(async (_opts: Record<string, unknown>, cmd: CommanderCommand) => {
        await execute(cmd, async (context) => {
          const done = await logout(
            context.io,
            context.credentials,
            await context.origin(),
            verboseLogger(context),
          );
          return {
            exit: EXIT.ok,
            value: { status: "signed_out", ...done },
            text: done.revoked
              ? `${context.style.green("Signed out")}, key revoked.`
              : done.key_id === undefined
                ? "This machine was not signed in."
                : "Signed out; the key had already ended.",
          };
        });
      });
    setMeta(logoutCmd, { examples: ["duang logout"] });

    const whoamiCmd = program
      .command("whoami")
      .helpGroup("Account Commands:")
      .description("Show the signed-in team, server, and key source")
      .action(async (_opts: Record<string, unknown>, cmd: CommanderCommand) => {
        await execute(cmd, async (context) => {
          const origin = await context.origin();
          const using = await keyFor(context);
          if (using === undefined) return signInRequired(undefined);
          const answer = await send(context.io, origin, {
            method: "GET",
            path: "/v1/whoami",
            key: using.key,
            verbose: verboseLogger(context),
          }).catch((error: unknown) => {
            if (error instanceof Unreachable)
              return new NetworkFailure(error.message);
            throw error;
          });
          if (answer instanceof NetworkFailure) return unreachable(answer);
          if (answer.status === 401) return signInRequired(using.source);
          const body = answer.body as
            | {
                team_id?: string;
                team_name?: string;
                key_id?: string;
                balance_usd?: string;
              }
            | undefined;
          if (answer.status !== 200 || typeof body?.team_id !== "string")
            return failure(
              EXIT.failed,
              "unexpected_answer",
              "The server did not say who this is.",
            );
          const device = await context.credentials.device(origin);
          const teamName =
            typeof body.team_name === "string" && body.team_name.length > 0
              ? body.team_name
              : using.source === "device" && device?.team_id === body.team_id
                ? device.team_name
                : undefined;
          const balanceUsd =
            typeof body.balance_usd === "string" && body.balance_usd.length > 0
              ? body.balance_usd
              : undefined;
          const { style } = context;
          return {
            exit: EXIT.ok,
            value: {
              team_id: body.team_id,
              ...(teamName === undefined ? {} : { team_name: teamName }),
              key_id: body.key_id,
              source: using.source,
              api_url: origin,
              ...(balanceUsd === undefined ? {} : { balance_usd: balanceUsd }),
            },
            text: `${style.bold(teamName ?? body.team_id)} ${style.dim("at")} ${style.cyan(origin)} ${style.dim(`(key ${body.key_id}, ${using.source}${balanceUsd === undefined ? "" : `, balance $${balanceUsd}`})`)}`,
          };
        });
      });
    setMeta(whoamiCmd, { examples: ["duang whoami"] });
  },
};
