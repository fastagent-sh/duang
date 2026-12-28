import type { MicroUsd } from "@duang-ai/engine/money";
import type { Connection } from "../../connections/connection";
import type { SendResult } from "../../credentials/service";
import type { ExecutionServices } from "./contract";

/**
 * What a request goes out with: the team's connection to the provider; nothing, for an operation
 * whose definition says it works without a credential; or the deployment's own account, for an
 * operation the deployment serves that way, with what was held of the team's funds for it.
 */
export type Sending =
  | {
      readonly kind: "connection";
      readonly connection: Connection;
      /** Held before sending when the deployment's OAuth app is billed by the provider. */
      readonly hold?: MicroUsd;
    }
  | { readonly kind: "anonymous" }
  | { readonly kind: "duang"; readonly hold: MicroUsd };

/** The reserved hold for a billed attempt (`duang` or deployment-billed OAuth connection), or `undefined`. */
export function billedHoldOf(sending: Sending): MicroUsd | undefined {
  if (sending.kind === "duang") return sending.hold;
  if (sending.kind === "connection") return sending.hold;
  return undefined;
}

/** Sends the request the way `sending` says. The credential service checks the definition allows it. */
export function send<Tx>(
  services: ExecutionServices<Tx>,
  given: {
    readonly teamId: string;
    readonly sending: Sending;
    readonly request: Parameters<
      ExecutionServices["credentials"]["send"]
    >[0]["request"];
    readonly timeoutMs?: number;
  },
): Promise<SendResult> {
  const { teamId, sending, request, timeoutMs } = given;
  const timeout = timeoutMs === undefined ? {} : { timeoutMs };
  switch (sending.kind) {
    case "connection":
      return services.credentials.send({
        teamId,
        secretRef: sending.connection.authorization.secretRef,
        request,
        ...timeout,
      });
    case "anonymous":
      return services.credentials.sendAnonymous({
        teamId,
        request,
        ...timeout,
      });
    case "duang":
      return services.credentials.sendWithDeploymentAccount({
        teamId,
        request,
        ...timeout,
      });
  }
}
