import type { SignedInUser } from "../principal";

export interface TeamKey {
  readonly id: string;
  readonly name: string | null;
  /**
   * Whether the key is one a person made for the team, or one a device was given when its person
   * approved it. A device key is the person's, and ends with their place in the team.
   */
  readonly kind: "team" | "device";
  readonly start: string | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  readonly createdBy: {
    readonly id: string;
    readonly name: string | null;
  } | null;
}

export interface CreatedTeamKey {
  readonly key: TeamKey;
  readonly secret: string;
}

export interface TeamKeys {
  create(name: string): Promise<CreatedTeamKey>;
  list(): Promise<readonly TeamKey[]>;
  rename(keyId: string, name: string): Promise<TeamKey>;
  revoke(keyId: string): Promise<void>;
}

/** Each operation acts as the person it is given. */
export interface TeamKeysPort {
  create(
    user: SignedInUser,
    teamId: string,
    name: string,
  ): Promise<CreatedTeamKey>;
  list(teamId: string): Promise<readonly TeamKey[]>;
  rename(
    user: SignedInUser,
    teamId: string,
    keyId: string,
    name: string,
  ): Promise<TeamKey>;
  revoke(user: SignedInUser, teamId: string, keyId: string): Promise<void>;
}
