import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { Tabs, TabsList, TabsTrigger } from "@duang-ai/ui/components/tabs";
import { useConsoleOptions } from "../console-options";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { useSearchParams } from "../shell/routing";
import { useTeam } from "../teams/team-layout";
import { searchCatalog } from "./data-catalog";
import { Catalog } from "./section-list";
import { SourcesPanel } from "./sources-panel";
import { useCapabilities } from "./sources-queries";
import { SubjectCard } from "./subject-cards";

/** Data uses the same account management and directory as Apps, with a capability view of its own. */
export function DataPage() {
  const team = useTeam();
  const [params, setParams] = useSearchParams();
  const { dataSubtitle, renderDataBanner } = useConsoleOptions();
  const t = useM();
  const byProviders = params.get("view") === "providers";

  return (
    <Page>
      <PageHeader
        title={t.shell_nav_data()}
        description={dataSubtitle ?? t.sources_data_desc()}
        actions={
          <Tabs
            value={byProviders ? "providers" : "catalog"}
            onValueChange={(view) =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.delete("role");
                next.delete("region");
                next.delete("category");
                if (view === "providers") next.set("view", "providers");
                else next.delete("view");
                return next;
              })
            }
          >
            <TabsList aria-label={t.sources_view_aria()}>
              <TabsTrigger value="catalog">
                {t.sources_view_catalog()}
              </TabsTrigger>
              <TabsTrigger value="providers">
                {t.sources_view_providers()}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {renderDataBanner?.({ team })}
      {byProviders ? <SourcesPanel kind="data" /> : <DataCapabilities />}
    </Page>
  );
}

function DataCapabilities() {
  const team = useTeam();
  const t = useM();
  const { capabilities, problem, retry } = useCapabilities(team.id);

  if (problem !== null)
    return (
      <LoadFailure onRetry={retry}>
        {t.sources_catalog_load_failed()}
      </LoadFailure>
    );
  if (capabilities === undefined) return <Loading />;

  return (
    <Catalog
      label={t.sources_catalog_search()}
      search={(query) => searchCatalog(capabilities, query)}
      keyOf={(group) => group.subject}
      emptyTitle={t.sources_catalog_empty_title()}
      emptyDescription={t.sources_catalog_empty_none()}
      noMatchTitle={t.sources_catalog_empty_title()}
    >
      {(group) => <SubjectCard teamId={team.id} group={group} />}
    </Catalog>
  );
}
