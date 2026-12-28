import { m } from "../i18n";
import type {
  CompleteProblem,
  ConnectionProblem,
  ConnectProblem,
} from "./connections-queries";

export function connectionProblemMessage(problem: ConnectionProblem): string {
  switch (problem) {
    case "name_invalid":
      return m.conn_err_name_invalid();
    case "gone":
      return m.conn_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function linkProblemMessage(problem: CompleteProblem): string {
  switch (problem) {
    case "missing":
      return m.conn_err_link_missing();
    case "used_up":
      return m.conn_err_link_used_up();
    case "not_accepted":
      return m.conn_err_not_accepted();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function stoppedBecauseMessage(
  reason: "credential_refused" | "authorization_revoked" | "missing_scopes",
): string {
  switch (reason) {
    case "credential_refused":
      return m.conn_stopped_credential_refused();
    case "authorization_revoked":
      return m.conn_stopped_authorization_revoked();
    case "missing_scopes":
      return m.conn_stopped_missing_scopes();
  }
}

export function connectProblemMessage(problem: ConnectProblem): string {
  switch (problem) {
    case "not_accepted":
      return m.conn_err_not_accepted();
    case "gone":
      return m.conn_err_replace_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
