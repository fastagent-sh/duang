import type { CallSummary } from "../calls/calls-queries";
import type { TeamGrant } from "../grants/grants-queries";
import type { TeamKey } from "../keys/keys-queries";

/**
 * Something that acts for the team: an MCP client a member approved, the command line a member
 * signed in with (a device's key), or a program given one of the team's keys.
 */
export type Agent =
  | {
      readonly kind: "mcp";
      readonly grant: TeamGrant;
      readonly lastCall?: string;
    }
  | {
      readonly kind: "command_line" | "program";
      readonly key: TeamKey;
      readonly lastCall?: string;
    };

/** What it is called: as it named itself, as a person named it, or what it is when nobody did. */
export function nameOf(agent: Agent): string {
  if (agent.kind === "mcp")
    return agent.grant.client.name === ""
      ? "Unnamed agent"
      : agent.grant.client.name;
  if (agent.key.name !== null) return agent.key.name;
  return agent.kind === "command_line" ? "duang CLI" : "Unnamed agent";
}

/** Who let it act for the team: the member who approved it, or who made its key. */
export function byOf(agent: Agent): string | undefined {
  const name =
    agent.kind === "mcp" ? agent.grant.person.name : agent.key.created_by?.name;
  return name === null || name === "" ? undefined : name;
}

/** When it was let act for the team. */
export function sinceOf(agent: Agent): string {
  return agent.kind === "mcp" ? agent.grant.approved_at : agent.key.created_at;
}

/**
 * The team's agents, those that act as a person first, newest first within each kind. An
 * approved agent's last call is the latest of the calls given that it made: the history is read a
 * page at a time, so one that made none of them may have made one before. A key's is when it was
 * last used, which the server keeps.
 */
export function agentsOf(
  keys: readonly TeamKey[],
  grants: readonly TeamGrant[],
  calls: readonly CallSummary[],
): Agent[] {
  const lastOf = (kind: "key" | "grant", id: string) =>
    calls.find((call) => call.caller.kind === kind && call.caller.id === id)
      ?.created_at;
  const newest = (a: { since: string }, b: { since: string }) =>
    b.since.localeCompare(a.since);
  const mcp = grants
    .map((grant) => ({ grant, since: grant.approved_at }))
    .sort(newest)
    .map(({ grant }): Agent => {
      const lastCall = lastOf("grant", grant.id);
      return {
        kind: "mcp",
        grant,
        ...(lastCall === undefined ? {} : { lastCall }),
      };
    });
  const byKey = (kind: TeamKey["kind"], as: "command_line" | "program") =>
    keys
      .filter((key) => key.kind === kind)
      .map((key) => ({ key, since: key.created_at }))
      .sort(newest)
      .map(({ key }): Agent => {
        const lastCall = key.last_used_at ?? lastOf("key", key.id);
        return { kind: as, key, ...(lastCall == null ? {} : { lastCall }) };
      });
  return [
    ...mcp,
    ...byKey("device", "command_line"),
    ...byKey("team", "program"),
  ];
}
