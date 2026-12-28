import { Context, Layer } from "effect";
import type { DeploymentAccounts } from "./deployment-accounts";
import type { CredentialService } from "./service";

export class VaultService extends Context.Service<
  VaultService,
  CredentialService
>()("@duang-ai/server/Vault") {}

export class DeploymentAccountsService extends Context.Service<
  DeploymentAccountsService,
  DeploymentAccounts | undefined
>()("@duang-ai/server/DeploymentAccounts") {}

/** Self-hosted composition: no deployment-owned supplier accounts. */
export const SelfHostedDeploymentAccountsLive = Layer.succeed(
  DeploymentAccountsService,
  undefined,
);

/** Hosted composition: provides deployment-owned supplier accounts to the credential vault. */
export const HostedDeploymentAccountsLive = (accounts: DeploymentAccounts) =>
  Layer.succeed(DeploymentAccountsService, accounts);

export const VaultLive = (vault: CredentialService) =>
  Layer.succeed(VaultService, vault);
