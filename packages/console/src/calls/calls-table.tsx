import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { useLocale, useM } from "../i18n";
import { formatCompactMoment, formatMoment } from "../lib/dates";
import { Link, useNavigate } from "../shell/routing";
import { useCapabilities, useSources } from "../sources/sources-queries";
import { describeCall, useCallSourceDetails } from "./call-display";
import { cost, servedBy, took } from "./call-facts";
import { CallStatus } from "./call-status";
import { causeOf } from "./call-words";
import { CallerName } from "./caller-name";
import type { CallSummary } from "./calls-queries";

/** What the team's keys did, newest first, and what became of each. */
export function CallsTable({
  calls,
  teamId,
}: {
  calls: readonly CallSummary[];
  teamId: string;
}) {
  const navigate = useNavigate();
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { sources } = useSources(teamId);
  const { capabilities } = useCapabilities(teamId);
  const sourceDetails = useCallSourceDetails(teamId, calls, sources);

  return (
    <Table className="min-w-[720px] table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead>{t.calls_col_call()}</TableHead>
          <TableHead className="w-44">{t.calls_col_caller()}</TableHead>
          <TableHead className="w-32">{t.common_status()}</TableHead>
          <TableHead className="w-20 text-right">
            {t.calls_col_took()}
          </TableHead>
          <TableHead className="w-24 text-right">
            {t.calls_col_cost()}
          </TableHead>
          <TableHead className="w-40 text-right">
            {t.calls_col_when()}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {calls.map((call) => {
          const display = describeCall(call, locale, {
            sources,
            capabilities,
            sourceDetails,
          });
          const servedAccount =
            (call.state === "succeeded" || call.state === "no_result") &&
            "account" in call.served_by
              ? call.served_by.account
              : undefined;
          const secondaryParts = [
            display.providerTitle || servedBy(call),
            servedAccount,
            display.subtitle,
          ].filter(
            (part): part is string =>
              part !== null && part !== undefined && part.length > 0,
          );
          const secondaryLine = secondaryParts.join(" · ");

          return (
            <TableRow
              key={call.call_id}
              className="cursor-pointer"
              // The whole row opens the call; the name in its first cell is the way for a keyboard.
              onClick={(event) => {
                const inside = (event.target as HTMLElement).closest(
                  "a, button",
                );
                if (inside !== null || window.getSelection()?.toString())
                  return;
                void navigate(`/teams/${teamId}/activity/${call.call_id}`);
              }}
            >
              <TableCell className="overflow-hidden">
                <div className="flex w-full min-w-0 items-center gap-3">
                  {display.providerTitle !== "" && (
                    <span className="shrink-0">
                      <EntityMark
                        name={display.providerTitle}
                        image={display.providerLogo}
                        size="sm"
                      />
                    </span>
                  )}
                  <div className="grid min-w-0 flex-1">
                    <Link
                      className="truncate font-medium underline-offset-2 hover:text-brand-text hover:underline"
                      title={display.rawTarget || display.title}
                      to={`/teams/${teamId}/activity/${call.call_id}`}
                    >
                      {display.title}
                    </Link>
                    {secondaryLine !== "" && (
                      <span
                        className="truncate text-xs text-muted-foreground"
                        title={secondaryLine}
                      >
                        {secondaryLine}
                      </span>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell className="overflow-hidden">
                <div className="truncate text-xs text-muted-foreground">
                  <CallerName caller={call.caller} />
                </div>
              </TableCell>
              <TableCell
                className="overflow-hidden whitespace-nowrap"
                title={
                  call.state === "failed" ? causeOf(call.error) : undefined
                }
              >
                <CallStatus call={call} teamId={teamId} causeShownElsewhere />
              </TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {took(call) ?? "—"}
              </TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {cost(call)}
              </TableCell>
              <TableCell
                className="text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                title={formatMoment(call.created_at)}
              >
                {formatCompactMoment(call.created_at)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
