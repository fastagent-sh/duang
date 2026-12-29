import type { TeamActivity } from "@duang-ai/api/management";
import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Card } from "@duang-ai/ui/components/card";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { humanizeOperationName } from "../calls/call-display";
import { getTeamActivity } from "../calls/calls-requests";
import { capabilityCopy, providerCopy } from "../catalog-zh";
import { useLocale, useM } from "../i18n";
import { formatMoment } from "../lib/dates";
import { htmlLangOf } from "../locale-contract";
import { Link } from "../shell/routing";
import type { CapabilitySummary, Source } from "../sources/sources-queries";
import { SubjectMark } from "../sources/subject-mark";

export function useTeamActivity(
  teamId: string,
  latestCall: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    enabled,
    queryKey: ["team-activity", teamId, latestCall],
    queryFn: () => getTeamActivity(teamId),
    refetchInterval: 60_000,
  });
}

export function ActivitySummary({
  teamId,
  activity,
  sources,
  capabilities,
}: {
  teamId: string;
  activity: TeamActivity;
  sources: readonly Source[];
  capabilities: readonly CapabilitySummary[];
}) {
  const t = useM();
  const locale = useLocale((s) => s.locale);
  const relative = new Intl.RelativeTimeFormat(htmlLangOf(locale), {
    style: "narrow",
    numeric: "always",
  });
  return (
    <section className="grid gap-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-base font-semibold tracking-tight">
          {t.overview_activity_week()}
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline"
          to={`/teams/${teamId}/activity`}
        >
          {t.overview_recent_view_all()}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <Card className="gap-0 p-0">
        {activity.total === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">
            {t.overview_kpi_calls_none()}
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {activity.operations.map((row) => {
              const source = sources.find((s) => s.name === row.provider);
              const cap = capabilities.find((c) => c.name === row.capability);
              const provider = source
                ? providerCopy(
                    source.name,
                    { title: source.title, summary: "" },
                    locale,
                  ).title
                : row.provider;
              const title = cap
                ? capabilityCopy(
                    cap.name,
                    { title: cap.title, summary: cap.summary },
                    locale,
                  ).title
                : [
                    provider,
                    row.name ? humanizeOperationName(row.name) : row.operation,
                  ]
                    .filter(Boolean)
                    .join(" · ");
              const minutes = Math.max(
                0,
                Math.floor((Date.now() - Date.parse(row.last_at)) / 60000),
              );
              return (
                <li
                  key={JSON.stringify([
                    row.provider,
                    row.capability,
                    row.operation,
                  ])}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  {cap ? (
                    <SubjectMark subject={cap.subject} size="compact" />
                  ) : (
                    <EntityMark name={provider ?? title} image={source?.logo} />
                  )}
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="truncate font-medium" title={title}>
                      {title}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      × {row.count}
                    </span>
                    {row.failed > 0 && (
                      <StatusBadge tone="danger">
                        {t.overview_describe_failed({
                          count: String(row.failed),
                        })}
                      </StatusBadge>
                    )}
                  </div>
                  <span className="font-mono text-xs tabular-nums">
                    ${row.charged_usd}
                  </span>
                  <time
                    className="w-20 text-right text-xs text-muted-foreground"
                    dateTime={row.last_at}
                    title={formatMoment(row.last_at)}
                  >
                    {minutes < 60
                      ? relative.format(-minutes, "minute")
                      : minutes < 1440
                        ? relative.format(-Math.floor(minutes / 60), "hour")
                        : relative.format(-Math.floor(minutes / 1440), "day")}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}
