import type { CredentialFile } from "./io";

export interface Device {
  readonly key: string;
  readonly key_id: string;
  readonly team_id: string;
  readonly team_name: string;
}

export interface Ticket {
  /** Kept here and shown nowhere: it is what the server is asked with, and no credential. */
  readonly device_code: string;
  readonly user_code: string;
  readonly verification_uri: string;
  readonly verification_uri_complete: string;
  readonly expires_at: number;
  /** Seconds the server asks a device to leave between two checks. */
  readonly interval: number;
  /** Milliseconds since the epoch before which the server is not asked again. */
  readonly next_check_at: number;
  /** Failed checks in a row, for the pause before the next. */
  readonly failures: number;
  /** What was saved when the key was, so that checking again says the same and asks nothing. */
  readonly authorized?: {
    readonly team_id: string;
    readonly team_name: string;
    readonly key_id: string;
  };
}

interface OriginEntry {
  readonly device?: Device;
  readonly tickets: Readonly<Record<string, Ticket>>;
}

interface Document {
  readonly version: 1;
  readonly origins: Readonly<Record<string, OriginEntry>>;
  /** The server last signed in to, which a command uses when it is not told of one. */
  readonly current?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isDevice(value: unknown): value is Device {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.key_id === "string" &&
    typeof value.team_id === "string" &&
    typeof value.team_name === "string"
  );
}

function isTicket(value: unknown): value is Ticket {
  if (!isRecord(value)) return false;
  if (
    typeof value.device_code !== "string" ||
    typeof value.user_code !== "string" ||
    typeof value.verification_uri !== "string" ||
    typeof value.verification_uri_complete !== "string" ||
    !isFiniteNumber(value.expires_at) ||
    !isFiniteNumber(value.interval) ||
    !isFiniteNumber(value.next_check_at) ||
    !isFiniteNumber(value.failures)
  ) {
    return false;
  }
  if (value.authorized !== undefined) {
    if (
      !isRecord(value.authorized) ||
      typeof value.authorized.team_id !== "string" ||
      typeof value.authorized.team_name !== "string" ||
      typeof value.authorized.key_id !== "string"
    ) {
      return false;
    }
  }
  return true;
}

function isOriginEntry(value: unknown): value is OriginEntry {
  if (!isRecord(value) || !isRecord(value.tickets)) return false;
  if (value.device !== undefined && !isDevice(value.device)) return false;
  return Object.values(value.tickets).every(isTicket);
}

function parseDocument(value: unknown): Document | undefined {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.origins))
    return undefined;
  if (value.current !== undefined && typeof value.current !== "string")
    return undefined;
  if (!Object.values(value.origins).every(isOriginEntry)) return undefined;
  return value as unknown as Document;
}

/** The credentials file could not be read or written, so that nothing was changed or the file is not trusted. */
export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/**
 * What the command line keeps on the machine, by the origin of the server it is for: the key a
 * device was given, and the requests still waiting for their person. Nothing kept for one origin
 * is ever sent to another.
 */
export class Credentials {
  readonly #file: CredentialFile;

  constructor(file: CredentialFile) {
    this.#file = file;
  }

  async #load(): Promise<Document> {
    const text = await this.#file.read();
    if (text === undefined) return { version: 1, origins: {} };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new StorageError("The credentials file is not readable");
    }
    const checked = parseDocument(parsed);
    if (checked === undefined)
      throw new StorageError(
        "The credentials file is not one this version reads",
      );
    return checked;
  }

  /**
   * Reads what is kept, lets `change` derive the next origin entry, and writes it back whole. The
   * server last signed in to is `origin` once a key for it is kept.
   */
  async #update(
    origin: string,
    change: (kept: OriginEntry) => OriginEntry,
    signedIn = false,
  ): Promise<void> {
    const apply = async () => {
      const all = await this.#load();
      const kept: OriginEntry = all.origins[origin] ?? { tickets: {} };
      const next = change(kept);
      const empty =
        next.device === undefined && Object.keys(next.tickets).length === 0;
      const origins: Record<string, OriginEntry> = { ...all.origins };
      if (empty) delete origins[origin];
      else origins[origin] = next;
      const current = signedIn ? origin : all.current;
      const document: Document = {
        version: 1,
        origins,
        ...(current === undefined ? {} : { current }),
      };
      await this.#file.write(`${JSON.stringify(document, null, 2)}\n`);
    };
    if (this.#file.withLock !== undefined) {
      await this.#file.withLock(apply);
      return;
    }
    await apply();
  }

  /** The server last signed in to, while its key is kept. */
  async current(): Promise<string | undefined> {
    const all = await this.#load();
    return all.current !== undefined &&
      all.origins[all.current]?.device !== undefined
      ? all.current
      : undefined;
  }

  /** The server a request to sign in was made to, by its ticket. */
  async originOfTicket(name: string): Promise<string | undefined> {
    const all = await this.#load();
    return Object.keys(all.origins).find(
      (origin) => all.origins[origin]?.tickets[name] !== undefined,
    );
  }

  async device(origin: string): Promise<Device | undefined> {
    return (await this.#load()).origins[origin]?.device;
  }

  async ticket(origin: string, name: string): Promise<Ticket | undefined> {
    return (await this.#load()).origins[origin]?.tickets[name];
  }

  async saveTicket(origin: string, name: string, kept: Ticket): Promise<void> {
    await this.#update(origin, (entry) => ({
      ...entry,
      tickets: { ...entry.tickets, [name]: kept },
    }));
  }

  async dropTicket(origin: string, name: string): Promise<void> {
    await this.#update(origin, (entry) => {
      const { [name]: _, ...tickets } = entry.tickets;
      return { ...entry, tickets };
    });
  }

  /**
   * Keeps the key a device was given, and marks the request that it came from as authorized, in
   * one write: whoever sees the one sees the other, and the key is never reported as saved
   * before it is.
   */
  async saveDevice(
    origin: string,
    name: string,
    given: Device,
    kept: Ticket,
  ): Promise<void> {
    await this.#update(
      origin,
      (entry) => ({
        device: given,
        tickets: { ...entry.tickets, [name]: kept },
      }),
      true,
    );
  }

  async dropDevice(origin: string): Promise<void> {
    await this.#update(origin, (entry) => ({ tickets: entry.tickets }));
  }
}
