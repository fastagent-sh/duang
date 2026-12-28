import type { Io } from "./io";

export interface Style {
  readonly enabled: boolean;
  bold(text: string): string;
  dim(text: string): string;
  cyan(text: string): string;
  green(text: string): string;
  yellow(text: string): string;
  red(text: string): string;
}

const wrap =
  (open: string, close: string) =>
  (text: string): string =>
    text === "" ? "" : `${open}${text}${close}`;

const identity = (text: string): string => text;

export function colorsEnabled(
  isTTY: boolean,
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "0") return true;
  if (!isTTY) return false;
  if (env.TERM === "dumb") return false;
  return true;
}

export function makeStyle(enabled: boolean): Style {
  if (!enabled) {
    return {
      enabled: false,
      bold: identity,
      dim: identity,
      cyan: identity,
      green: identity,
      yellow: identity,
      red: identity,
    };
  }
  return {
    enabled: true,
    bold: wrap("\x1b[1m", "\x1b[22m"),
    dim: wrap("\x1b[2m", "\x1b[22m"),
    cyan: wrap("\x1b[36m", "\x1b[39m"),
    green: wrap("\x1b[32m", "\x1b[39m"),
    yellow: wrap("\x1b[33m", "\x1b[39m"),
    red: wrap("\x1b[31m", "\x1b[39m"),
  };
}

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

export interface Spinner {
  stop(): void;
}

/**
 * Displays a live spinner on stderr when running interactively at a TTY, or writes a single static
 * line when `human` is true without a TTY stderr (e.g. tests). Always clears the spinner line on
 * `stop()` so final output stays clean.
 */
export function startSpinner(
  io: Io,
  human: boolean,
  style: Style,
  message: string,
): Spinner {
  if (!human) return { stop() {} };
  if (!io.stderr.isTTY) {
    io.stderr.write(`${message}\n`);
    return { stop() {} };
  }
  const started = io.now();
  let frame = 0;
  const draw = () => {
    const elapsed = Math.floor((io.now() - started) / 1000);
    const glyph = style.cyan(FRAMES[frame % FRAMES.length] as string);
    const suffix = elapsed > 0 ? style.dim(` (${elapsed}s)`) : "";
    io.stderr.write(`\r\x1b[2K${glyph} ${message}${suffix}`);
    frame++;
  };
  draw();
  const timer = setInterval(draw, 80);
  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      io.stderr.write("\r\x1b[2K");
    },
  };
}
