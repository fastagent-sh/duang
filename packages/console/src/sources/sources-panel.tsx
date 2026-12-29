import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@duang-ai/ui/components/collapsible";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ConnectDialog } from "../connections/connect-dialog";
import {
  connectionProblemMessage,
  stoppedBecauseMessage,
} from "../connections/connection-problems";
import {
  type Connection,
  useConnectableProviders,
  useConnections,
  useMakeDefaultConnection,
} from "../connections/connections-queries";
import { ConnectionsTable } from "../connections/connections-table";
import { DeleteConnectionDialog } from "../connections/delete-connection-dialog";
import { RenameConnectionDialog } from "../connections/rename-connection-dialog";
import { useM } from "../i18n";
import { useMembers } from "../members/members-queries";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { useTeam } from "../teams/team-layout";
import { appsOf, dataOf } from "./arrange";
import {
  connectionAction,
  connectionsFor,
  type SourceConnectionAction,
} from "./source-connection";
import { SourcePicker } from "./source-picker";
import { type Source, useSources } from "./sources-queries";

/** Both directories start with the team's accounts, followed by sources it can connect. */
export function SourcesPanel({
  kind,
  header,
}: {
  kind: Source["kind"];
  header?: (actions?: ReactNode) => ReactNode;
}) {
  const team = useTeam();
  const t = useM();
  const sourcesQuery = useSources(team.id);
  const connectionsQuery = useConnections(team.id);
  const providersQuery = useConnectableProviders(team.id);
  const makeDefault = useMakeDefaultConnection(team.id);
  const { members } = useMembers(team.id);
  const [connecting, setConnecting] = useState<SourceConnectionAction | null>(
    null,
  );
  const [renaming, setRenaming] = useState<Connection | null>(null);
  const [deleting, setDeleting] = useState<Connection | null>(null);
  const app = kind === "app";
  const sources =
    sourcesQuery.sources === undefined
      ? []
      : (app ? appsOf : dataOf)(sourcesQuery.sources);
  const accounts = connectionsFor(sources, connectionsQuery.connections ?? []);
  const broken = accounts.filter((one) => one.state.kind !== "active");
  const sourceOf = (provider: string) =>
    sources.find((one) => one.name === provider);
  const reconnectTo = (connection: Connection) => {
    const provider = providersQuery.providers?.find(
      (one) => one.name === connection.provider,
    );
    return provider === undefined
      ? undefined
      : () =>
          setConnecting({
            label: t.common_reconnect(),
            provider,
            repairing: { id: connection.id, name: connection.name },
          });
  };

  if (
    sourcesQuery.problem !== null ||
    connectionsQuery.problem !== null ||
    providersQuery.problem !== null
  )
    return (
      <>
        {header?.()}
        <LoadFailure
          onRetry={() => {
            sourcesQuery.retry();
            connectionsQuery.retry();
            providersQuery.retry();
          }}
        >
          {app ? t.sources_apps_load_failed() : t.sources_data_load_failed()}
        </LoadFailure>
      </>
    );
  if (
    sourcesQuery.sources === undefined ||
    connectionsQuery.connections === undefined ||
    providersQuery.providers === undefined
  )
    return (
      <>
        {header?.()}
        <Loading />
      </>
    );

  const providers = providersQuery.providers;
  const trigger = (
    <CollapsibleTrigger
      render={<Button variant="outline" className="group justify-self-start" />}
    >
      {t.sources_connected_heading()} ({accounts.length})
      <ChevronDown className="transition-transform group-aria-expanded:rotate-180" />
    </CollapsibleTrigger>
  );
  return (
    <>
      {accounts.length > 0 ? (
        <Collapsible className="grid gap-3">
          {header ? header(trigger) : trigger}
          <CollapsibleContent className="min-w-0">
            <ConnectionsTable
              connections={accounts}
              titleOf={(provider) => sourceOf(provider)?.title ?? provider}
              logoOf={(provider) => sourceOf(provider)?.logo}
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
          </CollapsibleContent>
        </Collapsible>
      ) : (
        header?.()
      )}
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
      <SourcePicker
        teamId={team.id}
        kind={kind}
        sources={sources}
        accountsOf={(source) =>
          accounts.filter((one) => one.provider === source.name).length
        }
        actionFor={(source) => connectionAction(source, providers)}
        onConnect={setConnecting}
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
    </>
  );
}
