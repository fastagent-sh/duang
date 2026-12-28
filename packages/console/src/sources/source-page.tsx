import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@duang-ai/ui/components/alert";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useState } from "react";
import { providerCopy } from "../catalog-zh";
import { ConnectDialog } from "../connections/connect-dialog";
import {
  connectionProblemMessage,
  stoppedBecauseMessage,
} from "../connections/connection-problems";
import {
  type ConnectableProvider,
  type Connection,
  useConnectableProviders,
  useConnections,
  useMakeDefaultConnection,
} from "../connections/connections-queries";
import { ConnectionsTable } from "../connections/connections-table";
import { DeleteConnectionDialog } from "../connections/delete-connection-dialog";
import { RenameConnectionDialog } from "../connections/rename-connection-dialog";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { m, useLocale, useM } from "../i18n";
import { useMembers } from "../members/members-queries";
import { RecentCalls } from "../overview/recent-calls";
import { useStage } from "../overview/use-stage";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useParams } from "../shell/routing";
import { Section } from "../shell/section";
import { useTeam } from "../teams/team-layout";
import { AskCards } from "./ask-cards";
import { Authority, SourceCapabilities } from "./source-capabilities";
import { SourceState } from "./source-item";
import { SourceStart } from "./source-start";
import { type Source, useSource } from "./sources-queries";

function connectWords(
  source: Source,
  connectable: ConnectableProvider | undefined,
): string | undefined {
  if (connectable === undefined) return undefined;
  if (source.state === "stopped") return m.common_reconnect();
  if (source.kind === "app") return m.common_connect();
  if (source.state === "not_connected" || source.state === "deployment")
    return connectable.kind === "oauth"
      ? m.common_connect()
      : m.sources_state_add_key();
  if (source.state === "connected")
    return connectable.kind === "oauth"
      ? m.sources_state_add_another_account()
      : m.sources_state_add_another_key();
  return undefined;
}

function stateLine(
  source: Source,
  displayTitle: string,
  productName: string,
): string | undefined {
  const account =
    source.connection.state === "none" ? undefined : source.connection.name;
  switch (source.state) {
    case "connected":
      return account === undefined
        ? m.sources_state_line_connected_anon()
        : m.sources_state_line_connected({ account });
    case "stopped":
      return account === undefined
        ? m.sources_state_line_stopped_anon()
        : m.sources_state_line_stopped({ account, title: displayTitle });
    case "free":
      return m.sources_state_line_free();
    case "deployment":
      return source.kind === "app"
        ? m.sources_state_line_deployment_app({ productName })
        : m.sources_state_line_deployment_data({ productName });
    case "not_connected":
      return source.kind === "app"
        ? m.sources_state_line_unconnected_app()
        : m.sources_state_line_unconnected_data();
  }
}

export function SourcePage() {
  const team = useTeam();
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { productName = DEFAULT_PRODUCT_NAME, renderSourceBanner } =
    useConsoleOptions();
  const { provider = "" } = useParams();
  const { source: found, problem, retry } = useSource(team.id, provider);
  const { providers } = useConnectableProviders(team.id);
  const connections = useConnections(team.id);
  const makeDefault = useMakeDefaultConnection(team.id);
  const { members } = useMembers(team.id);
  const { stage, calls, agent } = useStage(team.id);
  const [connecting, setConnecting] = useState<{
    provider: ConnectableProvider;
    repairing?: { id: string; name: string };
  } | null>(null);
  const [renaming, setRenaming] = useState<Connection | null>(null);
  const [deleting, setDeleting] = useState<Connection | null>(null);
  const [typed, setTyped] = useState("");

  if (problem !== null && problem !== "not_found")
    return (
      <Page>
        <PageHeader title={t.sources_detail_provider_title()} />
        <LoadFailure onRetry={retry}>
          {t.sources_detail_load_failed()}
        </LoadFailure>
      </Page>
    );
  if (problem === "not_found")
    return (
      <Page>
        <PageHeader title={t.sources_detail_provider_title()} />
        <p className="text-sm text-muted-foreground">
          {t.sources_detail_not_found()}
        </p>
        <div>
          <Link
            className={buttonVariants({ variant: "outline" })}
            to={`/teams/${team.id}/data`}
          >
            {t.sources_back_to_data()}
          </Link>
        </div>
      </Page>
    );
  if (found === undefined)
    return (
      <Page>
        <PageHeader title={t.sources_detail_provider_title()} />
        <Loading />
      </Page>
    );

  const { provider: source } = found;
  const localized = providerCopy(
    source.name,
    { title: source.title, summary: source.summary ?? "" },
    locale,
  );
  const connectable = providers?.find((one) => one.name === source.name);
  const action = connectWords(source, connectable);
  const app = source.kind === "app";
  const accounts = (connections.connections ?? []).filter(
    (one) => one.provider === source.name,
  );
  const broken = accounts.filter((one) => one.state.kind !== "active");
  const connectButton =
    action !== undefined && connectable !== undefined ? (
      <Button
        aria-label={t.sources_action_for({ action, title: localized.title })}
        onClick={() =>
          setConnecting({
            provider: connectable,
            ...(source.state === "stopped" && source.connection.state !== "none"
              ? {
                  repairing: {
                    id: source.connection.id,
                    name: source.connection.name,
                  },
                }
              : {}),
          })
        }
      >
        {action}
      </Button>
    ) : undefined;
  const usable = source.state !== "not_connected" && source.state !== "stopped";
  const mine = (calls ?? []).filter(
    (call) =>
      ("provider" in call && call.provider === source.name) ||
      ("operation" in call &&
        call.operation?.startsWith(`${source.name}/`) === true) ||
      (call.state === "succeeded" || call.state === "no_result"
        ? call.served_by.provider === source.name
        : false),
  );
  const reconnectTo = (connection: Connection) =>
    connectable === undefined
      ? undefined
      : () =>
          setConnecting({
            provider: connectable,
            repairing: { id: connection.id, name: connection.name },
          });

  return (
    <Page>
      <div className="grid gap-3">
        <div className="flex items-start gap-3">
          <EntityMark name={localized.title} image={source.logo} size="lg" />
          <div className="min-w-0 flex-1">
            <PageHeader
              title={localized.title}
              description={
                <>
                  {localized.summary}{" "}
                  <Badge variant="secondary">
                    {source.custom
                      ? t.sources_badge_custom()
                      : app
                        ? t.sources_badge_app()
                        : t.sources_badge_data()}
                  </Badge>
                </>
              }
              actions={connectButton}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <SourceState source={source} />
          <span className="text-muted-foreground">
            {stateLine(source, localized.title, productName)}
          </span>
          {source.custom && (
            <Link
              className="text-muted-foreground underline underline-offset-4"
              to={`/teams/${team.id}/developers/apis`}
            >
              {t.sources_manage_in_developers()}
            </Link>
          )}
        </div>
        {renderSourceBanner?.({ team, source })}
      </div>
      {stage === "connect" && (
        <SourceStart teamId={team.id} team={team.name} source={source} />
      )}
      {app && (
        <Authority source={source} limits={found.limits} team={team.name} />
      )}
      {accounts.length > 0 && (
        <Section title={t.sources_accounts_heading()}>
          {makeDefault.problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {connectionProblemMessage(makeDefault.problem)}
              </AlertDescription>
            </Alert>
          )}
          {broken.map((connection) => {
            const reconnect = reconnectTo(connection);
            return (
              <Alert key={connection.id} variant="destructive">
                <AlertTitle>
                  {t.sources_stopped_title({ name: connection.name })}
                </AlertTitle>
                <AlertDescription>
                  {connection.state.kind === "needs_authorization" &&
                    stoppedBecauseMessage(connection.state.reason)}
                </AlertDescription>
                {reconnect && (
                  <AlertAction>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t.sources_reconnect_aria({
                        name: connection.name,
                      })}
                      onClick={reconnect}
                    >
                      {t.common_reconnect()}
                    </Button>
                  </AlertAction>
                )}
              </Alert>
            );
          })}
          <ConnectionsTable
            connections={accounts}
            titleOf={() => localized.title}
            logoOf={() => source.logo}
            onRename={setRenaming}
            onMakeDefault={(connection) =>
              makeDefault.makeDefault(connection.id)
            }
            onReconnect={reconnectTo}
            onDelete={setDeleting}
            addedBy={(connection) =>
              members?.find((one) => one.user.id === connection.created_by)
                ?.user.name
            }
          />
        </Section>
      )}
      {stage === "use" && mine.length > 0 && (
        <RecentCalls teamId={team.id} calls={mine} />
      )}
      <AskCards source={source} ask={found.ask} usable={usable} agent={agent} />
      <SourceCapabilities
        teamId={team.id}
        source={source}
        operations={found.operations}
        searched={typed}
        onSearch={setTyped}
      />
      {connecting && (
        <ConnectDialog
          team={team}
          provider={connecting.provider}
          {...(connecting.repairing === undefined
            ? {}
            : { repairing: connecting.repairing })}
          onClose={() => setConnecting(null)}
        />
      )}
      {renaming && (
        <RenameConnectionDialog
          teamId={team.id}
          target={renaming}
          onClose={() => setRenaming(null)}
        />
      )}
      {deleting && (
        <DeleteConnectionDialog
          teamId={team.id}
          target={deleting}
          onClose={() => setDeleting(null)}
        />
      )}
    </Page>
  );
}
