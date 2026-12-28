import { m } from "../i18n";
import type {
  ImportProblem,
  RegisterProblem,
  RemoveProblem,
} from "./providers-queries";

export function registerProblemMessage(problem: RegisterProblem): string {
  switch (problem) {
    case "name_invalid":
      return m.providers_err_name_invalid();
    case "address_refused":
      return m.providers_err_address_refused();
    case "not_a_provider":
      return m.providers_err_not_a_provider({ key: "{key}" });
    case "name_taken":
      return m.providers_err_name_taken();
    case "address_taken":
      return m.providers_err_address_taken();
    case "address_silent":
      return m.providers_err_address_silent();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function removeProblemMessage(problem: RemoveProblem): string {
  switch (problem) {
    case "in_use":
      return m.providers_err_in_use();
    case "gone":
      return m.providers_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

/** What the page says when a document could not be imported. */
export function importProblem(problem: ImportProblem): string {
  switch (problem.kind) {
    case "not_importable":
      return problem.detail === undefined
        ? m.providers_err_import_unimportable()
        : m.providers_err_import_unimportable_detail({
            detail: problem.detail,
          });
    case "too_large":
      return m.providers_err_import_too_large();
    case "gone":
      return m.providers_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
