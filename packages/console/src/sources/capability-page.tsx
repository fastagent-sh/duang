import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { buttonVariants } from "@duang-ai/ui/components/button";
import { capabilityCopy } from "../catalog-zh";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useParams } from "../shell/routing";
import { Section } from "../shell/section";
import { Snippet } from "../shell/snippet";
import { useTeam } from "../teams/team-layout";
import {
  askOf,
  CAPABILITY_STATE_TONE,
  capabilityStateWord,
} from "./capability-words";
import { fieldsOf } from "./fields";
import { Fields } from "./fields-table";
import { SourceCards } from "./source-cards";
import { useCapability, useSources } from "./sources-queries";
import { SubjectMark } from "./subject-mark";
import { subjectPath, subjectTitle } from "./subjects";

/**
 * A capability: what an agent can ask for without choosing a source, how to ask it, and the sources that
 * serve it in the order a call asks them, each with whether it can be used now.
 */
export function CapabilityPage() {
  const team = useTeam();
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { productName = DEFAULT_PRODUCT_NAME, formatCapabilityPrice } =
    useConsoleOptions();
  const { capability: name = "" } = useParams();
  const { capability, problem, retry } = useCapability(team.id, name);
  const { sources } = useSources(team.id);

  if (problem === "not_found")
    return (
      <Page>
        <PageHeader title={t.sources_cap_not_found_title()} />
        <p className="text-sm text-muted-foreground">
          {t.sources_cap_not_found_desc()}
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
  if (problem !== null)
    return (
      <Page>
        <PageHeader title={t.sources_cap_title()} />
        <LoadFailure onRetry={retry}>{t.sources_cap_load_failed()}</LoadFailure>
      </Page>
    );
  if (capability === undefined)
    return (
      <Page>
        <PageHeader title={t.sources_cap_title()} />
        <Loading />
      </Page>
    );

  const stateTone = CAPABILITY_STATE_TONE[capability.state].tone;
  const sourceOf = (provider: string) =>
    sources?.find((one) => one.name === provider);
  const localized = capabilityCopy(
    capability.name,
    { title: capability.title, summary: capability.summary },
    locale,
  );
  const taken = fieldsOf(capability.input_schema);
  const given = fieldsOf(capability.output_schema);
  const price = formatCapabilityPrice?.(capability.name) ?? null;

  return (
    <Page>
      <PageHeader
        title={localized.title}
        actions={
          price !== null ? (
            <Badge
              variant="secondary"
              className="font-mono text-xs font-medium tabular-nums"
            >
              {price}
            </Badge>
          ) : undefined
        }
        description={
          <>
            {localized.summary}
            {capability.state !== "ready" && (
              <>
                {" "}
                <StatusBadge tone={stateTone}>
                  {capabilityStateWord(capability.state)}
                </StatusBadge>
              </>
            )}
          </>
        }
        mark={
          <Link
            aria-label={subjectTitle(capability.subject, locale)}
            to={subjectPath(team.id, capability.subject)}
          >
            <SubjectMark subject={capability.subject} size="lg" />
          </Link>
        }
      />
      <Section title={t.sources_cap_ask_heading()}>
        <Snippet
          label={t.sources_cap_ask_label()}
          text={askOf(capability, productName)}
        />
      </Section>
      <Section title={t.sources_cap_providers_heading()}>
        <SourceCards
          teamId={team.id}
          items={capability.serving.map((one, index) => ({
            provider: one.provider,
            source: sourceOf(one.provider),
            detail:
              capability.serving.length > 1
                ? t.sources_cap_asked_order({ order: String(index + 1) })
                : undefined,
            state: one.state,
          }))}
        />
      </Section>
      <details className="grid gap-3">
        <summary className="w-fit cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:underline">
          {t.sources_ops_for_developers()}
        </summary>
        <div className="grid gap-4 pt-1">
          <Fields title={t.sources_ops_takes()} fields={taken} />
          {given.length > 0 && (
            <Fields title={t.sources_ops_gives()} fields={given} />
          )}
        </div>
      </details>
    </Page>
  );
}
