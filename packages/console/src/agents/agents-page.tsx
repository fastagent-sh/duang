import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Logo } from "@duang-ai/ui/blocks/logo";
import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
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
import { Bot, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useCalls } from "../calls/calls-queries";
import { ClientLogo } from "../client-logo";
import { useGrants } from "../grants/grants-queries";
import { m, useM } from "../i18n";
import { CreateKeyDialog } from "../keys/create-key-dialog";
import { type TeamKey, useKeys } from "../keys/keys-queries";
import { RenameKeyDialog } from "../keys/rename-key-dialog";
import { formatDay } from "../lib/dates";
import { ConnectAgent } from "../overview/connect-agent";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { useTeam } from "../teams/team-layout";
import { AddAgentMenu } from "./add-agent-menu";
import { type Agent, agentsOf, byOf, nameOf, sinceOf } from "./agents";
import { DisconnectDialog } from "./disconnect-dialog";

function kindLabel(kind: Agent["kind"]): string {
  switch (kind) {
    case "mcp":
      return m.agents_kind_mcp();
    case "command_line":
      return m.agents_kind_cli();
    case "program":
      return m.agents_kind_program();
  }
}

function byLabel(kind: Agent["kind"], date: string): string {
  switch (kind) {
    case "mcp":
      return m.agents_by_mcp({ date });
    case "command_line":
      return m.agents_by_cli({ date });
    case "program":
      return m.agents_by_program({ date });
  }
}

const idOf = (agent: Agent) =>
  agent.kind === "mcp" ? agent.grant.id : agent.key.id;

/**
 * Who acts for the team: the MCP clients members approved, the command lines they signed in
 * with, and the programs given its keys. Each is named, and can be disconnected at once.
 */
export function AgentsPage() {
  const team = useTeam();
  const t = useM();
  const keys = useKeys(team.id);
  // With no agent the page is how to connect one: it looks for the one that is about to be.
  const grants = useGrants(team.id, { poll: "while-empty" });
  const calls = useCalls(team.id);
  const [disconnecting, setDisconnecting] = useState<Agent | null>(null);
  const [renaming, setRenaming] = useState<TeamKey | null>(null);
  const [adding, setAdding] = useState<"program" | null>(null);

  const problem = keys.problem ?? grants.problem;
  const agents =
    keys.keys === undefined || grants.grants === undefined
      ? undefined
      : agentsOf(keys.keys, grants.grants, calls.calls ?? []);

  return (
    <Page>
      <PageHeader
        title={t.agents_title()}
        description={t.agents_desc({ teamName: team.name })}
        actions={<AddAgentMenu onProgram={() => setAdding("program")} />}
      />
      {problem !== null ? (
        <LoadFailure
          onRetry={() => {
            keys.retry();
            grants.retry();
          }}
        >
          {t.agents_load_failed()}
        </LoadFailure>
      ) : agents === undefined ? (
        <Loading />
      ) : agents.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bot />
            </EmptyMedia>
            <EmptyTitle>{t.agents_empty_title()}</EmptyTitle>
            <EmptyDescription>{t.agents_empty_desc()}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="max-w-2xl text-left text-wrap">
            <ConnectAgent />
          </EmptyContent>
        </Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.agents_col_agent()}</TableHead>
              <TableHead>{t.agents_col_kind()}</TableHead>
              <TableHead>{t.agents_col_by()}</TableHead>
              <TableHead>{t.agents_col_last_call()}</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">{t.common_actions()}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.map((agent) => {
              const name = nameOf(agent);
              const by = byOf(agent);
              return (
                <TableRow key={idOf(agent)}>
                  <TableCell>
                    <span className="flex items-center gap-2 font-medium">
                      {agent.kind === "command_line" ? (
                        <Logo className="size-6 shrink-0" />
                      ) : agent.kind === "mcp" ? (
                        <ClientLogo name={name} className="size-6 shrink-0" />
                      ) : (
                        <EntityMark name={name} size="sm" />
                      )}
                      {name}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {kindLabel(agent.kind)}
                  </TableCell>
                  <TableCell>
                    {by ?? "—"}
                    <span className="block text-xs text-muted-foreground">
                      {byLabel(agent.kind, formatDay(sinceOf(agent)))}
                    </span>
                  </TableCell>
                  <TableCell>
                    {agent.lastCall !== undefined
                      ? formatDay(agent.lastCall)
                      : // A key's last use is kept; an agent's is looked for in the latest calls.
                        agent.kind === "mcp"
                        ? t.agents_last_none_lately()
                        : t.agents_last_never()}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label={t.common_actions_for({ name })}
                          />
                        }
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {agent.kind === "program" && (
                          <DropdownMenuItem
                            onClick={() => setRenaming(agent.key)}
                          >
                            {t.common_rename()}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => setDisconnecting(agent)}
                        >
                          {t.agents_disconnect()}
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
      {adding === "program" && (
        <CreateKeyDialog teamId={team.id} onClose={() => setAdding(null)} />
      )}
      {renaming && (
        <RenameKeyDialog
          teamId={team.id}
          target={renaming}
          onClose={() => setRenaming(null)}
        />
      )}
      {disconnecting && (
        <DisconnectDialog
          team={team}
          agent={disconnecting}
          onClose={() => setDisconnecting(null)}
        />
      )}
    </Page>
  );
}
