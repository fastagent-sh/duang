import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { useM } from "../i18n";
import { Link } from "../shell/routing";
import { causeOf, whatIsWantedMessage } from "./call-words";
import type { CallResult, CallSummary } from "./calls-queries";

/** What became of a call, in a word, and for a call that did not succeed why or what is wanted. */
export function CallStatus({
  call,
  teamId,
  causeShownElsewhere = false,
}: {
  call: CallSummary | CallResult;
  teamId: string;
  /** For a page that says the cause of a failure itself: then only the word. */
  causeShownElsewhere?: boolean;
}) {
  const t = useM();
  switch (call.state) {
    case "succeeded":
      return (
        <StatusBadge tone="success">{t.calls_status_succeeded()}</StatusBadge>
      );
    case "no_result":
      return (
        <StatusBadge tone="neutral">{t.calls_status_no_result()}</StatusBadge>
      );
    case "pending":
      return <StatusBadge tone="info">{t.calls_status_running()}</StatusBadge>;
    case "failed":
      if (causeShownElsewhere)
        return (
          <StatusBadge tone="danger">{t.calls_status_failed()}</StatusBadge>
        );
      return (
        <div className="grid justify-items-start gap-1">
          <StatusBadge tone="danger">{t.calls_status_failed()}</StatusBadge>
          <span className="text-xs text-muted-foreground">
            {causeOf(call.error)}
          </span>
        </div>
      );
    case "needs_user_action":
      if (causeShownElsewhere)
        return (
          <StatusBadge tone="warning">
            {t.calls_status_needs_action()}
          </StatusBadge>
        );
      return (
        <div className="grid justify-items-start gap-1">
          <StatusBadge tone="warning">
            {t.calls_status_needs_action()}
          </StatusBadge>
          <span className="text-xs text-muted-foreground">
            {call.user_action.kind === "connect_account" ? (
              <>
                {t.calls_action_connect_needed({
                  provider: call.user_action.provider,
                })}{" "}
                <Link
                  className="text-brand-text underline underline-offset-2"
                  to={`/teams/${teamId}/providers/${encodeURIComponent(call.user_action.provider)}`}
                >
                  {t.calls_action_connect_it()}
                </Link>
              </>
            ) : (
              whatIsWantedMessage(call.user_action.kind)
            )}
          </span>
        </div>
      );
  }
}
