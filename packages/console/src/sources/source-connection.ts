import type {
  ConnectableProvider,
  Connection,
} from "../connections/connections-queries";
import { m } from "../i18n";
import type { Source } from "./sources-queries";

export type SourceConnectionAction = {
  label: string;
  provider: ConnectableProvider;
  repairing?: { id: string; name: string };
};

/** A card only connects its own provider; repairing data replaces its selected connection. */
export function connectionAction(
  source: Source,
  providers: readonly ConnectableProvider[],
): SourceConnectionAction | undefined {
  const provider = providers.find((one) => one.name === source.name);
  if (provider === undefined) return undefined;
  // Apps keep their add-account action even when an existing account needs repair.
  if (source.kind === "app") return { label: m.common_connect(), provider };
  if (source.state === "free") return undefined;
  if (source.state === "stopped") {
    if (source.connection.state === "none") return undefined;
    return {
      label: m.common_reconnect(),
      provider,
      repairing: { id: source.connection.id, name: source.connection.name },
    };
  }
  return {
    label:
      provider.kind === "oauth"
        ? source.state === "connected"
          ? m.sources_state_add_another_account()
          : m.common_connect()
        : source.state === "connected"
          ? m.sources_state_add_another_key()
          : m.sources_state_add_key(),
    provider,
  };
}

/** Only this directory's accounts, with broken ones first and stable order otherwise. */
export function connectionsFor(
  sources: readonly Source[],
  connections: readonly Connection[],
): Connection[] {
  return connections
    .filter((one) => sources.some((source) => source.name === one.provider))
    .map((connection, index) => ({ connection, index }))
    .sort(
      (one, other) =>
        Number(other.connection.state.kind !== "active") -
          Number(one.connection.state.kind !== "active") ||
        one.index - other.index,
    )
    .map((one) => one.connection);
}
