import { ArrowRight } from "lucide-react";
import type { CallSummary } from "../calls/calls-queries";
import { CallsTable } from "../calls/calls-table";
import { useM } from "../i18n";
import { Link } from "../shell/routing";

/** How many calls the overview shows; the page of calls has the rest. */
export const SHOWN = 6;

/** What the team's agents did lately, and the way to all of it. */
export function RecentCalls({
  teamId,
  calls,
}: {
  teamId: string;
  calls: readonly CallSummary[];
}) {
  const t = useM();
  return (
    <section className="grid gap-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          {t.overview_recent_title()}
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline"
          to={`/teams/${teamId}/activity`}
        >
          <span>{t.overview_recent_view_all()}</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <CallsTable calls={calls.slice(0, SHOWN)} teamId={teamId} />
    </section>
  );
}
