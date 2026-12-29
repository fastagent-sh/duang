import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Button } from "@duang-ai/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { Blocks, MoreHorizontal, Plus, Search } from "lucide-react";
import { useState } from "react";
import { ConnectDialog } from "../connections/connect-dialog";
import {
  type ConnectableProvider,
  useConnections,
} from "../connections/connections-queries";
import { useM } from "../i18n";
import { formatDay } from "../lib/dates";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { matches, SearchField } from "../shell/search-field";
import { TabIntro } from "../shell/section-layout";
import { useTeam } from "../teams/team-layout";
import { ImportOperationsDialog } from "./import-operations-dialog";
import { describeInjection } from "./injection";
import { type CustomProvider, useCustomProviders } from "./providers-queries";
import { RegisterProviderDialog } from "./register-provider-dialog";
import { RemoveOperationsDialog } from "./remove-operations-dialog";
import { RemoveProviderDialog } from "./remove-provider-dialog";

/** What a connection to a team's own provider asks for. */
function connectable(provider: CustomProvider): ConnectableProvider {
  // A team's own provider is always connected with a pasted secret.
  return {
    name: provider.name,
    title: provider.name,
    kind: "api_key",
    fields: provider.fields.map((name) => ({ name, secret: true })),
  };
}

/** The APIs a team registered of its own, which only that team's agents can reach. */
export function ProvidersPage() {
  const team = useTeam();
  const t = useM();
  const providers = useCustomProviders(team.id);
  const connections = useConnections(team.id);
  const [registering, setRegistering] = useState(false);
  const [connecting, setConnecting] = useState<ConnectableProvider | null>(
    null,
  );
  const [importing, setImporting] = useState<CustomProvider | null>(null);
  const [unimporting, setUnimporting] = useState<CustomProvider | null>(null);
  const [removing, setRemoving] = useState<CustomProvider | null>(null);
  const [search, setSearch] = useState("");

  const problem = providers.problem ?? connections.problem;
  const accountsOf = (name: string) =>
    (connections.connections ?? []).filter((one) => one.provider === name)
      .length;
  const register = () => setRegistering(true);
  // A provider is found by its name, or by the address it is called at.
  const shown = (providers.providers ?? []).filter((provider) =>
    matches(search, [provider.name, provider.base_url]),
  );

  return (
    <>
      <TabIntro
        action={
          providers.providers !== undefined &&
          providers.providers.length > 0 && (
            <Button onClick={register}>
              <Plus />
              {t.providers_register_button()}
            </Button>
          )
        }
      >
        {t.providers_intro()}
      </TabIntro>

      {problem !== null ? (
        <LoadFailure
          onRetry={() => {
            providers.retry();
            connections.retry();
          }}
        >
          {t.providers_load_failed()}
        </LoadFailure>
      ) : providers.providers === undefined ||
        connections.connections === undefined ? (
        <Loading />
      ) : providers.providers.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Blocks />
            </EmptyMedia>
            <EmptyTitle>{t.providers_empty_title()}</EmptyTitle>
            <EmptyDescription>
              {t.providers_empty_desc({ teamName: team.name })}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={register}>
              <Plus />
              {t.providers_register_button()}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <SearchField
            label={t.providers_search_label()}
            value={search}
            onChange={setSearch}
          />
          {shown.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search />
                </EmptyMedia>
                <EmptyTitle>{t.providers_no_match_title()}</EmptyTitle>
                <EmptyDescription>
                  {t.providers_no_match_desc({ query: search.trim() })}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.providers_col_provider()}</TableHead>
                  <TableHead>{t.providers_col_key_goes_in()}</TableHead>
                  <TableHead>{t.providers_col_operations()}</TableHead>
                  <TableHead>{t.providers_col_connection()}</TableHead>
                  <TableHead>{t.common_added()}</TableHead>
                  <TableHead>{t.providers_col_added_by()}</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">{t.common_actions()}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((provider) => {
                  const accounts = accountsOf(provider.name);
                  return (
                    <TableRow key={provider.name}>
                      <TableCell>
                        <div className="grid min-w-0">
                          <span className="truncate font-medium">
                            {provider.name}
                          </span>
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {provider.base_url}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {provider.inject.map((one) => (
                          <div key={describeInjection(one)}>
                            {describeInjection(one)}
                          </div>
                        ))}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {/* Without operations, agents reach it at its address. */}
                        {provider.operations.length === 0
                          ? t.providers_ops_none()
                          : provider.operations.length === 1
                            ? t.providers_ops_one()
                            : t.providers_ops_many({
                                count: String(provider.operations.length),
                              })}
                      </TableCell>
                      <TableCell>
                        {accounts > 0 ? (
                          <StatusBadge tone="success">
                            {t.providers_status_connected()}
                          </StatusBadge>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={t.providers_connect_aria({
                              name: provider.name,
                            })}
                            onClick={() => setConnecting(connectable(provider))}
                          >
                            {t.common_connect()}
                          </Button>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDay(provider.created_at)}
                      </TableCell>
                      <TableCell>
                        {/* Nameless when their account is gone, or when they never gave a name. */}
                        {provider.created_by.name || "—"}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="outline"
                                size="icon-sm"
                                aria-label={t.common_actions_for({
                                  name: provider.name,
                                })}
                              />
                            }
                          >
                            <MoreHorizontal />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {accounts > 0 && (
                              <DropdownMenuItem
                                onClick={() =>
                                  setConnecting(connectable(provider))
                                }
                              >
                                {t.providers_action_connect_another()}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => setImporting(provider)}
                            >
                              {t.providers_action_import_ops()}
                            </DropdownMenuItem>
                            {provider.operations.length > 0 && (
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => setUnimporting(provider)}
                              >
                                {t.providers_action_remove_ops()}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setRemoving(provider)}
                            >
                              {t.common_remove()}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </>
      )}

      {registering && (
        <RegisterProviderDialog
          teamId={team.id}
          onClose={() => setRegistering(false)}
          onRegistered={(provider) => {
            setRegistering(false);
            // The next thing a registered provider needs is its key.
            setConnecting(connectable(provider));
          }}
        />
      )}
      {connecting && (
        <ConnectDialog
          team={team}
          provider={connecting}
          onClose={() => setConnecting(null)}
        />
      )}
      {importing && (
        <ImportOperationsDialog
          teamId={team.id}
          target={importing}
          onClose={() => setImporting(null)}
        />
      )}
      {unimporting && (
        <RemoveOperationsDialog
          teamId={team.id}
          target={unimporting}
          onClose={() => setUnimporting(null)}
        />
      )}
      {removing && (
        <RemoveProviderDialog
          teamId={team.id}
          target={removing}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
