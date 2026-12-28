import type { Harness, Person } from "./harness";
import { json } from "./teams";

const GRANT = "urn:ietf:params:oauth:grant-type:device_code";

export interface Requested {
  readonly device_code: string;
  readonly user_code: string;
  readonly verification_uri: string;
  readonly verification_uri_complete: string;
  readonly expires_in: number;
  readonly interval: number;
}

export interface DeviceKey {
  readonly access_token: string;
  readonly token_type: string;
  readonly key_id: string;
  readonly team_id: string;
  readonly team_name: string;
}

/** What the command line does, over the wire the server serves it on. */
export class Device {
  requested: Requested | undefined;

  constructor(readonly h: Harness) {}

  get code(): Requested {
    if (this.requested === undefined) throw new Error("Nothing was requested");
    return this.requested;
  }

  async request(
    body: Record<string, unknown> = { device_label: "Alice's laptop" },
  ): Promise<Response> {
    const response = await this.h.post("/api/auth/device/code", body, {
      origin: null,
    });
    if (response.status === 200)
      this.requested = await json<Requested>(response.clone());
    return response;
  }

  async started(label?: string): Promise<Requested> {
    const response = await this.request(
      label === undefined ? undefined : { device_label: label },
    );
    if (response.status !== 200)
      throw new Error(`Requesting returned ${response.status}`);
    return this.code;
  }

  /** One check of whether the person has answered, as a command line makes it. */
  async redeem(
    overrides: Record<string, string> = {},
    address?: string,
  ): Promise<Response> {
    return this.h.post(
      "/api/auth/device/key",
      {
        grant_type: GRANT,
        device_code: this.code.device_code,
        client_id: "duang-cli",
        ...overrides,
      },
      { origin: null, ...(address === undefined ? {} : { address }) },
    );
  }

  /** Lets the interval between two checks pass, which the server measures from the last one. */
  async waited(): Promise<void> {
    await this.h.rows(
      `update teams.device_code set last_polled_at = now() - interval '1 minute' where device_code = '${this.code.device_code}'`,
    );
  }

  async key(): Promise<DeviceKey> {
    const response = await this.redeem();
    if (response.status !== 200)
      throw new Error(`Redeeming returned ${response.status}`);
    return json<DeviceKey>(response);
  }
}

/** What a person does on the console's page for a device. */
export class Answer {
  constructor(
    readonly h: Harness,
    readonly person: Person,
    readonly userCode: string,
  ) {}

  /** Opens the page: what the person is shown of the request, which binds it to them. */
  view(): Promise<Response> {
    return this.h.get(
      `/api/auth/device?user_code=${encodeURIComponent(this.userCode)}`,
      { cookie: this.person.cookie },
    );
  }

  approve(teamId: string): Promise<Response> {
    return this.h.post(
      "/api/auth/device/authorize",
      { user_code: this.userCode, team_id: teamId },
      { cookie: this.person.cookie },
    );
  }

  deny(): Promise<Response> {
    return this.h.post(
      "/api/auth/device/deny",
      { userCode: this.userCode },
      { cookie: this.person.cookie },
    );
  }
}
