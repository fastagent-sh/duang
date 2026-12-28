/** Who made a call, as its team's people are told: a team's key, or an MCP client a member approved. */
export type Caller =
  | {
      readonly kind: "key";
      readonly id: string;
      /** `null` when the key never had a name, or none is known. */
      readonly name: string | null;
      /** The key has been withdrawn, so that it is no longer one the team has. */
      readonly revoked: boolean;
    }
  | {
      readonly kind: "grant";
      readonly id: string;
      readonly client: string;
      readonly person: string | null;
      /** The approval has ended. */
      readonly ended: boolean;
    };

/** Tells who made calls, from what they were recorded as. A call outlives its key and its approval. */
export interface Callers {
  /** One caller for each of `ids` that was given, so that none is left out. */
  of(teamId: string, ids: readonly string[]): Promise<Map<string, Caller>>;
}
