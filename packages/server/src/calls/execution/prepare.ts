import { isAnonymous } from "@duang-ai/engine/credential-need";
import type { Input, Operation } from "@duang-ai/engine/definition";
import { boundsOf } from "@duang-ai/engine/metering";
import { formatUsd, isMicroUsd, type MicroUsd } from "@duang-ai/engine/money";
import { chooseCredential } from "../../connections/credential-choice";
import { selectConnection } from "../../connections/selection";
import type { Final } from "../call-snapshot";
import { callError } from "../error";
import type { CallRequest, ExecutionServices } from "./contract";
import type { Sending } from "./sending";

/** What a write that names no idempotency key is refused with. */
export const WRITE_NEEDS_KEY = {
  at: "/idempotency_key",
  problem: "is required for a call that writes",
} as const;

const failed = (
  error: ReturnType<typeof callError>,
): { readonly kind: "concluded"; readonly final: Final } => ({
  kind: "concluded",
  final: { kind: "failed", error },
});

/**
 * What to hold of the team's funds for a call the deployment serves with its own account: the
 * deployment's price for the most the input lets the call use. The input must bound it, and it
 * must be within what the caller lets the call cost.
 */
export async function holdFor<Tx>(
  services: ExecutionServices<Tx>,
  request: CallRequest,
  operation: Operation,
  input: Input,
): Promise<
  | { readonly kind: "held"; readonly amount: MicroUsd }
  | { readonly kind: "concluded"; readonly final: Final }
> {
  const { procurement } = services;
  if (procurement === undefined)
    throw new Error("Only a deployment that sells calls offers its account");
  const bounds = boundsOf(operation, input);
  if (bounds.kind === "unmetered")
    throw new Error("Only a metered operation is offered");
  if (bounds.kind === "unbounded")
    return failed(
      callError("invalid_input", {
        fields: [
          {
            at: "/request",
            problem: `does not bound how much the call can use (${bounds.meters.join(", ")}), so it cannot be paid for from the team's balance`,
          },
        ],
      }),
    );
  const amount = await procurement.price({
    teamId: request.teamId,
    provider: operation.provider,
    operation: operation.key,
    bounds: bounds.meters,
  });
  if (!isMicroUsd(amount))
    throw new Error("A price is a whole number of micro-dollars");
  if (amount > request.maxCost)
    return failed(
      costLimitExceeded(amount, "what the call holds before it is sent"),
    );
  return { kind: "held", amount };
}

/** Whether calls sent with a team's connection to `provider` bill the deployment's OAuth app. */
export async function isBilledConnection<Tx>(
  services: Pick<ExecutionServices<Tx>, "procurement">,
  teamId: string,
  provider: string,
): Promise<boolean> {
  const check = services.procurement?.billsConnection;
  return check === undefined
    ? false
    : Boolean(await check({ teamId, provider }));
}

/** Whether the operation's definition says it works with no credential, which is then free. */
export function isAnonymousOperation(
  services: Pick<ExecutionServices, "catalog">,
  operation: Operation,
): boolean {
  const provider = services.catalog.provider(operation.provider);
  return provider !== undefined && isAnonymous(provider, operation);
}

/**
 * What a request to `provider` is sent with, or how the call ends without anything to send it
 * with. The team's connection comes first, named or the default; an operation that needs no
 * credential goes without only when the team has none, and never in place of a connection that
 * cannot be used.
 */
export async function credentialFor<Tx>(
  services: ExecutionServices<Tx>,
  given: {
    readonly teamId: string;
    readonly provider: string;
    /** The operation, or the provider's own address, needs no credential. */
    readonly anonymous: boolean;
    /** The account the caller named. */
    readonly account?: string;
    /**
     * The operation, when the deployment could serve it with its own account: a request that
     * matches none acts in an account the deployment owns as the caller wrote it, which the
     * deployment's account does not serve.
     */
    readonly sold?: Operation;
  },
): Promise<
  | { readonly kind: "sending"; readonly sending: Sending }
  /** The deployment serves it with its own account, once the team's funds are held for it. */
  | { readonly kind: "procured" }
  | { readonly kind: "concluded"; readonly final: Final }
> {
  const now = services.now ?? Date.now;
  const { teamId, provider } = given;
  const connections = await services.connections.load(teamId, provider);
  const selected = selectConnection(connections, {
    teamId,
    provider,
    ...(given.account === undefined ? {} : { connectionId: given.account }),
    now: now(),
  });
  const { sold } = given;
  const metered = sold?.usage !== undefined;
  const billedConnection = await isBilledConnection(services, teamId, provider);
  // The deployment is asked only when nothing of the team's can serve the call: it never takes
  // the place of a connection, even one that cannot be used. A deployment-billed OAuth provider
  // still requires the team's own OAuth connection rather than a shared deployment account.
  const offered =
    metered &&
    !billedConnection &&
    selected.kind === "none" &&
    !given.anonymous &&
    sold !== undefined &&
    services.procurement !== undefined &&
    (await services.procurement.offers({
      teamId,
      provider: sold.provider,
      operation: sold.key,
    }));
  const choice = chooseCredential(selected, {
    provider,
    anonymous: given.anonymous,
    priced: metered,
    duang: offered,
  });
  switch (choice.kind) {
    case "invalid_input":
      return failed(
        callError("invalid_input", {
          fields: [
            {
              at: "/account",
              problem: "is not an account of this team for this provider",
            },
          ],
        }),
      );
    case "ambiguous":
      return failed(
        callError("invalid_input", {
          fields: [
            {
              at: "/account",
              problem: `is required because multiple accounts are connected for ${provider} with no default; list them via GET /v1/accounts?provider=${provider} (or \`duang accounts list --provider ${provider}\`) and pass \`account\`, or set a default in the console`,
            },
          ],
          alternatives: choice.accounts,
        }),
      );
    case "needs_user_action":
      return {
        kind: "concluded",
        final: {
          kind: "needs_user_action",
          action: {
            kind: "connect_account",
            provider,
            ...(choice.userAction.connection === undefined
              ? {}
              : { connection: choice.userAction.connection }),
            ...(choice.reason === "no_connection"
              ? {}
              : { reason: choice.reason }),
            ...(await services.connectAccount(
              provider,
              choice.userAction.connection,
            )),
          },
        },
      };
    case "duang":
      return { kind: "procured" };
    case "anonymous":
      return { kind: "sending", sending: { kind: "anonymous" } };
    case "connection":
      return {
        kind: "sending",
        sending: { kind: "connection", connection: choice.connection },
      };
  }
}

/**
 * `cost_limit_exceeded`, saying what `max_cost_usd` would have to be at least: what the call would
 * hold, which a caller cannot work out from the price of what it asks for.
 */
export function costLimitExceeded(amount: MicroUsd, what: string) {
  return callError("cost_limit_exceeded", {
    fields: [
      {
        at: "/max_cost_usd",
        problem: `is less than USD ${formatUsd(amount)}, ${what}`,
      },
    ],
  });
}
