import type { DryRunResult } from "@duang-ai/api";
import {
  checkCapabilityInput,
  operationInputOf,
} from "@duang-ai/engine/capability";
import { isAnonymous } from "@duang-ai/engine/credential-need";
import {
  Declined,
  type Input,
  type InputData,
  type Operation,
} from "@duang-ai/engine/definition";
import {
  type InputFieldError,
  undescribedParameters,
} from "@duang-ai/engine/input";
import { boundsOf, type Quantities } from "@duang-ai/engine/metering";
import { formatUsd, isMicroUsd, type MicroUsd } from "@duang-ai/engine/money";
import { assembleNative } from "@duang-ai/engine/native";
import { readRequest } from "@duang-ai/engine/parse";
import { prepareRequest } from "@duang-ai/engine/request";
import { chooseCredential } from "../../connections/credential-choice";
import { selectConnection } from "../../connections/selection";
import { inCapabilityOrder } from "../../lib/capability-order";
import { closestIds } from "../../lib/closest";
import { readCursor } from "../cursor";
import { type CallError, type ConnectReason, callError } from "../error";
import type { ExecutionServices, NativeCallRequest } from "./contract";
import {
  engineForm,
  methodsAtAddress,
  unlistedMismatchError,
  wirePointer,
} from "./native";
import {
  costLimitExceeded,
  isAnonymousOperation,
  isBilledConnection,
  WRITE_NEEDS_KEY,
} from "./prepare";

export type DryRunServices<Tx = unknown> = Omit<
  ExecutionServices<Tx>,
  "connectAccount"
>;

export type DryRunOutcome =
  | { readonly kind: "ok"; readonly result: DryRunResult }
  | { readonly kind: "failed"; readonly error: CallError };

export interface DryRunCapabilityInput {
  readonly teamId: string;
  readonly maxCost: MicroUsd;
  readonly capability: string;
  readonly input: unknown;
  readonly cursor?: string;
  readonly routing?: {
    readonly providers?: readonly string[];
    readonly fallback?: boolean;
    readonly allowIgnoredFilters?: readonly string[];
  };
}

export interface DryRunNativeInput {
  readonly teamId: string;
  readonly maxCost: MicroUsd;
  readonly idempotencyKey?: string;
  readonly account?: string;
  readonly request: NativeCallRequest["request"];
}

type PlannedCandidate =
  | {
      readonly kind: "ready";
      readonly operation: Operation;
      readonly access: "free" | "team_account";
      readonly account?: string;
    }
  | {
      readonly kind: "procured";
      readonly operation: Operation;
      readonly bounds: Quantities;
    }
  | {
      readonly kind: "broken";
      readonly operation: Operation;
      readonly connection: string;
      readonly reason: ConnectReason;
    };

function mapConnectReason(
  reason: ConnectReason | "no_connection" | undefined,
):
  | "expired"
  | "authorization_revoked"
  | "credential_refused"
  | "missing_scopes"
  | "no_connection"
  | undefined {
  if (
    reason === "expired" ||
    reason === "authorization_revoked" ||
    reason === "credential_refused" ||
    reason === "missing_scopes" ||
    reason === "no_connection"
  ) {
    return reason;
  }
  return undefined;
}

/**
 * Validates input, resolves routing, credential access, and estimated max hold for a capability
 * call without writing to the call store, holding funds, creating connection links, or sending
 * upstream requests.
 */
export async function dryRunCapabilityCall<Tx>(
  services: DryRunServices<Tx>,
  request: DryRunCapabilityInput,
): Promise<DryRunOutcome> {
  const { catalog } = services;
  const capability = catalog.capabilities.find(
    (one) => one.name === request.capability,
  );
  const served =
    capability === undefined
      ? []
      : inCapabilityOrder(
          services.capabilityOrder,
          capability.name,
          catalog.serving(capability.name),
        );
  if (capability === undefined || served.length === 0) {
    const near = closestIds(
      request.capability,
      catalog.capabilities
        .filter((one) => catalog.serving(one.name).length > 0)
        .map((one) => one.name),
    );
    return {
      kind: "failed",
      error: callError(
        "unknown_operation",
        near.length === 0 ? {} : { didYouMean: near },
      ),
    };
  }

  const checked = checkCapabilityInput(capability, request.input);
  if (checked.kind === "invalid_input") {
    return {
      kind: "failed",
      error: callError("invalid_input", {
        fields: checked.fields.map((field) => ({
          ...field,
          at: `/input${field.at}`,
        })),
      }),
    };
  }

  const refused = (
    at: string,
    problem: string,
    allowedValues?: readonly string[],
  ): DryRunOutcome => ({
    kind: "failed",
    error: callError("invalid_input", {
      fields: [
        {
          at,
          problem,
          ...(allowedValues === undefined ? {} : { allowedValues }),
        },
      ],
    }),
  });

  if ((request.routing?.allowIgnoredFilters ?? []).length > 0) {
    return refused(
      "/routing/allow_ignored_filters",
      "names a filter this capability does not have",
    );
  }

  let order = served;
  let resume:
    | { readonly operation: Operation; readonly set: InputData }
    | undefined;
  if (request.cursor !== undefined) {
    const read = await readCursor(request.cursor, {
      capability: capability.name,
      input: checked.input,
    });
    if (read.kind === "invalid") return refused("/cursor", read.problem);
    const operation = served.find(
      (one) => one.key === read.operation && one.pagination !== undefined,
    );
    if (operation === undefined) {
      return refused(
        "/cursor",
        "is not the cursor of a provider that serves this capability and pages",
      );
    }
    resume = { operation, set: read.set };
    order = [operation];
  }

  const named = resume === undefined ? request.routing?.providers : undefined;
  if (named !== undefined) {
    const serving = new Set<string>(
      served.map((operation) => operation.provider),
    );
    const unserving = named.findIndex((name) => !serving.has(name));
    if (unserving >= 0) {
      return refused(
        `/routing/providers/${unserving}`,
        "is not a provider that serves this capability",
        [...serving],
      );
    }
    order = named.flatMap((name) =>
      served.filter((operation) => operation.provider === name),
    );
  }

  const now = services.now ?? Date.now;
  const candidates: PlannedCandidate[] = [];
  let lacking: Operation | undefined;
  let unaccepted = false;
  const declined: InputFieldError[] = [];

  for (const operation of order) {
    const first = operationInputOf(operation, checked.input);
    const given =
      first instanceof Declined || resume === undefined
        ? first
        : { ...first, ...resume.set };
    if (given instanceof Declined) {
      declined.push({
        at:
          given.field === undefined
            ? "/input"
            : `/input/${given.field.replaceAll("~", "~0").replaceAll("/", "~1")}`,
        problem: `${operation.provider} ${given.problem}`,
      });
      continue;
    }
    const prepared = prepareRequest(catalog, operation.key, given);
    if (prepared.kind !== "prepared") {
      unaccepted = true;
      continue;
    }
    const connections = await services.connections.load(
      request.teamId,
      operation.provider,
    );
    const selected = selectConnection(connections, {
      teamId: request.teamId,
      provider: operation.provider,
      now: now(),
    });
    const anonymous = isAnonymousOperation(services, operation);
    const metered = operation.usage !== undefined;
    const offered =
      metered &&
      selected.kind === "none" &&
      !anonymous &&
      services.procurement !== undefined &&
      (await services.procurement.offers({
        teamId: request.teamId,
        provider: operation.provider,
        operation: operation.key,
      }));
    const choice = chooseCredential(selected, {
      provider: operation.provider,
      anonymous,
      priced: metered,
      duang: offered,
    });
    switch (choice.kind) {
      case "connection":
      case "anonymous":
        candidates.push({
          kind: "ready",
          operation,
          access: choice.kind === "anonymous" ? "free" : "team_account",
          ...(choice.kind === "connection"
            ? { account: choice.connection.id }
            : {}),
        });
        break;
      case "needs_user_action":
        if (
          choice.reason === "no_connection" ||
          choice.reason === "deleted" ||
          choice.userAction.connection === undefined
        ) {
          lacking ??= operation;
        } else {
          candidates.push({
            kind: "broken",
            operation,
            connection: choice.userAction.connection,
            reason: choice.reason,
          });
        }
        break;
      case "invalid_input":
        return refused(
          "/account",
          "is not an account of this team for this provider",
        );
      case "ambiguous":
        return {
          kind: "failed",
          error: callError("invalid_input", {
            fields: [
              {
                at: "/routing",
                problem: `provider ${operation.provider} has multiple connected accounts and no default; list them via GET /v1/accounts?provider=${operation.provider} or set a default account in the console`,
              },
            ],
            alternatives: choice.accounts,
          }),
        };
      case "duang": {
        const bounds = boundsOf(operation, prepared.input);
        if (bounds.kind !== "bounded") {
          unaccepted = true;
          break;
        }
        candidates.push({
          kind: "procured",
          operation,
          bounds: bounds.meters,
        });
        break;
      }
    }
  }

  let planned: readonly PlannedCandidate[] = candidates;
  if (named === undefined) {
    candidates.sort(
      (a, b) =>
        Number(a.kind === "procured") - Number(b.kind === "procured") ||
        Number(a.operation.async !== undefined) -
          Number(b.operation.async !== undefined),
    );
    planned = candidates;
  }
  if (request.routing?.fallback === false) {
    planned = planned.slice(0, 1);
  }

  const primary = planned[0];
  if (primary === undefined) {
    if (lacking !== undefined) {
      return {
        kind: "ok",
        result: {
          ok: true,
          kind: "capability",
          capability: capability.name,
          provider: lacking.provider,
          operation: lacking.id,
          method: lacking.request.method,
          effect: lacking.effect,
          access: "connect_first",
          estimated_max_cost_usd: "0",
          needs_user_action: {
            kind: "connect_account",
            provider: lacking.provider,
            reason: "no_connection",
          },
        },
      };
    }
    if (declined.length > 0) {
      return {
        kind: "failed",
        error: callError("invalid_input", { fields: declined }),
      };
    }
    if (unaccepted) {
      return refused("/input", "is not accepted by any serving provider");
    }
    return {
      kind: "failed",
      error: callError("not_priced"),
    };
  }

  const fallbacks = [
    ...new Set(
      planned
        .slice(1)
        .filter((item) => item.kind !== "broken")
        .map((item) => item.operation.provider),
    ),
  ];

  if (primary.kind === "broken") {
    const reason = mapConnectReason(primary.reason);
    return {
      kind: "ok",
      result: {
        ok: true,
        kind: "capability",
        capability: capability.name,
        provider: primary.operation.provider,
        operation: primary.operation.id,
        method: primary.operation.request.method,
        effect: primary.operation.effect,
        access: "reconnect_first",
        account: primary.connection,
        estimated_max_cost_usd: "0",
        ...(fallbacks.length > 0 ? { fallback_providers: fallbacks } : {}),
        needs_user_action: {
          kind: "connect_account",
          provider: primary.operation.provider,
          connection: primary.connection,
          ...(reason === undefined ? {} : { reason }),
        },
      },
    };
  }

  if (primary.kind === "ready") {
    return {
      kind: "ok",
      result: {
        ok: true,
        kind: "capability",
        capability: capability.name,
        provider: primary.operation.provider,
        operation: primary.operation.id,
        method: primary.operation.request.method,
        effect: primary.operation.effect,
        access: primary.access,
        ...(primary.account === undefined ? {} : { account: primary.account }),
        estimated_max_cost_usd: "0",
        ...(fallbacks.length > 0 ? { fallback_providers: fallbacks } : {}),
      },
    };
  }

  // Procured (deployment account): compute estimated max hold price without holding funds.
  if (services.procurement === undefined) {
    return { kind: "failed", error: callError("not_priced") };
  }
  const amount = await services.procurement.price({
    teamId: request.teamId,
    provider: primary.operation.provider,
    operation: primary.operation.key,
    bounds: primary.bounds,
  });
  if (!isMicroUsd(amount)) {
    throw new Error("A price is a whole number of micro-dollars");
  }
  if (amount > request.maxCost) {
    return {
      kind: "failed",
      error: costLimitExceeded(amount, "what the call holds before it is sent"),
    };
  }
  return {
    kind: "ok",
    result: {
      ok: true,
      kind: "capability",
      capability: capability.name,
      provider: primary.operation.provider,
      operation: primary.operation.id,
      method: primary.operation.request.method,
      effect: primary.operation.effect,
      access: "deployment_account",
      estimated_max_cost_usd: formatUsd(amount),
      ...(fallbacks.length > 0 ? { fallback_providers: fallbacks } : {}),
    },
  };
}

/**
 * Validates and estimates a native HTTP request without recording a call, creating connection
 * links, holding funds, or sending any upstream request.
 */
export async function dryRunNativeCall<Tx>(
  services: DryRunServices<Tx>,
  request: DryRunNativeInput,
): Promise<DryRunOutcome> {
  const providers = await services.nativeProviders(request.teamId);
  const assembled = assembleNative(providers, engineForm(request.request));
  const refused = (
    fields: readonly { at: string; problem: string }[],
  ): DryRunOutcome => ({
    kind: "failed",
    error: callError("invalid_input", {
      fields: fields.map((field) => ({
        ...field,
        at: `/request${wirePointer(field.at)}`,
      })),
    }),
  });

  if (assembled.kind === "invalid_input") return refused(assembled.fields);
  if (assembled.kind === "unknown_provider") {
    return { kind: "failed", error: callError("unknown_provider") };
  }

  const operation =
    assembled.operation !== undefined
      ? providers.operation(assembled.operation)
      : undefined;
  let input: Input | undefined;
  if (operation !== undefined) {
    const read = readRequest(operation, assembled.request);
    if (read.kind === "invalid_input") return refused(read.fields);
    input = read.input;
  }

  const owner = providers.providers.find(
    (one) => one.name === assembled.provider,
  );
  const connections = await services.connections.load(
    request.teamId,
    assembled.provider,
  );
  const now = services.now ?? Date.now;
  const selected = selectConnection(connections, {
    teamId: request.teamId,
    provider: assembled.provider,
    ...(request.account === undefined ? {} : { connectionId: request.account }),
    now: now(),
  });

  if (
    operation === undefined &&
    owner !== undefined &&
    assembled.effect === "write" &&
    request.idempotencyKey === undefined &&
    selected.kind === "none"
  ) {
    const allowed = methodsAtAddress(owner, assembled.request.url);
    if (allowed.length > 0 && !allowed.includes(assembled.request.method)) {
      return {
        kind: "failed",
        error: callError("invalid_input", {
          fields: [
            {
              at: "/request/method",
              problem: `method ${assembled.request.method} is not defined for this path`,
              allowedValues: allowed,
            },
          ],
        }),
      };
    }
  }
  if (assembled.effect === "write" && request.idempotencyKey === undefined) {
    return {
      kind: "failed",
      error: callError("invalid_input", { fields: [WRITE_NEEDS_KEY] }),
    };
  }

  const anonymous = owner !== undefined && isAnonymous(owner, operation);
  const metered = operation?.usage !== undefined;
  const billedConnection = await isBilledConnection(
    services,
    request.teamId,
    assembled.provider,
  );
  const offered =
    operation !== undefined &&
    metered &&
    !billedConnection &&
    selected.kind === "none" &&
    !anonymous &&
    services.procurement !== undefined &&
    (await services.procurement.offers({
      teamId: request.teamId,
      provider: assembled.provider,
      operation: operation.key,
    }));
  const choice = chooseCredential(selected, {
    provider: assembled.provider,
    anonymous,
    priced: metered,
    duang: offered,
  });

  switch (choice.kind) {
    case "invalid_input":
      return {
        kind: "failed",
        error: callError("invalid_input", {
          fields: [
            {
              at: "/account",
              problem: "is not an account of this team for this provider",
            },
          ],
        }),
      };
    case "ambiguous":
      return {
        kind: "failed",
        error: callError("invalid_input", {
          fields: [
            {
              at: "/account",
              problem: `is required because multiple accounts are connected for ${assembled.provider} with no default; list them via GET /v1/accounts?provider=${assembled.provider} (or \`duang accounts list --provider ${assembled.provider}\`) and pass \`account\`, or set a default in the console`,
            },
          ],
          alternatives: choice.accounts,
        }),
      };
    case "needs_user_action": {
      if (
        operation === undefined &&
        owner !== undefined &&
        choice.userAction.connection === undefined
      ) {
        const mismatch = unlistedMismatchError(
          owner,
          assembled.request.url,
          assembled.request.method,
        );
        if (mismatch !== undefined) return { kind: "failed", error: mismatch };
      }
      const connection = choice.userAction.connection;
      const reason = mapConnectReason(choice.reason);
      return {
        kind: "ok",
        result: {
          ok: true,
          kind: "request",
          provider: assembled.provider,
          ...(operation === undefined ? {} : { operation: operation.id }),
          method: assembled.request.method,
          effect: assembled.effect,
          access:
            connection === undefined ? "connect_first" : "reconnect_first",
          ...(connection === undefined ? {} : { account: connection }),
          estimated_max_cost_usd: "0",
          needs_user_action: {
            kind: "connect_account",
            provider: assembled.provider,
            ...(connection === undefined ? {} : { connection }),
            ...(reason === undefined ? {} : { reason }),
          },
        },
      };
    }
    case "anonymous":
      return {
        kind: "ok",
        result: {
          ok: true,
          kind: "request",
          provider: assembled.provider,
          ...(operation === undefined ? {} : { operation: operation.id }),
          method: assembled.request.method,
          effect: assembled.effect,
          access: "free",
          estimated_max_cost_usd: "0",
        },
      };
    case "connection": {
      if (!billedConnection) {
        return {
          kind: "ok",
          result: {
            ok: true,
            kind: "request",
            provider: assembled.provider,
            ...(operation === undefined ? {} : { operation: operation.id }),
            method: assembled.request.method,
            effect: assembled.effect,
            access: "team_account",
            account: choice.connection.id,
            estimated_max_cost_usd: "0",
          },
        };
      }
      if (
        operation === undefined ||
        input === undefined ||
        operation.usage === undefined ||
        services.procurement === undefined ||
        !(await services.procurement.offers({
          teamId: request.teamId,
          provider: operation.provider,
          operation: operation.key,
        }))
      ) {
        return { kind: "failed", error: callError("not_priced") };
      }
      const undescribed = undescribedParameters(operation, input);
      if (undescribed.length > 0) return refused(undescribed);
      const bounds = boundsOf(operation, input);
      if (bounds.kind !== "bounded") {
        return {
          kind: "failed",
          error: callError("invalid_input", {
            fields: [
              {
                at: "/request",
                problem:
                  bounds.kind === "unbounded"
                    ? `does not bound how much the call can use (${bounds.meters.join(", ")}), so it cannot be paid for from the team's balance`
                    : "is not metered for deployment-account payment",
              },
            ],
          }),
        };
      }
      const amount = await services.procurement.price({
        teamId: request.teamId,
        provider: operation.provider,
        operation: operation.key,
        bounds: bounds.meters,
      });
      if (!isMicroUsd(amount)) {
        throw new Error("A price is a whole number of micro-dollars");
      }
      if (amount > request.maxCost) {
        return {
          kind: "failed",
          error: costLimitExceeded(
            amount,
            "what the call holds before it is sent",
          ),
        };
      }
      return {
        kind: "ok",
        result: {
          ok: true,
          kind: "request",
          provider: operation.provider,
          operation: operation.id,
          method: assembled.request.method,
          effect: assembled.effect,
          access: "team_account",
          account: choice.connection.id,
          estimated_max_cost_usd: formatUsd(amount),
        },
      };
    }
    case "duang": {
      if (
        operation === undefined ||
        input === undefined ||
        services.procurement === undefined
      ) {
        return { kind: "failed", error: callError("not_priced") };
      }
      const undescribed = undescribedParameters(operation, input);
      if (undescribed.length > 0) return refused(undescribed);
      const bounds = boundsOf(operation, input);
      if (bounds.kind !== "bounded") {
        return {
          kind: "failed",
          error: callError("invalid_input", {
            fields: [
              {
                at: "/request",
                problem:
                  bounds.kind === "unbounded"
                    ? `does not bound how much the call can use (${bounds.meters.join(", ")}), so it cannot be paid for from the team's balance`
                    : "is not metered for deployment-account payment",
              },
            ],
          }),
        };
      }
      const amount = await services.procurement.price({
        teamId: request.teamId,
        provider: operation.provider,
        operation: operation.key,
        bounds: bounds.meters,
      });
      if (!isMicroUsd(amount)) {
        throw new Error("A price is a whole number of micro-dollars");
      }
      if (amount > request.maxCost) {
        return {
          kind: "failed",
          error: costLimitExceeded(
            amount,
            "what the call holds before it is sent",
          ),
        };
      }
      return {
        kind: "ok",
        result: {
          ok: true,
          kind: "request",
          provider: operation.provider,
          operation: operation.id,
          method: assembled.request.method,
          effect: assembled.effect,
          access: "deployment_account",
          estimated_max_cost_usd: formatUsd(amount),
        },
      };
    }
  }
}
