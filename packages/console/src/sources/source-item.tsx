import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { m, useM } from "../i18n";
import { STATE_WORDS } from "./arrange";
import type { Source } from "./sources-queries";

export const sourcePath = (teamId: string, provider: string) =>
  `/teams/${teamId}/providers/${encodeURIComponent(provider)}`;

function stateLabel(state: Source["state"], kind: Source["kind"]): string {
  if (kind === "app" && state === "not_connected") return m.common_connect();
  switch (state) {
    case "connected":
      return m.sources_state_connected();
    case "deployment":
      return m.sources_state_deployment();
    case "free":
      return m.sources_state_free();
    case "stopped":
      return m.sources_state_paused();
    case "not_connected":
      return m.sources_state_add_key();
  }
}

/** How one way to a source can be used now, as a mark: the same words as the source's own. */
export function StateMark({
  state,
  kind = "data",
}: {
  state: Source["state"];
  kind?: Source["kind"] | undefined;
}) {
  useM();
  return (
    <StatusBadge tone={STATE_WORDS[state].tone}>
      {stateLabel(state, kind)}
    </StatusBadge>
  );
}

/** How a source can be used now, as a mark: what works is green, what waits for a person is amber. */
export function SourceState({ source }: { source: Source }) {
  useM();
  return (
    <StatusBadge tone={STATE_WORDS[source.state].tone}>
      {stateLabel(source.state, source.kind)}
    </StatusBadge>
  );
}
