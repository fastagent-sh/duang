import { compileProvider } from "@duang-ai/engine/compile";
import type { Provider } from "@duang-ai/engine/definition";
import type { PreparedRequest } from "@duang-ai/engine/request";
import { localKeyWrapper } from "../../src/credentials/local-key";
import type {
  SecretStore,
  StoredDataKey,
  StoredSecret,
  StoredTeamOAuthApp,
} from "../../src/credentials/secret-store";
import {
  createVault,
  type VaultDependencies,
} from "../../src/credentials/vault";
import type { ProviderDirectory } from "../../src/providers/directory";

/** Keeps what a database would, so a test can read it back as someone with the database could. */
export class MemorySecrets implements SecretStore {
  readonly dataKeys = new Map<string, StoredDataKey>();
  readonly rows = new Map<string, StoredSecret>();
  readonly oauthApps = new Map<string, StoredTeamOAuthApp>();
  async dataKey(teamId: string) {
    return this.dataKeys.get(teamId);
  }
  async putDataKey(teamId: string, key: StoredDataKey) {
    if (!this.dataKeys.has(teamId)) this.dataKeys.set(teamId, key);
    return this.dataKeys.get(teamId) as StoredDataKey;
  }
  async put(secret: StoredSecret) {
    this.rows.set(secret.ref, secret);
  }
  async get(teamId: string, ref: string) {
    const row = this.rows.get(ref);
    return row?.teamId === teamId ? row : undefined;
  }
  async delete(teamId: string, ref: string) {
    if (this.rows.get(ref)?.teamId === teamId) this.rows.delete(ref);
  }
  /** Each secret is held by one renewal at a time, as a row lock would hold it. */
  readonly #held = new Map<string, Promise<unknown>>();
  async renew<T>(
    teamId: string,
    ref: string,
    work: Parameters<SecretStore["renew"]>[2],
  ): Promise<T> {
    const before = this.#held.get(ref) ?? Promise.resolve();
    const run = before
      .catch(() => {})
      .then(async () => {
        const held = await this.get(teamId, ref);
        return work(held, async (next) => {
          if (held === undefined) return;
          const { accessExpiresAt: _, ...rest } = held;
          this.rows.set(ref, { ...rest, ...next });
        });
      });
    this.#held.set(ref, run);
    return run as Promise<T>;
  }
  async getOAuthApp(teamId: string, app: string) {
    return this.oauthApps.get(`${teamId}\0${app}`);
  }
  async putOAuthApp(record: StoredTeamOAuthApp) {
    this.oauthApps.set(`${record.teamId}\0${record.app}`, record);
  }
  async deleteOAuthApp(teamId: string, app: string) {
    this.oauthApps.delete(`${teamId}\0${app}`);
  }
}

export const HUNTER: Provider = compileProvider({
  name: "hunter",
  hosts: ["https://api.hunter.io/v2"],
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: [],
});

export const directory: ProviderDirectory = {
  async find(_team, name) {
    return name === HUNTER.name
      ? { provider: HUNTER, source: "catalog" }
      : undefined;
  },
  async list() {
    return [{ provider: HUNTER, source: "catalog" }];
  },
};

export function base64Key(fill: number): string {
  return btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
}

export const request = (url: string): PreparedRequest => ({
  provider: "hunter",
  method: "GET",
  url,
  headers: {},
});

export async function vaultWith(
  store: SecretStore,
  fetch: (request: Request) => Promise<Response>,
  keys = `k1:${base64Key(1)}`,
  providers: ProviderDirectory = directory,
  more: Pick<VaultDependencies, "oauthApps" | "now"> = {},
) {
  return createVault({
    store,
    keyWrapper: await localKeyWrapper(keys),
    providers,
    destinations: { ports: [443] },
    fetch,
    ...more,
  });
}
