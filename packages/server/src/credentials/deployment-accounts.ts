import type { Secret } from "./inject";

/**
 * The deployment's own accounts at providers, for the operations it serves with them. Only the
 * credential service asks, at the moment it sends: the secret is put in the request there and
 * goes nowhere else.
 */
export interface DeploymentAccounts {
  secret(provider: string): Promise<Secret | undefined>;
}
