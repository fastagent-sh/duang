import { m } from "../i18n";
import type { KeyProblem } from "./keys-queries";

export function keyProblemMessage(problem: KeyProblem): string {
  switch (problem) {
    case "name_invalid":
      return m.key_err_name_invalid();
    case "gone":
      return m.key_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
