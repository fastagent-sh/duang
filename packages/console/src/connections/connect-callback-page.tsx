import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { buttonVariants } from "@duang-ai/ui/components/button";
import { type ReactNode, useEffect, useState } from "react";
import { m, useM } from "../i18n";
import { Loading } from "../shell/loading";
import { Link, useSearchParams } from "../shell/routing";
import { useActiveTeam } from "../teams/active-team-store";
import {
  type ApprovalProblem,
  type ConnectableProvider,
  type ConnectionApproval,
  useFinishApproval,
} from "./connections-queries";

function approvalProblemMessage(problem: ApprovalProblem): string {
  switch (problem) {
    case "not_theirs":
      return m.conn_approval_not_theirs();
    case "used_up":
      return m.conn_approval_used_up();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.conn_approval_failed();
  }
}

/**
 * Where a provider sends the person back after they approved it, or did not. What it was given is
 * handed on to the server once, and the page says how it ended.
 */
export function ConnectCallbackPage() {
  const [params] = useSearchParams();
  const t = useM();
  // Read once: the code is single use, and the address is not kept with it in the history.
  const [answer] = useState(() => {
    const state = params.get("state");
    const code = params.get("code");
    const error = params.get("error");
    if (state === null) return undefined;
    if (code !== null) return { state, code };
    return { state, error: error ?? "no_code" };
  });

  useEffect(() => {
    if (window.location.search !== "") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const { outcome, problem } = useFinishApproval(answer);
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      {answer === undefined || problem !== null ? (
        <Ended title={t.conn_connect_account_title()}>
          <Alert variant="destructive">
            <AlertDescription>
              {answer === undefined
                ? t.conn_callback_nothing_back()
                : approvalProblemMessage(problem ?? "failed")}
            </AlertDescription>
          </Alert>
          <Link className={buttonVariants({ variant: "outline" })} to="/">
            {t.common_go_to_teams()}
          </Link>
        </Ended>
      ) : outcome === undefined ? (
        <Loading />
      ) : (
        <Outcome outcome={outcome} />
      )}
    </main>
  );
}

function Outcome({ outcome }: { outcome: ConnectionApproval }) {
  const t = useM();
  const { provider, team } = outcome;
  const remember = useActiveTeam((state) => state.remember);

  useEffect(() => {
    remember(team.id);
  }, [team.id, remember]);
  const connections = (
    <Link
      className={buttonVariants({
        variant: outcome.kind === "connected" ? "default" : "outline",
      })}
      to={`/teams/${team.id}/providers/${encodeURIComponent(provider.name)}`}
    >
      {t.conn_go_to_provider({ title: provider.title })}
    </Link>
  );
  if (outcome.kind === "connected")
    return (
      <Ended
        provider={provider}
        title={t.conn_connected_title({ title: provider.title })}
        description={t.conn_connected_desc({
          account: outcome.connection.account?.label ?? outcome.connection.name,
          teamName: team.name,
        })}
      >
        {connections}
      </Ended>
    );
  const again = (
    <Link className={buttonVariants()} to={new URL(outcome.link_url).pathname}>
      {t.common_retry()}
    </Link>
  );
  return (
    <Ended
      provider={provider}
      title={t.conn_not_connected_title({ title: provider.title })}
    >
      <Alert variant="destructive">
        <AlertDescription>
          {whyNot(outcome)}
          {outcome.kind === "missing_scopes" && (
            <ul className="mt-1 font-mono text-xs">
              {outcome.missing.map((scope) => (
                <li key={scope}>{scope}</li>
              ))}
            </ul>
          )}
        </AlertDescription>
      </Alert>
      <div className="flex gap-2">
        {again}
        {connections}
      </div>
    </Ended>
  );
}

function whyNot(
  outcome: Exclude<ConnectionApproval, { kind: "connected" }>,
): string {
  const title = outcome.provider.title;
  switch (outcome.kind) {
    case "denied":
      return m.conn_why_denied({ title });
    case "missing_scopes":
      return m.conn_why_missing_scopes({ title });
    case "different_account":
      return m.conn_why_different_account({
        approved: outcome.approved,
        expected: outcome.expected,
      });
    case "failed":
      return m.conn_why_failed({ title });
  }
}

function Ended({
  provider,
  title,
  description,
  children,
}: {
  provider?: ConnectableProvider;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <CenteredPanel>
      <CenteredPanelHeader>
        <div className="flex items-center gap-3">
          {provider !== undefined && (
            <EntityMark name={provider.title} image={provider.logo} />
          )}
          <CenteredPanelTitle>{title}</CenteredPanelTitle>
        </div>
        {description !== undefined && (
          <CenteredPanelDescription>{description}</CenteredPanelDescription>
        )}
      </CenteredPanelHeader>
      <CenteredPanelContent className="justify-items-start gap-3">
        {children}
      </CenteredPanelContent>
    </CenteredPanel>
  );
}
