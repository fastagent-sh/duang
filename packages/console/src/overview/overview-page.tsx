import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { buttonVariants } from "@duang-ai/ui/components/button";
import { Card } from "@duang-ai/ui/components/card";
import { Plus } from "lucide-react";
import { agentsOf, nameOf } from "../agents/agents";
import { useCalls } from "../calls/calls-queries";
import { useConnections } from "../connections/connections-queries";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { useGrants } from "../grants/grants-queries";
import { useM } from "../i18n";
import { useKeys } from "../keys/keys-queries";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link } from "../shell/routing";
import { useCapabilities, useSources } from "../sources/sources-queries";
import { groupSubjects } from "../sources/subjects";
import { useTeam } from "../teams/team-layout";
import { NeedsAttention } from "./attention";
import { ConnectAgent } from "./connect-agent";
import { examplesFor } from "./examples";
import { attentionOf, featuredSubjectsOf, previewOf, stageOf } from "./home";
import { AgentRows, Block, SourceRows, SubjectRows } from "./home-sections";
import { RecentCalls } from "./recent-calls";
import { TryAsking } from "./try-asking";

/**
 * A team's overview: KPI health bar, onboarding or try-asking guidance when new, side-by-side
 * Data and Apps cards, and recent agent activity.
 */
export function OverviewPage() {
  const team = useTeam();
  const t = useM();
  const {
    productName = DEFAULT_PRODUCT_NAME,
    renderOverviewHeaderActions,
    renderOverviewBalanceStat,
    renderOverviewTop,
  } = useConsoleOptions();
  const keys = useKeys(team.id);
  const sources = useSources(team.id);
  const capabilities = useCapabilities(team.id);
  const connections = useConnections(team.id);
  const calls = useCalls(team.id, { pollUntilFirst: true });
  const grants = useGrants(team.id, {
    poll: calls.calls !== undefined && calls.calls.length === 0,
  });

  const agentsLoading =
    (keys.keys === undefined && keys.problem === null) ||
    (grants.grants === undefined && grants.problem === null);
  const sourcesLoading =
    sources.sources === undefined && sources.problem === null;
  const callsLoading = calls.calls === undefined && calls.problem === null;
  const agents =
    keys.keys !== undefined && grants.grants !== undefined
      ? agentsOf(keys.keys, grants.grants, [])
      : [];
  const stage =
    agentsLoading || callsLoading
      ? null
      : stageOf({
          agents: agents.length,
          calls: calls.calls?.length ?? 0,
        });
  const first = agents[0];
  const accountsSettled =
    connections.connections !== undefined ||
    sources.sources !== undefined ||
    (connections.problem !== null && sources.problem !== null);
  const attention = attentionOf({
    sources: sources.sources,
    connections: connections.connections,
    calls: calls.calls,
    accountsSettled,
  });

  const allSources = sources.sources ?? [];
  const dataPreview = previewOf(allSources, "data");
  const appsPreview = previewOf(allSources, "app");
  const allSubjects = groupSubjects(capabilities.capabilities ?? []);
  const featuredSubjects = featuredSubjectsOf(allSubjects);

  const recentCalls = calls.calls ?? [];
  const callCount = recentCalls.length;
  const succeededCallCount = recentCalls.filter(
    (one) => one.state === "succeeded",
  ).length;
  const successRate =
    callCount > 0
      ? ((succeededCallCount / callCount) * 100).toFixed(
          succeededCallCount === callCount ? 0 : 1,
        )
      : null;

  const agentSummary =
    agents.length === 0
      ? t.overview_kpi_agents_none()
      : agents
          .slice(0, 2)
          .map((one) => nameOf(one))
          .join(", ") + (agents.length > 2 ? ` +${agents.length - 2}` : "");

  const balanceCell = renderOverviewBalanceStat?.({ team });

  return (
    <Page>
      <PageHeader
        title={t.overview_title()}
        description={t.overview_desc({ teamName: team.name })}
        actions={
          renderOverviewHeaderActions?.({ team }) ?? (
            <Link
              to={`/teams/${team.id}/agents`}
              className={buttonVariants({ size: "sm" })}
            >
              <Plus />
              <span>{t.overview_connect_agent()}</span>
            </Link>
          )
        }
      />

      {keys.problem !== null && (
        <LoadFailure onRetry={keys.retry}>{t.overview_err_keys()}</LoadFailure>
      )}
      {sources.problem !== null && (
        <LoadFailure onRetry={sources.retry}>
          {t.overview_err_sources()}
        </LoadFailure>
      )}
      {connections.problem !== null && (
        <LoadFailure onRetry={connections.retry}>
          {t.overview_err_connections()}
        </LoadFailure>
      )}
      {calls.problem !== null && (
        <LoadFailure onRetry={calls.refresh}>
          {t.calls_load_failed()}
        </LoadFailure>
      )}
      {grants.problem !== null && (
        <LoadFailure onRetry={grants.retry}>
          {t.overview_err_grants()}
        </LoadFailure>
      )}

      {/* Compact horizontal KPI bar */}
      <Card
        className={
          balanceCell !== undefined && balanceCell !== null
            ? "grid grid-cols-2 gap-0 divide-y p-0 lg:grid-cols-4 lg:divide-x lg:divide-y-0"
            : "grid grid-cols-1 gap-0 divide-y p-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        }
      >
        {balanceCell}

        <Link
          to={`/teams/${team.id}/apps`}
          className="flex flex-col gap-1.5 px-4 py-3.5 transition-colors hover:bg-muted/50"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>{t.overview_kpi_apps()}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-semibold tracking-tight tabular-nums">
              {sourcesLoading ? "…" : appsPreview.usable}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {sourcesLoading
                ? ""
                : t.overview_kpi_apps_of({
                    total: String(appsPreview.total),
                  })}
            </span>
          </div>
        </Link>

        <Link
          to={`/teams/${team.id}/agents`}
          className="flex flex-col gap-1.5 px-4 py-3.5 transition-colors hover:bg-muted/50"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>{t.overview_kpi_agents()}</span>
            <span>{t.overview_kpi_agents_tag()}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-semibold tracking-tight tabular-nums">
              {agentsLoading ? "…" : agents.length}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {agentsLoading ? "" : agentSummary}
            </span>
          </div>
        </Link>

        <Link
          to={`/teams/${team.id}/activity`}
          className="flex flex-col gap-1.5 px-4 py-3.5 transition-colors hover:bg-muted/50"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>{t.overview_kpi_calls()}</span>
            <span>{t.overview_kpi_calls_tag()}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-semibold tracking-tight tabular-nums">
              {callsLoading ? "…" : callCount}
            </span>
            <span
              className={
                successRate !== null
                  ? "truncate text-xs font-medium text-success-text"
                  : "truncate text-xs text-muted-foreground"
              }
            >
              {callsLoading
                ? ""
                : successRate !== null
                  ? t.overview_kpi_calls_succeeded({ rate: successRate })
                  : t.overview_kpi_calls_none()}
            </span>
          </div>
        </Link>
      </Card>

      <NeedsAttention teamId={team.id} items={attention} />

      {renderOverviewTop?.({ team })}

      {agentsLoading && <Loading />}

      {stage === "connect" && (
        <Card className="gap-4 p-5">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold tracking-tight">
              {t.overview_get_started()}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t.overview_get_started_desc()}
            </p>
          </div>
          <ConnectAgent />
          <p className="text-xs text-muted-foreground">
            {t.overview_custom_agent_prefix()}
            <Link
              className="text-brand-text underline underline-offset-4"
              to={`/teams/${team.id}/developers/connect`}
            >
              {t.overview_custom_agent_link({ productName })}
            </Link>
          </p>
        </Card>
      )}

      {stage === "try" && agents.length > 0 && (
        <Block
          title={t.agents_title()}
          aside={
            first !== undefined
              ? t.overview_agent_connected({ name: nameOf(first) })
              : undefined
          }
          to={`/teams/${team.id}/agents`}
          all={t.overview_manage_agents()}
        >
          <AgentRows agents={agents.slice(0, 3)} teamId={team.id} />
        </Block>
      )}

      {stage === "try" && sources.sources !== undefined && (
        <Card className="gap-3 p-5">
          <h2 className="text-base font-semibold tracking-tight">
            {t.overview_try_asking()}
          </h2>
          {examplesFor(sources.sources, productName).length > 0 ? (
            <TryAsking
              examples={examplesFor(sources.sources, productName).map(
                (one) => one.text,
              )}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t.overview_no_examples_prefix()}
              <Link
                className="text-brand-text underline underline-offset-4"
                to={`/teams/${team.id}/data`}
              >
                {t.overview_no_examples_data()}
              </Link>
              {t.overview_no_examples_suffix()}
            </p>
          )}
        </Card>
      )}

      {sourcesLoading ? (
        <Loading />
      ) : (
        sources.sources !== undefined && (
          <div className="grid items-stretch gap-5 md:grid-cols-2">
            {dataPreview.total > 0 && (
              <Block
                title={t.overview_data_title()}
                aside={t.overview_data_ready({
                  usable: String(dataPreview.usable),
                  total: String(dataPreview.total),
                })}
                to={`/teams/${team.id}/data`}
                all={
                  allSubjects.length > 0
                    ? t.overview_explore_subjects({
                        count: String(allSubjects.length),
                      })
                    : t.overview_all_data()
                }
                footerRight={
                  allSubjects.length > 0 ? (
                    <Link
                      to={`/teams/${team.id}/data?view=providers`}
                      className="font-medium text-muted-foreground hover:text-foreground"
                    >
                      {t.overview_providers_count({
                        count: String(dataPreview.total),
                      })}
                    </Link>
                  ) : undefined
                }
              >
                {featuredSubjects.length > 0 ? (
                  <SubjectRows subjects={featuredSubjects} teamId={team.id} />
                ) : (
                  <SourceRows sources={dataPreview.shown} teamId={team.id} />
                )}
              </Block>
            )}

            {appsPreview.total > 0 && (
              <Block
                title={t.overview_apps_title()}
                aside={t.overview_apps_connected({
                  usable: String(appsPreview.usable),
                  total: String(appsPreview.total),
                })}
                to={`/teams/${team.id}/apps`}
                all={t.overview_manage_apps()}
              >
                <SourceRows sources={appsPreview.shown} teamId={team.id} />
              </Block>
            )}
          </div>
        )
      )}

      {callsLoading ? (
        <Loading />
      ) : (
        stage === "use" &&
        calls.calls !== undefined && (
          <RecentCalls teamId={team.id} calls={calls.calls} />
        )
      )}
    </Page>
  );
}
