import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { useM } from "../i18n";
import { Link } from "../shell/routing";
import { useTeam } from "../teams/team-layout";
import { SourcesPanel } from "./sources-panel";

export function AppsPage() {
  const team = useTeam();
  const t = useM();
  return (
    <Page width="wide">
      <SourcesPanel
        kind="app"
        header={(actions) => (
          <PageHeader
            actions={actions}
            title={t.shell_nav_apps()}
            description={t.sources_apps_desc({ teamName: team.name })}
          />
        )}
      />
      <p className="text-sm text-muted-foreground">
        {t.sources_apps_custom_prefix()}
        <Link
          className="text-brand-text underline underline-offset-4"
          to={`/teams/${team.id}/developers/apis`}
        >
          {t.sources_apps_custom_link()}
        </Link>
      </p>
    </Page>
  );
}
