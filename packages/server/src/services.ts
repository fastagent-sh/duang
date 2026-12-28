import { Layer } from "effect";
import type { CallStore } from "./calls/call-store";
import {
  CallStoreLive,
  CallStoreService,
  ProcurementService,
  ResultStoreLive,
  ResultStoreService,
  SelfHostedProcurementLive,
  WalletProcurementLive,
} from "./calls/ports";
import type { Procurement } from "./calls/procurement";
import type { ResultStore } from "./calls/result-store";
import type { DeploymentAccounts } from "./credentials/deployment-accounts";
import {
  DeploymentAccountsService,
  HostedDeploymentAccountsLive,
  SelfHostedDeploymentAccountsLive,
  VaultLive,
  VaultService,
} from "./credentials/ports";
import type { CredentialService } from "./credentials/service";
import {
  type FailureReporter,
  FailureReporterLive,
  FailureReporterService,
} from "./lib/ports";

export {
  CallStoreLive,
  CallStoreService,
  DeploymentAccountsService,
  type FailureReporter,
  FailureReporterLive,
  FailureReporterService,
  HostedDeploymentAccountsLive,
  ProcurementService,
  ResultStoreLive,
  ResultStoreService,
  SelfHostedDeploymentAccountsLive,
  SelfHostedProcurementLive,
  VaultLive,
  VaultService,
  WalletProcurementLive,
};

export interface ServerPorts {
  readonly calls: CallStore;
  readonly results: ResultStore;
  readonly vault: CredentialService;
  readonly procurement?: Procurement;
  readonly deploymentAccounts?: DeploymentAccounts;
  readonly reportFailure: FailureReporter;
}

/** Composes all server infrastructure ports into one Effect `Layer`. */
export function serverPortsLayer(ports: ServerPorts) {
  return Layer.mergeAll(
    CallStoreLive(ports.calls),
    ResultStoreLive(ports.results),
    VaultLive(ports.vault),
    ports.procurement === undefined
      ? SelfHostedProcurementLive
      : WalletProcurementLive(ports.procurement),
    ports.deploymentAccounts === undefined
      ? SelfHostedDeploymentAccountsLive
      : HostedDeploymentAccountsLive(ports.deploymentAccounts),
    FailureReporterLive(ports.reportFailure),
  );
}
