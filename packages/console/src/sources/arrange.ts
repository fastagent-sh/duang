import type { Source } from "./sources-queries";
import type { SourceStatus } from "./sources-requests";

type State = Source["state"];

/** Tone and sort rank for each source connection state. */
export const STATE_WORDS: Record<
  State,
  { tone: "success" | "warning" | "neutral"; rank: number }
> = {
  connected: { tone: "success", rank: 0 },
  deployment: { tone: "success", rank: 1 },
  free: { tone: "success", rank: 2 },
  stopped: { tone: "warning", rank: 3 },
  not_connected: { tone: "neutral", rank: 4 },
};

/** The sources of a kind, by those that can be used first; a source of the same state keeps its place. */
function ofKind(sources: readonly Source[], kind: Source["kind"]): Source[] {
  return sources
    .filter((one) => one.kind === kind)
    .map((source, index) => ({ source, index }))
    .sort(
      (one, other) =>
        STATE_WORDS[one.source.state].rank -
          STATE_WORDS[other.source.state].rank || one.index - other.index,
    )
    .map((one) => one.source);
}

/**
 * The team's sources: those its statuses name, each with what the catalog says it is, in the order
 * of the statuses. A source the deployment does not offer, such as an app whose OAuth app it has not
 * registered, is in the catalog but not in the statuses, so it is not here. A provider the team
 * registered is in the statuses, whole, and not in the catalog.
 */
export function joinSources(
  catalog: readonly Source[],
  statuses: readonly SourceStatus[],
): Source[] {
  const described = new Map(catalog.map((entry) => [entry.name, entry]));
  return statuses.flatMap((status) => {
    const entry = described.get(status.name);
    if (entry !== undefined) return [{ ...entry, ...status }];
    return isWhole(status) ? [status] : [];
  });
}

function isWhole(status: SourceStatus): status is Source {
  return (
    status.title !== undefined &&
    status.kind !== undefined &&
    status.state !== undefined &&
    status.connection !== undefined &&
    status.custom !== undefined
  );
}

/** The sources that are the world's data. */
export const dataOf = (sources: readonly Source[]) => ofKind(sources, "data");

/** The sources that are the team's own apps. */
export const appsOf = (sources: readonly Source[]) => ofKind(sources, "app");
