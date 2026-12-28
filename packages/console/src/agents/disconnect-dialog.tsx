import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@duang-ai/ui/components/alert-dialog";
import { type GrantProblem, useRevokeGrant } from "../grants/grants-queries";
import { m, useM } from "../i18n";
import { keyProblemMessage } from "../keys/key-problems";
import { useRevokeKey } from "../keys/keys-queries";
import { type Agent, byOf, nameOf } from "./agents";

function grantProblemMessage(problem: GrantProblem): string {
  switch (problem) {
    case "forbidden":
      return m.agents_grant_err_forbidden();
    case "gone":
      return m.agents_grant_err_gone();
    case "unreachable":
      return m.common_server_unreachable();
    case "failed":
      return m.common_action_failed();
  }
}

/** What stops when it is disconnected, and what it takes to have it back. */
function afterwards(agent: Agent, teamName: string): string {
  const name = nameOf(agent);
  if (agent.kind === "mcp") {
    return m.agents_disconnect_mcp_desc({
      name,
      teamName,
      member: byOf(agent) ?? m.agents_disconnect_member_fallback(),
    });
  }
  if (agent.kind === "command_line") {
    return m.agents_disconnect_cli_desc({ name, teamName });
  }
  return m.agents_disconnect_key_desc({ name, teamName });
}

/** Asks before an agent is disconnected, saying what that stops. */
export function DisconnectDialog({
  team,
  agent,
  onClose,
}: {
  team: { id: string; name: string };
  agent: Agent;
  onClose(): void;
}) {
  const t = useM();
  const grant = useRevokeGrant(team.id);
  const key = useRevokeKey(team.id);
  const pending = agent.kind === "mcp" ? grant.pending : key.pending;
  const problem =
    agent.kind === "mcp"
      ? grant.problem === null
        ? null
        : grantProblemMessage(grant.problem)
      : key.problem === null
        ? null
        : keyProblemMessage(key.problem);
  const disconnect = () =>
    agent.kind === "mcp"
      ? grant.revokeGrant(agent.grant.id, onClose)
      : key.revokeKey(agent.key.id, onClose);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.agents_disconnect_title({ name: nameOf(agent) })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {afterwards(agent, team.name)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={disconnect}
          >
            {t.agents_disconnect()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
