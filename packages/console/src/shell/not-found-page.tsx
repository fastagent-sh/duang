import { buttonVariants } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import { FileQuestion } from "lucide-react";
import { useM } from "../i18n";
import { Link } from "./routing";

/** An address that leads to no page of the console. */
export function NotFoundPage() {
  const t = useM();
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestion />
        </EmptyMedia>
        <EmptyTitle>{t.shell_not_found_title()}</EmptyTitle>
        <EmptyDescription>{t.shell_not_found_desc()}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link className={buttonVariants({ variant: "outline" })} to="/">
          {t.common_go_to_teams()}
        </Link>
      </EmptyContent>
    </Empty>
  );
}
