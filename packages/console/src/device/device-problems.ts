import { m } from "../i18n";
import type { DeviceProblem } from "./device-queries";

/** What the page says of what went wrong, in its own words. */
export function deviceProblemMessage(problem: DeviceProblem): string {
  switch (problem) {
    case "unknown":
      return m.device_err_unknown();
    case "expired":
      return m.device_err_expired();
    case "not_yours":
      return m.device_err_not_yours();
    case "answered":
      return m.device_err_answered();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
