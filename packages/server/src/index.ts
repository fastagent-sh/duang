// The server's public surface. An app that hosts the server gives `createServer` what it needs from
// where it runs and may add its own routes to the result; nothing else in this package is meant to
// be imported.

import type { Procurement as BaseProcurement } from "./calls/procurement";
import type { Database } from "./lib/database";

export { RETENTION_MS } from "./calls/call-snapshot";
export type Procurement<Tx = Database> = BaseProcurement<Tx>;
export type { ResultStore } from "./calls/result-store";
export {
  type ExpiredPendingSettlement,
  expirePendingCalls,
  settleOrphanedCalls,
} from "./calls/storage";
export type { DeploymentAccounts } from "./credentials/deployment-accounts";
export {
  type PlaintextSecret,
  redactSecret,
  type Secret,
} from "./credentials/inject";
export { localKeyWrapper } from "./credentials/local-key";
export { type OAuthApp, type OAuthApps, oauthApp } from "./credentials/oauth";
export type { KeyWrapper } from "./credentials/secret-store";
export type { Actor, MemberActor } from "./lib/actor";
export type { CapabilityOrder } from "./lib/capability-order";
export { cursorKey } from "./lib/cursor";
export type { Database } from "./lib/database";
export { errorFields, type ReportFailure } from "./lib/diagnostics";
export type { CatalogContents } from "./providers/contents";
export { headProbe } from "./providers/custom/address-probe";
export type { AddressProbe } from "./providers/custom/registry";
export {
  type DestinationPolicy,
  isAllowedHost,
  PUBLIC_DESTINATIONS,
} from "./providers/destination";
export { createServer, type Server, type ServerOptions } from "./server";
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
  type ServerPorts,
  serverPortsLayer,
  VaultLive,
  VaultService,
  WalletProcurementLive,
} from "./services";
export { type AuthSettings, authFactory } from "./teams/auth";
export type { Authenticator } from "./teams/authenticator";
export type { CallerChecks, CallerEnvironment } from "./teams/caller-api";
export type { MailMessage, MailSender } from "./teams/mail";
export type {
  KeyPrincipal,
  SignedInUser,
} from "./teams/principal";
export type { Role } from "./teams/role";
export { ensureAdministrator } from "./teams/storage";
export type {
  SignedInTeams,
  TeamManager,
  TeamMembership,
  Teams,
} from "./teams/team";
