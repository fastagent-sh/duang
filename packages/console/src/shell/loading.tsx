import { Skeleton } from "@duang-ai/ui/components/skeleton";
import { useM } from "../i18n";

/**
 * What a page shows while it waits for what it is about: the shape of what is coming, which is a
 * line of a title and rows, and not a word. The word is for those who cannot see it.
 */
export function Loading() {
  const t = useM();
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">{t.common_loading()}</span>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
