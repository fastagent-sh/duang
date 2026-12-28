import { m } from "../i18n";
import type {
  CreateUserProblem,
  PasswordProblem,
  UserProblem,
  UsersProblem,
} from "./users-queries";

export function usersProblemMessage(problem: UsersProblem): string {
  switch (problem) {
    case "forbidden":
      return m.users_err_list_forbidden();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.users_err_list_failed();
  }
}

export function createUserProblemMessage(problem: CreateUserProblem): string {
  switch (problem) {
    case "email_invalid":
      return m.invite_err_email_invalid();
    case "email_taken":
      return m.users_err_email_taken();
    case "password_too_short":
      return m.users_err_password_short();
    case "password_too_long":
      return m.users_err_password_long();
    case "forbidden":
      return m.users_err_add_forbidden();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function userProblemMessage(problem: UserProblem): string {
  switch (problem) {
    case "forbidden":
      return m.users_err_action_forbidden();
    case "gone":
      return m.users_err_gone();
    case "last_owner":
      return m.users_err_last_owner();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function passwordProblemMessage(problem: PasswordProblem): string {
  switch (problem) {
    case "password_too_short":
      return m.users_err_password_short();
    case "password_too_long":
      return m.users_err_password_long();
    case "forbidden":
      return m.users_err_password_forbidden();
    case "gone":
      return m.users_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
