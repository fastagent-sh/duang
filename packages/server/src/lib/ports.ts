import { Context, Layer } from "effect";

export type FailureReporter = (event: string, error: unknown) => void;

export class FailureReporterService extends Context.Service<
  FailureReporterService,
  FailureReporter
>()("@duang-ai/server/FailureReporter") {}

export const FailureReporterLive = (report: FailureReporter) =>
  Layer.succeed(FailureReporterService, report);
