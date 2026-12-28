import { Button } from "@duang-ai/ui/components/button";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";

interface InfiniteScrollFooterProps {
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly pageCount: number;
  readonly onLoadMore: () => void;
  readonly loadMoreLabel: string;
  readonly loadingLabel: string;
  readonly retryLabel: string;
  readonly endLabel: string;
}

/**
 * Scroll-triggered pagination footer backed by `IntersectionObserver` with a
 * manual fallback button for keyboard navigation and non-observer environments,
 * plus automatic pause-and-retry on next-page errors.
 */
export function InfiniteScrollFooter({
  hasMore,
  loading,
  error,
  pageCount,
  onLoadMore,
  loadMoreLabel,
  loadingLabel,
  retryLabel,
  endLabel,
}: InfiniteScrollFooterProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loading || error !== null) return;
    if (typeof IntersectionObserver === "undefined") return;
    const node = sentinelRef.current;
    if (node === null) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current();
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, error]);

  if (!hasMore && !loading && error === null) {
    if (pageCount <= 1) return null;
    return (
      <div className="py-2 text-center text-xs text-muted-foreground">
        {endLabel}
      </div>
    );
  }

  return (
    <div
      ref={sentinelRef}
      className="flex flex-col items-center justify-center gap-2 py-2"
    >
      {error !== null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive-subtle px-4 py-2 text-xs text-destructive-text"
        >
          <span>{error}</span>
          <Button variant="outline" size="xs" onClick={onLoadMore}>
            {retryLabel}
          </Button>
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 text-xs text-muted-foreground"
        >
          <Loader2 className="size-3.5 animate-spin" />
          <span>{loadingLabel}</span>
        </div>
      ) : (
        <Button variant="outline" size="sm" onClick={onLoadMore}>
          {loadMoreLabel}
        </Button>
      )}
    </div>
  );
}
