import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { useM } from "../i18n";
import { formatCompactMoment, formatMoment } from "../lib/dates";
import {
  type Attention,
  attentionPath,
  stoppedTitleOf,
} from "../overview/home";
import { Link, useNavigate } from "../shell/routing";
import { targetOf } from "./call-facts";
import { CallerName } from "./caller-name";

function keyOf(item: Attention): string {
  switch (item.kind) {
    case "stopped":
      return item.connection !== undefined
        ? `stopped:conn:${item.connection.id}`
        : `stopped:source:${item.provider}`;
    case "asked":
      return `asked:${item.provider}`;
    case "top_up":
      return `top_up:${item.call.call_id}`;
  }
}

/**
 * Compact list of pending actions in Activity > Action required; clicking any row opens its
 * dedicated detail page with full cause, next action, and expected outcome.
 */
export function ActionItemsTable({
  items,
  teamId,
}: {
  items: readonly Attention[];
  teamId: string;
}) {
  const navigate = useNavigate();
  const t = useM();

  return (
    <Table className="min-w-[640px] table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead>{t.calls_action_col_item()}</TableHead>
          <TableHead className="w-36">{t.common_status()}</TableHead>
          <TableHead className="w-40">{t.calls_col_caller()}</TableHead>
          <TableHead className="w-36">{t.calls_col_when()}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => {
          const to = attentionPath(teamId, item);
          const title =
            item.kind === "stopped"
              ? stoppedTitleOf(item)
              : item.kind === "asked"
                ? (item.source?.title ?? item.provider)
                : t.calls_action_item_balance();
          const logo = item.kind === "top_up" ? undefined : item.source?.logo;
          const call = item.call;
          const callTarget = call === undefined ? "" : targetOf(call);
          return (
            <TableRow
              key={keyOf(item)}
              className="cursor-pointer"
              onClick={(event) => {
                const inside = (event.target as HTMLElement).closest(
                  "a, button",
                );
                if (inside !== null || window.getSelection()?.toString())
                  return;
                void navigate(to);
              }}
            >
              <TableCell className="overflow-hidden">
                <div className="flex w-full min-w-0 items-center gap-3">
                  {item.kind !== "top_up" && (
                    <span className="shrink-0">
                      <EntityMark name={title} image={logo} size="sm" />
                    </span>
                  )}
                  <div className="grid min-w-0 flex-1">
                    <Link
                      className="truncate font-medium underline-offset-2 hover:text-brand-text hover:underline"
                      title={title}
                      to={to}
                    >
                      {title}
                    </Link>
                    {callTarget !== "" && (
                      <span
                        className="truncate font-mono text-xs text-muted-foreground"
                        title={callTarget}
                      >
                        {callTarget}
                      </span>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {item.kind === "stopped" ? (
                  <StatusBadge tone="danger">
                    {t.calls_action_badge_stopped()}
                  </StatusBadge>
                ) : item.kind === "asked" ? (
                  <StatusBadge tone="warning">
                    {t.calls_action_badge_account()}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="warning">
                    {t.calls_action_badge_balance()}
                  </StatusBadge>
                )}
              </TableCell>
              <TableCell className="overflow-hidden">
                {call !== undefined ? (
                  <div className="truncate">
                    <CallerName caller={call.caller} />
                  </div>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell
                className="whitespace-nowrap text-muted-foreground"
                title={
                  call !== undefined ? formatMoment(call.created_at) : undefined
                }
              >
                {call !== undefined
                  ? formatCompactMoment(call.created_at)
                  : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
