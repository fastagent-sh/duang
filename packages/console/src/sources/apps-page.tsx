import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { buttonVariants } from "@duang-ai/ui/components/button";
import { Plus } from "lucide-react";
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
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  className={buttonVariants({ variant: "ghost" })}
                  to={`/teams/${team.id}/developers/apis`}
                >
                  <Plus aria-hidden="true" />
                  {t.sources_apps_custom_link()}
                </Link>
                {actions}
              </div>
            }
            title={t.shell_nav_apps()}
            description={t.sources_apps_desc({ teamName: team.name })}
          />
        )}
      />
    </Page>
  );
}
