import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Badge } from "@duang-ai/ui/components/badge";
import { Card } from "@duang-ai/ui/components/card";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { type Agent, byOf, nameOf } from "../agents/agents";
import { providerCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { m, useLocale, useM } from "../i18n";
import { Link } from "../shell/routing";
import { SourceState, sourcePath } from "../sources/source-item";
import type { Source } from "../sources/sources-queries";
import { SubjectMark } from "../sources/subject-mark";
import {
  type SubjectGroup,
  subjectPath,
  subjectTitle,
} from "../sources/subjects";

/** A white card container for a major overview block: header, list body, and optional footer link. */
export function Block({
  title,
  aside,
  to,
  all,
  footerRight,
  children,
}: {
  title: string;
  aside?: string | undefined;
  to?: string;
  /** Label for the footer action link. */
  all?: string;
  /** Optional secondary link on the right side of the footer. */
  footerRight?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col justify-between gap-0 p-0">
      <div className="p-5 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {aside !== undefined && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {aside}
            </span>
          )}
        </div>
        <div className="mt-3">{children}</div>
      </div>
      {(to !== undefined || footerRight !== undefined) && (
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-xs">
          {to !== undefined && all !== undefined ? (
            <Link
              className="inline-flex items-center gap-1 font-medium text-brand-text transition-colors hover:underline"
              to={to}
            >
              <span>{all}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
          {footerRight}
        </div>
      )}
    </Card>
  );
}

function shortKind(kind: Agent["kind"]): string {
  switch (kind) {
    case "mcp":
      return m.agents_kind_mcp();
    case "command_line":
      return m.agents_kind_cli();
    case "program":
      return m.agents_kind_program_short();
  }
}

/** Who acts for the team, one to a line. */
export function AgentRows({
  agents,
  teamId,
}: {
  agents: readonly Agent[];
  teamId: string;
}) {
  useM();
  return (
    <ul className="divide-y text-sm">
      {agents.map((agent) => (
        <li
          key={agent.kind === "mcp" ? agent.grant.id : agent.key.id}
          className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
        >
          <Link
            className="truncate font-medium underline-offset-4 hover:text-brand-text hover:underline"
            to={`/teams/${teamId}/agents`}
          >
            {nameOf(agent)}
          </Link>
          <span className="shrink-0 text-xs text-muted-foreground">
            {shortKind(agent.kind)}
            {byOf(agent) !== undefined && ` · ${byOf(agent)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Featured data subjects, one to a line, with capability count and optional starting price. */
export function SubjectRows({
  subjects,
  teamId,
}: {
  subjects: readonly SubjectGroup[];
  teamId: string;
}) {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { formatSubjectPrice } = useConsoleOptions();

  return (
    <ul className="divide-y text-sm">
      {subjects.map((group) => {
        const count = group.capabilities.length;
        const rawPrice = formatSubjectPrice?.(group.subject) ?? null;
        const price =
          rawPrice === null
            ? null
            : typeof rawPrice === "string"
              ? { label: rawPrice, tone: "paid" as const }
              : rawPrice;
        return (
          <li key={group.subject}>
            <Link
              className="group flex items-center justify-between gap-3 py-2.5 transition-colors first:pt-1 last:pb-1 hover:text-brand-text"
              to={subjectPath(teamId, group.subject)}
            >
              <div className="flex min-w-0 items-center gap-3">
                <SubjectMark subject={group.subject} />
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground group-hover:text-brand-text">
                    {subjectTitle(group.subject, locale)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {count === 1
                      ? t.sources_subject_cap_one()
                      : t.sources_subject_cap_many({ count: String(count) })}
                  </div>
                </div>
              </div>
              {price !== null && (
                <Badge
                  variant="secondary"
                  className={
                    price.tone === "free"
                      ? "shrink-0 bg-success-subtle font-mono text-[11px] font-medium text-success-text tabular-nums"
                      : "shrink-0 font-mono text-[11px] font-medium tabular-nums"
                  }
                >
                  {price.label}
                </Badge>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Sources, one to a line: matched icon frame, title, localized summary, and status badge. */
export function SourceRows({
  sources,
  teamId,
}: {
  sources: readonly Source[];
  teamId: string;
}) {
  const locale = useLocale((state) => state.locale);
  return (
    <ul className="divide-y text-sm">
      {sources.map((source) => {
        const localized = providerCopy(
          source.name,
          { title: source.title, summary: source.summary ?? "" },
          locale,
        );
        return (
          <li key={source.name}>
            <Link
              className="group flex items-center justify-between gap-3 py-2.5 transition-colors first:pt-1 last:pb-1 hover:text-brand-text"
              to={sourcePath(teamId, source.name)}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-card"
                >
                  <EntityMark
                    name={localized.title}
                    image={source.logo}
                    size="sm"
                  />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground group-hover:text-brand-text">
                    {localized.title}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {localized.summary !== "" ? localized.summary : source.name}
                  </div>
                </div>
              </div>
              <span className="shrink-0">
                <SourceState source={source} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
