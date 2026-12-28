import { Context, Layer } from "effect";
import type { CallStore } from "./call-store";
import type { Procurement } from "./procurement";
import type { ResultStore } from "./result-store";

export class CallStoreService extends Context.Service<
  CallStoreService,
  CallStore
>()("@duang-ai/server/CallStore") {}

export class ResultStoreService extends Context.Service<
  ResultStoreService,
  ResultStore
>()("@duang-ai/server/ResultStore") {}

export class ProcurementService extends Context.Service<
  ProcurementService,
  Procurement | undefined
>()("@duang-ai/server/Procurement") {}

/** Self-hosted composition: no hosted procurement or wallet accounting. */
export const SelfHostedProcurementLive = Layer.succeed(
  ProcurementService,
  undefined,
);

/** Hosted composition: serves metered operations via the deployment's procurement wallet. */
export const WalletProcurementLive = (procurement: Procurement) =>
  Layer.succeed(ProcurementService, procurement);

export const CallStoreLive = (store: CallStore) =>
  Layer.succeed(CallStoreService, store);

export const ResultStoreLive = (store: ResultStore) =>
  Layer.succeed(ResultStoreService, store);
