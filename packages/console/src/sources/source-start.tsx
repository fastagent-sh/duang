import { buttonVariants } from "@duang-ai/ui/components/button";
import { useM } from "../i18n";
import { Link } from "../shell/routing";
import type { Source } from "./sources-queries";

export function SourceStart({
  teamId,
  team,
  source,
}: {
  teamId: string;
  team: string;
  source: Source;
}) {
  const t = useM();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-4 text-sm">
      <p className="flex-1">
        {t.sources_start_banner({ teamName: team, title: source.title })}
      </p>
      <Link
        className={buttonVariants({ variant: "outline" })}
        to={`/teams/${teamId}/agents`}
      >
        {t.sources_start_button()}
      </Link>
    </div>
  );
}
