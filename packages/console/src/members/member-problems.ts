import { m } from "../i18n";
import type {
  InviteProblem,
  MemberProblem,
  OfferProblem,
} from "./members-queries";

export function memberProblemMessage(problem: MemberProblem): string {
  switch (problem) {
    case "forbidden":
      return m.member_err_forbidden();
    case "gone":
      return m.member_err_gone();
    case "last_owner":
      return m.member_err_last_owner();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function inviteProblemMessage(problem: InviteProblem): string {
  switch (problem) {
    case "email_invalid":
      return m.invite_err_email_invalid();
    case "already_member":
      return m.invite_err_already_member();
    case "already_invited":
      return m.invite_err_already_invited();
    case "limit_reached":
      return m.invite_err_limit_reached();
    case "forbidden":
      return m.invite_err_forbidden();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

export function offerProblemMessage(problem: OfferProblem): string {
  switch (problem) {
    case "missing":
      return m.offer_err_missing();
    case "not_for_you":
      return m.offer_err_not_for_you();
    case "email_not_verified":
      return m.offer_err_email_not_verified();
    case "too_many_requests":
      return m.offer_err_too_many_requests();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}
