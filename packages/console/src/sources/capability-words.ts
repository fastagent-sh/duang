import { m } from "../i18n";
import type { CapabilityDetail, CapabilitySummary } from "./sources-queries";

export const CAPABILITY_STATE_TONE: Record<
  CapabilitySummary["state"],
  { tone: "success" | "warning" | "neutral"; rank: number }
> = {
  ready: { tone: "success", rank: 0 },
  needs_attention: { tone: "warning", rank: 1 },
  not_set_up: { tone: "neutral", rank: 2 },
};

export function capabilityStateWord(state: CapabilitySummary["state"]): string {
  switch (state) {
    case "ready":
      return m.sources_state_ready();
    case "needs_attention":
      return m.sources_state_paused();
    case "not_set_up":
      return m.sources_state_add_key();
  }
}

export function askOf(capability: CapabilityDetail, product: string): string {
  const title =
    capability.title.charAt(0).toLowerCase() + capability.title.slice(1);
  const given = capability.examples[0]?.input;
  const values =
    given === undefined
      ? []
      : Object.values(given).map((value) =>
          Array.isArray(value) ? value.join(", ") : String(value),
        );
  return values.length === 0
    ? `Use ${product} to ${title}`
    : `Use ${product} to ${title}: ${values.join(", ")}`;
}
