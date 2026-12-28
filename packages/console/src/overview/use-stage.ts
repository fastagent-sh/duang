import { agentsOf, nameOf } from "../agents/agents";
import { type CallSummary, useCalls } from "../calls/calls-queries";
import { useGrants } from "../grants/grants-queries";
import { useKeys } from "../keys/keys-queries";
import { type Stage, stageOf } from "./home";

/**
 * Where the team is, for a page that leads with what the team does next: `undefined` until the
 * agents and the calls are known or when they could not be. While no call has come the agents are
 * looked for again, so a page that waits for the first one moves on by itself.
 */
export function useStage(teamId: string): {
  stage: Stage | undefined;
  calls: readonly CallSummary[] | undefined;
  /** What the team's first agent calls itself, such as `Claude Code`, when it has one. */
  agent: string | undefined;
} {
  const keys = useKeys(teamId);
  const calls = useCalls(teamId, { pollUntilFirst: true });
  const grants = useGrants(teamId, {
    poll: calls.calls !== undefined && calls.calls.length === 0,
  });
  if (
    keys.keys === undefined ||
    grants.grants === undefined ||
    calls.calls === undefined
  )
    return { stage: undefined, calls: calls.calls, agent: undefined };
  const agents = agentsOf(keys.keys, grants.grants, []);
  // Only an agent that named itself is called by its name: a key or a login is `laptop`, which
  // says nothing of what to paste into.
  const first = agents.find((one) => one.kind === "mcp");
  const name = first === undefined ? undefined : nameOf(first);
  return {
    stage: stageOf({ agents: agents.length, calls: calls.calls.length }),
    calls: calls.calls,
    agent: name === "Unnamed agent" ? undefined : name,
  };
}
