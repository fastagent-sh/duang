import { m } from "../i18n";
import type { OAuthProblem } from "./oauth-queries";

/** What the pages say of what went wrong, in their own words. */
export function oauthProblemMessage(problem: OAuthProblem): string {
  switch (problem) {
    case "refused":
      return m.oauth_err_refused();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
