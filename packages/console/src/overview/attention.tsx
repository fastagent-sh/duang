import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@duang-ai/ui/components/alert";
import { buttonVariants } from "@duang-ai/ui/components/button";
import { useM } from "../i18n";
import { Link } from "../shell/routing";
import { type Attention, stoppedTitleOf } from "./home";

function summaryLine(
  items: readonly Attention[],
  t: ReturnType<typeof useM>,
): string {
  if (items.length === 1) {
    const only = items[0] as Attention;
    if (only.kind === "stopped") {
      return t.overview_attention_single_stopped({
        title: stoppedTitleOf(only),
      });
    }
    if (only.kind === "asked") {
      return t.overview_attention_single_asked({
        title: only.source?.title ?? only.provider,
      });
    }
    return t.overview_attention_single_top_up();
  }

  let stopped = 0;
  let asked = 0;
  let topUp = 0;
  for (const item of items) {
    if (item.kind === "stopped") stopped++;
    else if (item.kind === "asked") asked++;
    else topUp++;
  }
  const parts: string[] = [];
  if (stopped > 0)
    parts.push(t.overview_attention_part_stopped({ count: String(stopped) }));
  if (asked > 0)
    parts.push(t.overview_attention_part_asked({ count: String(asked) }));
  if (topUp > 0) parts.push(t.overview_attention_part_top_up());
  return parts.join(" · ");
}

/**
 * Compact home banner that signals pending actions without crowding the overview; full details
 * live in Activity > Action required and each item's detail page.
 */
export function NeedsAttention({
  teamId,
  items,
}: {
  teamId: string;
  items: readonly Attention[];
}) {
  const t = useM();
  if (items.length === 0) return null;
  const hasStopped = items.some((item) => item.kind === "stopped");
  return (
    <Alert variant={hasStopped ? "destructive" : "default"}>
      <AlertTitle>
        {items.length === 1
          ? t.overview_attention_summary_single()
          : t.overview_attention_summary_multi({ count: String(items.length) })}
      </AlertTitle>
      <AlertDescription>{summaryLine(items, t)}</AlertDescription>
      <AlertAction>
        <Link
          className={buttonVariants({ variant: "outline", size: "sm" })}
          to={`/teams/${teamId}/activity?tab=action_required`}
        >
          {t.overview_attention_review()}
        </Link>
      </AlertAction>
    </Alert>
  );
}
