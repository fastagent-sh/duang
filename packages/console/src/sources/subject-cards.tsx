import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { capabilityCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { CatalogCard } from "./catalog-card";
import { SubjectMark } from "./subject-mark";
import { type SubjectGroup, subjectPath, subjectTitle } from "./subjects";

/** A subject card: icon, title, capability count, price/status badge, and 2-line capability preview. */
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
  const count = group.capabilities.length;
  const rawPrice = formatSubjectPrice?.(group.subject) ?? null;
  const price =
    rawPrice === null
      ? null
      : typeof rawPrice === "string"
        ? { label: rawPrice, tone: "paid" as const }
        : rawPrice;
  const preview = group.capabilities
    .slice(0, 3)
    .map(
      (one) =>
        capabilityCopy(
          one.name,
          { title: one.title, summary: one.summary },
          locale,
        ).title,
    )
    .join(" · ");

  return (
    <CatalogCard
      to={subjectPath(teamId, group.subject)}
      mark={<SubjectMark subject={group.subject} />}
      title={subjectTitle(group.subject, locale)}
      subtitle={
        count === 1
          ? t.sources_subject_cap_one()
          : t.sources_subject_cap_many({ count: String(count) })
      }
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
