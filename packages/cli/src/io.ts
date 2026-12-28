/** Where the command line writes, which is not always a terminal. */
export interface Output {
  write(text: string): void;
  readonly isTTY: boolean;
}

/**
 * The credentials file, as the machine keeps it: what is written is made whole or not at all, and
 * is readable by the person alone. An implementation that cannot promise that refuses.
 */
export interface CredentialFile {
  /** Undefined when nothing was saved yet. */
  read(): Promise<string | undefined>;
  write(contents: string): Promise<void>;
  /** Serializes concurrent read-modify-write updates across processes when supported. */
  withLock?<T>(run: () => Promise<T>): Promise<T>;
}

/** What the command line does that depends on the machine it is on, so that the rest does not. */
export interface Io {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stdout: Output;
  readonly stderr: Output;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  readonly sleep: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
  readonly credentials: CredentialFile;
  /** Tries to show a page to the person; says whether it was tried, and why not when it was not. */
  readonly open: (url: string) => Promise<{ opened: boolean; reason?: string }>;
  /** What a person gave to be read: standard input, or a file. */
  readonly readText: (
    source: { readonly stdin: true } | { readonly file: string },
  ) => Promise<string>;
  /** Writes UTF-8 text to a file (used by `--output` and completion cache). */
  readonly writeText?: (
    file: string,
    contents: string,
    options?: { readonly ensureDir?: boolean },
  ) => Promise<void>;
  /** Verifies that `file`'s parent directory exists and is writable before spending money on a call. */
  readonly checkWritable?: (file: string) => Promise<void>;
  /** Directory for ephemeral user cache files such as shell completion metadata. */
  readonly cacheDir?: () => string;
  /** User home directory used to locate installed agent skills (e.g. ~/.agents/skills/duang). */
  readonly homeDir?: () => string;
  /** Reads a UTF-8 file if it exists, returning undefined when absent. */
  readonly readFileIfExists?: (file: string) => Promise<string | undefined>;
  /** Bundled duang skill files for `duang skill sync` (overrides compile-time bundle in source/test runs). */
  readonly bundledSkill?: () => Promise<
    { readonly skillMd: string; readonly commandLineRefMd: string } | undefined
  >;
  /** Overrides the active CLI version in tests. */
  readonly cliVersion?: string;
  /** What the machine is called, to tell its devices apart. */
  readonly hostname: () => string;
  /** Subscribes to process interruption signals while waiting on long-running calls. */
  readonly onSignal?: (
    signal: "SIGINT" | "SIGTERM",
    listener: () => void,
  ) => () => void;
  /**
   * Waits for Enter on an interactive terminal; resolves `true` on Enter, `false` on EOF or abort.
   * Undefined when stdin is not a TTY so non-interactive sessions never block on input.
   */
  readonly waitForEnter?: (signal?: AbortSignal) => Promise<boolean>;
}
