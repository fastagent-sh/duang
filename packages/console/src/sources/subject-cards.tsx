import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { capabilityCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { CatalogCard } from "./catalog-card";
import { subjectLabel } from "./catalog-labels";
import { SubjectMark } from "./subject-mark";
import { type SubjectGroup, subjectPath, subjectTitle } from "./subjects";

/** A subject card: icon, title, price/status badge and a one-line preview. */
export function SubjectCard({
  teamId,
  group,
}: {
  teamId: string;
  group: SubjectGroup;
}) {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { formatSubjectPrice } = useConsoleOptions();
  const rawPrice = formatSubjectPrice?.(group.subject) ?? null;
  const price =
    rawPrice === null
      ? null
      : typeof rawPrice === "string"
        ? { label: rawPrice, tone: "paid" as const }
        : rawPrice;
  const first = group.capabilities[0];
  const preview =
    subjectLabel(group.subject, locale) ??
    (first ? capabilityCopy(first.name, first, locale).title : "");
  return (
    <CatalogCard
      to={subjectPath(teamId, group.subject)}
      mark={<SubjectMark subject={group.subject} size="compact" />}
      title={subjectTitle(group.subject, locale)}
      summary={preview}
      actions={
        (group.paused || price !== null) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {group.paused && (
              <StatusBadge tone="warning">
                {t.sources_state_paused()}
              </StatusBadge>
            )}
            {price !== null && (
              <Badge
                variant="secondary"
                className={
                  price.tone === "free"
                    ? "bg-success-subtle font-mono text-[11px] font-medium text-success-text tabular-nums"
                    : "font-mono text-[11px] font-medium tabular-nums"
                }
              >
                {price.label}
              </Badge>
            )}
          </div>
        )
      }
    />
  );
}
