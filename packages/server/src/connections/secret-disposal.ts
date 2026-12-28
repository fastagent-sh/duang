import { errorFields, type ReportFailure } from "../lib/diagnostics";
import type { SecretDisposal } from "./store";

/**
 * Whatever removes a secret, made to report its failure instead of throwing it. A deletion is
 * already stored when this runs, so the member must not be told it failed; an operator can find
 * the leftover ciphertext from the reference.
 */
export function reportedRemoval(
  remove: (teamId: string, secretRef: string) => Promise<void>,
  report: ReportFailure,
): SecretDisposal {
  return {
    async remove(teamId, secretRef) {
      try {
        await remove(teamId, secretRef);
      } catch (error) {
        report("secret_removal_failed", {
          ...errorFields(error),
          teamId,
          secretRef,
        });
      }
    },
  };
}
