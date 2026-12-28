import { buttonVariants } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import { ShieldAlert } from "lucide-react";
import { useM } from "../i18n";
import { Link, Outlet } from "../shell/routing";
import { useSession } from "./session-queries";

/** What only the administrators of the deployment may open; to anyone else it says so. */
export function AdministratorOnly() {
  const { session } = useSession();
  const t = useM();
  if (session?.user.administrator) return <Outlet />;
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ShieldAlert />
        </EmptyMedia>
        <EmptyTitle>{t.session_admin_only_title()}</EmptyTitle>
        <EmptyDescription>
          {t.session_admin_only_description()}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link className={buttonVariants({ variant: "outline" })} to="/">
          {t.common_go_to_teams()}
        </Link>
      </EmptyContent>
    </Empty>
  );
}
