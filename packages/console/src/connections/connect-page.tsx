import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useEffect, useState } from "react";
import { useM } from "../i18n";
import { leaveTo } from "../oauth/leave-to";
import { Loading } from "../shell/loading";
import { Link, useNavigate, useParams } from "../shell/routing";
import { useActiveTeam } from "../teams/active-team-store";
import { AppSetup } from "./app-setup";
import { ApproveForm } from "./approve-form";
import { linkProblemMessage } from "./connection-problems";
import {
  type ConnectionLinkPage,
  useCompleteConnectionLink,
  useConnectionLink,
  useConnections,
  useSaveTeamOAuthApp,
  useStartApproval,
} from "./connections-queries";
import { SecretForm } from "./secret-form";

/** Where a member connects a provider account from a connection link. */
export function ConnectPage() {
  const { token = "" } = useParams();
  const t = useM();
  const { page, problem, retry } = useConnectionLink(token);
  return (
    <main className="flex h-dvh items-center justify-center overflow-hidden p-4">
      {problem !== null ? (
        <CenteredPanel>
          <CenteredPanelHeader>
            <CenteredPanelTitle>
              {t.conn_connect_account_title()}
            </CenteredPanelTitle>
          </CenteredPanelHeader>
          <CenteredPanelContent className="justify-items-start gap-3">
            <Alert variant="destructive">
              <AlertDescription>{linkProblemMessage(problem)}</AlertDescription>
            </Alert>
            {problem === "unreachable" || problem === "failed" ? (
              <Button variant="outline" onClick={retry}>
                {t.common_retry()}
              </Button>
            ) : (
              <Link className={buttonVariants({ variant: "outline" })} to="/">
                {t.common_go_to_teams()}
              </Link>
            )}
          </CenteredPanelContent>
        </CenteredPanel>
      ) : page === undefined ? (
        <Loading />
      ) : (
        <ConnectForm token={token} page={page} />
      )}
    </main>
  );
}

/**
 * What a call asked for, as a person reads it: a request's method and path. The provider is named
 * on the page already, and an address with its host is longer than a line has room for.
 */
function wantedLine(wanted: string): string {
  const [method, address] = wanted.split(" ", 2);
  if (method === undefined || address === undefined) return wanted;
  try {
    return `${method} ${new URL(address).pathname}`;
  } catch {
    return wanted;
  }
}

function ConnectForm({
  token,
  page,
}: {
  token: string;
  page: ConnectionLinkPage;
}) {
  const t = useM();
  const navigate = useNavigate();
  const { complete, pending, problem } = useCompleteConnectionLink(token);
  const approval = useStartApproval();
  const teamOAuthApp = useSaveTeamOAuthApp(page.team.id, token);
  const { connections } = useConnections(page.team.id);
  const repairedConnection = connections?.find(
    (one) => one.id === page.repairs,
  );
  const repaired = repairedConnection?.name;
  const remember = useActiveTeam((state) => state.remember);

  const supportsOAuth =
    page.provider.supports_oauth ?? page.provider.kind === "oauth";
  const supportsApiKey =
    page.provider.supports_api_key ?? page.provider.kind === "api_key";
  const isDualMode = supportsOAuth && supportsApiKey;
  const isLark =
    page.provider.name === "feishu" || page.provider.name === "lark";
  const initialMode: "api_key" | "oauth" =
    repairedConnection?.kind ??
    (page.provider.kind === "oauth" ? "oauth" : "api_key");
  const [mode, setMode] = useState<"api_key" | "oauth">(initialMode);
  const [editingOAuthApp, setEditingOAuthApp] = useState(false);

  useEffect(() => {
    remember(page.team.id);
  }, [page.team.id, remember]);

  const activeMode = isDualMode ? mode : supportsOAuth ? "oauth" : "api_key";
  const needsTeamOAuthSetup =
    activeMode === "oauth" &&
    page.oauth_app !== undefined &&
    (!page.oauth_app.configured || editingOAuthApp);
  const usesGuidedAppSetup = activeMode === "api_key" && isLark;

  const teamOAuthError =
    teamOAuthApp.problem === null
      ? null
      : teamOAuthApp.problem === "forbidden"
        ? t.conn_oauth_app_forbidden()
        : linkProblemMessage(teamOAuthApp.problem);

  return (
    <CenteredPanel className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
      <CenteredPanelHeader className="shrink-0">
        <div className="flex items-center gap-3">
          <EntityMark name={page.provider.title} image={page.provider.logo} />
          <CenteredPanelTitle>
            {page.repairs === null
              ? t.conn_dialog_title_connect({ title: page.provider.title })
              : t.conn_dialog_title_reconnect({ title: page.provider.title })}
          </CenteredPanelTitle>
        </div>
        <CenteredPanelDescription>
          {page.repairs === null
            ? t.conn_link_desc_new({ teamName: page.team.name })
            : activeMode === "oauth"
              ? t.conn_dialog_desc_repair_oauth({
                  name: repaired ?? t.conn_link_fallback_account(),
                  teamName: page.team.name,
                })
              : t.conn_dialog_desc_repair_secret({
                  name: repaired ?? t.conn_link_fallback_connection(),
                  teamName: page.team.name,
                })}
          {page.wanted !== null && (
            <span className="mt-2 block">
              {t.conn_link_wanted()}{" "}
              <code
                title={page.wanted}
                className="inline-block max-w-full truncate rounded bg-muted px-1.5 py-0.5 align-bottom font-mono text-xs text-foreground"
              >
                {wantedLine(page.wanted)}
              </code>
            </span>
          )}
        </CenteredPanelDescription>
      </CenteredPanelHeader>

      <CenteredPanelContent className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        {isDualMode && page.repairs === null && (
          <div className="grid shrink-0 grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
            {page.provider.kind === "oauth" ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={activeMode === "oauth" ? "default" : "ghost"}
                  onClick={() => setMode("oauth")}
                >
                  {t.conn_mode_oauth()}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeMode === "api_key" ? "default" : "ghost"}
                  onClick={() => setMode("api_key")}
                >
                  {t.conn_mode_api_key()}
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={activeMode === "api_key" ? "default" : "ghost"}
                  onClick={() => setMode("api_key")}
                >
                  {t.conn_mode_app_credentials()}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeMode === "oauth" ? "default" : "ghost"}
                  onClick={() => setMode("oauth")}
                >
                  {t.conn_team_oauth()}
                </Button>
              </>
            )}
          </div>
        )}

        {activeMode === "oauth" && isLark && (
          <Alert className="shrink-0">
            <AlertDescription>{t.conn_mail_shared()}</AlertDescription>
          </Alert>
        )}

        {activeMode === "oauth" ? (
          needsTeamOAuthSetup && page.oauth_app !== undefined ? (
            <AppSetup
              provider={page.provider}
              app={page.oauth_app}
              busy={teamOAuthApp.pending}
              error={teamOAuthError}
              onCancel={() => setEditingOAuthApp(false)}
              onSave={(clientId, clientSecret) => {
                if (page.oauth_app === undefined) return;
                teamOAuthApp.save(
                  page.oauth_app.app,
                  { client_id: clientId, client_secret: clientSecret },
                  () => setEditingOAuthApp(false),
                );
              }}
            />
          ) : (
            <div className="grid min-h-0 gap-3 overflow-y-auto">
              <ApproveForm
                provider={page.provider}
                problem={
                  approval.problem === null
                    ? null
                    : linkProblemMessage(approval.problem)
                }
                pending={approval.pending}
                onApprove={() => approval.start({ token }, leaveTo)}
              />
              {page.oauth_app !== undefined && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="truncate font-mono">
                    {t.conn_oauth_app_current({
                      clientId: page.oauth_app.client_id ?? "",
                    })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingOAuthApp(true)}
                  >
                    {t.conn_oauth_app_update()}
                  </Button>
                </div>
              )}
            </div>
          )
        ) : usesGuidedAppSetup ? (
          <AppSetup provider={page.provider} busy={pending}>
            <SecretForm
              provider={page.provider}
              problem={problem === null ? null : linkProblemMessage(problem)}
              pending={pending}
              formId="key-setup"
              hideKeySource
              hideActions
              onSubmit={(given) =>
                complete(given, () =>
                  navigate(
                    `/teams/${page.team.id}/providers/${encodeURIComponent(page.provider.name)}`,
                  ),
                )
              }
            />
          </AppSetup>
        ) : (
          <div className="min-h-0 overflow-y-auto">
            <SecretForm
              provider={page.provider}
              problem={problem === null ? null : linkProblemMessage(problem)}
              pending={pending}
              onSubmit={(given) =>
                complete(given, () =>
                  navigate(
                    `/teams/${page.team.id}/providers/${encodeURIComponent(page.provider.name)}`,
                  ),
                )
              }
            />
          </div>
        )}
      </CenteredPanelContent>
    </CenteredPanel>
  );
}
