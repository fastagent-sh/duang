import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { Badge } from "@duang-ai/ui/components/badge";
import { buttonVariants } from "@duang-ai/ui/components/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@duang-ai/ui/components/item";
import { capabilityCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useParams } from "../shell/routing";
import { Section } from "../shell/section";
import { useTeam } from "../teams/team-layout";
import { STATE_WORDS } from "./arrange";
import { SourceCards } from "./source-cards";
import { useCapabilities, useSources } from "./sources-queries";
import { SubjectMark } from "./subject-mark";
import { capabilityPath, isSubject, subjectTitle } from "./subjects";

/** A subject: what the agents can ask for about it, each with the sources that serve it. */
export function SubjectPage() {
  const team = useTeam();
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { formatCapabilityPrice } = useConsoleOptions();
  const { subject: name = "" } = useParams();
  const sources = useSources(team.id);
  const capabilities = useCapabilities(team.id);
  const subject = isSubject(name) ? name : undefined;
  const own =
    subject === undefined
      ? []
      : (capabilities.capabilities ?? []).filter(
          (one) => one.subject === subject,
        );

  if (sources.problem !== null || capabilities.problem !== null)
    return (
      <Page>
        <PageHeader title={t.shell_nav_data()} />
        <LoadFailure
          onRetry={() => {
            sources.retry();
            capabilities.retry();
          }}
        >
          {t.sources_data_load_failed()}
        </LoadFailure>
      </Page>
    );
  if (sources.sources === undefined || capabilities.capabilities === undefined)
    return (
      <Page>
        <PageHeader title={t.shell_nav_data()} />
        <Loading />
      </Page>
    );
  if (subject === undefined || own.length === 0)
    return (
      <Page>
        <PageHeader title={t.sources_cap_not_found_title()} />
        <p className="text-sm text-muted-foreground">
          {t.sources_subject_not_found_desc()}
        </p>
        <div>
          <Link
            className={buttonVariants({ variant: "outline" })}
            to={`/teams/${team.id}/data`}
          >
            {t.sources_back_to_data()}
          </Link>
        </div>
      </Page>
    );

  // The sources that serve any of it, with how much of it each does: where a key is to be added.
  const serves = new Map<string, number>();
  for (const capability of own)
    for (const provider of new Set(
      capability.serving.map((one) => one.provider),
    ))
      serves.set(provider, (serves.get(provider) ?? 0) + 1);
  const serving = [...serves]
    .map(([provider, count]) => ({
      provider,
      count,
      source: sources.sources?.find((found) => found.name === provider),
    }))
    .sort(
      (a, b) =>
        (a.source === undefined ? 0 : STATE_WORDS[a.source.state].rank) -
          (b.source === undefined ? 0 : STATE_WORDS[b.source.state].rank) ||
        b.count - a.count,
    );

  const capsLabel =
    own.length === 1
      ? t.sources_subject_cap_one()
      : t.sources_subject_cap_many({ count: String(own.length) });
  const description =
    serving.length === 1
      ? t.sources_subject_from_one({ caps: capsLabel })
      : t.sources_subject_from_many({
          caps: capsLabel,
          count: String(serving.length),
        });

  return (
    <Page>
      <PageHeader
        title={subjectTitle(subject, locale)}
        description={description}
        mark={<SubjectMark subject={subject} size="lg" />}
      />
      <Section title={t.sources_subject_ask_heading()}>
        <ItemGroup className="grid gap-3 md:grid-cols-2">
          {own.map((capability) => {
            const localized = capabilityCopy(
              capability.name,
              { title: capability.title, summary: capability.summary },
              locale,
            );
            const price = formatCapabilityPrice?.(capability.name) ?? null;
            return (
              // biome-ignore lint/a11y/useSemanticElements: the list is an ItemGroup
              <div key={capability.name} role="listitem">
                <Item
                  variant="outline"
                  className="h-full flex-nowrap items-start p-4"
                  render={
                    <Link to={capabilityPath(team.id, capability.name)} />
                  }
                >
                  <ItemContent>
                    <ItemTitle className="line-clamp-2">
                      {localized.title}
                    </ItemTitle>
                    <ItemDescription>{localized.summary}</ItemDescription>
                  </ItemContent>
                  {price !== null && (
                    <ItemActions className="shrink-0">
                      <Badge
                        variant="secondary"
                        className="font-mono text-[11px] font-medium tabular-nums"
                      >
                        {price}
                      </Badge>
                    </ItemActions>
                  )}
                </Item>
              </div>
            );
          })}
        </ItemGroup>
      </Section>
      <Section title={t.sources_cap_providers_heading()}>
        <SourceCards
          teamId={team.id}
          items={serving.map(({ provider, count, source }) => ({
            provider,
            source,
            detail:
              count === own.length
                ? t.sources_subject_all_of_it()
                : t.sources_subject_part_of_it({
                    count: String(count),
                    total: String(own.length),
                  }),
            state: source?.state ?? "not_connected",
          }))}
        />
      </Section>
    </Page>
  );
}
