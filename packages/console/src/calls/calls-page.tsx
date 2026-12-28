import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { PageTab, PageTabs } from "@duang-ai/ui/blocks/page-tabs";
import { Button } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import { Activity, CheckCircle2, RefreshCw } from "lucide-react";
import { useConnections } from "../connections/connections-queries";
import { useM } from "../i18n";
import { attentionOf } from "../overview/home";
import { InfiniteScrollFooter } from "../shell/infinite-scroll-footer";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useSearchParams } from "../shell/routing";
import { useSources } from "../sources/sources-queries";
import { useTeam } from "../teams/team-layout";
import { ActionItemsTable } from "./action-items-table";
import { useCalls } from "./calls-queries";
import { CallsTable } from "./calls-table";

/** What the team's keys did, and any pending items that require a member's action. */
export function CallsPage() {
  const team = useTeam();
  const t = useM();
  const [searchParams] = useSearchParams();
  const actionTab = searchParams.get("tab") === "action_required";
  const calls = useCalls(team.id);
  const connections = useConnections(team.id);
  const sources = useSources(team.id);

  const accountsSettled =
    connections.connections !== undefined ||
    sources.sources !== undefined ||
    (connections.problem !== null && sources.problem !== null);
  const actionItems = attentionOf({
    sources: sources.sources,
    connections: connections.connections,
    calls: calls.calls,
    accountsSettled,
  });

  const actionLoading =
    (calls.calls === undefined && calls.problem === null) ||
    (!accountsSettled && connections.problem === null);

  const basePath = `/teams/${team.id}/activity`;

  return (
    <Page>
      <PageHeader
        title={t.calls_title()}
        description={t.calls_desc({ teamName: team.name })}
        actions={
          <Button
            variant="outline"
            disabled={calls.refreshing}
            onClick={() => {
              calls.refresh();
              connections.retry();
            }}
          >
            <RefreshCw />
            {t.calls_refresh()}
          </Button>
        }
      />

      <PageTabs label={t.calls_tabs_label()}>
        <PageTab active={!actionTab} render={<Link to={basePath} />}>
          {t.calls_tab_all()}
        </PageTab>
        <PageTab
          active={actionTab}
          render={<Link to={`${basePath}?tab=action_required`} />}
        >
          {actionItems.length > 0
            ? t.calls_tab_action_required_count({
                count: String(actionItems.length),
              })
            : t.calls_tab_action_required()}
        </PageTab>
      </PageTabs>

      {actionTab ? (
        <>
          {calls.problem !== null && (
            <LoadFailure onRetry={calls.refresh}>
              {t.calls_load_failed()}
            </LoadFailure>
          )}
          {connections.problem !== null && (
            <LoadFailure onRetry={connections.retry}>
              {t.overview_err_connections()}
            </LoadFailure>
          )}
          {actionLoading && actionItems.length === 0 ? (
            <Loading />
          ) : actionItems.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CheckCircle2 />
                </EmptyMedia>
                <EmptyTitle>{t.calls_action_empty_title()}</EmptyTitle>
                <EmptyDescription>
                  {t.calls_action_empty_desc()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ActionItemsTable items={actionItems} teamId={team.id} />
          )}
        </>
      ) : calls.problem !== null ? (
        <LoadFailure onRetry={calls.refresh}>
          {t.calls_load_failed()}
        </LoadFailure>
      ) : calls.calls === undefined ? (
        <Loading />
      ) : calls.calls.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Activity />
            </EmptyMedia>
            <EmptyTitle>{t.calls_empty_title()}</EmptyTitle>
            <EmptyDescription>{t.calls_empty_desc()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <CallsTable calls={calls.calls} teamId={team.id} />
          <InfiniteScrollFooter
            hasMore={calls.more}
            loading={calls.loadingMore}
            error={
              calls.loadMoreProblem === null
                ? null
                : calls.loadMoreProblem === "unreachable"
                  ? t.common_server_unreachable()
                  : t.calls_load_more_failed()
            }
            pageCount={calls.pageCount}
            onLoadMore={calls.loadMore}
            loadMoreLabel={t.calls_show_more()}
            loadingLabel={t.calls_loading_more()}
            retryLabel={t.common_retry()}
            endLabel={t.calls_end_of_list()}
          />
        </>
      )}
    </Page>
  );
}
