import type { Connection } from "./connection";
import type { SelectedConnection } from "./selection";

export type CredentialChoice =
  | { readonly kind: "connection"; readonly connection: Connection }
  | { readonly kind: "anonymous" }
  /** duang's own credential for this provider, bought for the team and paid for through the hold. */
  | { readonly kind: "duang" }
  | { readonly kind: "invalid_input"; readonly field: "account" }
  | {
      readonly kind: "ambiguous";
      readonly provider: string;
      readonly accounts: readonly string[];
    }
  | {
      readonly kind: "needs_user_action";
      readonly reason:
        | Extract<SelectedConnection, { kind: "needs_user_action" }>["reason"]
        | "no_connection";
      readonly userAction: {
        readonly kind: "connect_account";
        readonly provider: string;
        /** Absent when no existing connection can be repaired, so a new one must be added. */
        readonly connection?: string;
      };
    };

/**
 * Which credential serves a call: the named account, the manually chosen default (or the sole
 * live account), a free public route, or duang's own credential. A broken or ambiguous team
 * account ends the search because a call never quietly moves to another identity.
 */
export function chooseCredential(
  selected: SelectedConnection,
  route: {
    readonly provider: string;
    /** The operation works with no credential, and is free. */
    readonly anonymous: boolean;
    /** The operation has a usage, so a call can be priced and held. */
    readonly priced: boolean;
    /** This deployment has a credential of its own for the provider. */
    readonly duang: boolean;
  },
): CredentialChoice {
  switch (selected.kind) {
    case "selected":
      return { kind: "connection", connection: selected.connection };
    case "invalid_input":
    case "ambiguous":
    case "needs_user_action":
      return selected;
    case "none":
      if (route.anonymous) return { kind: "anonymous" };
      if (route.priced && route.duang) return { kind: "duang" };
      return {
        kind: "needs_user_action",
        reason: "no_connection",
        userAction: { kind: "connect_account", provider: route.provider },
      };
  }
}
