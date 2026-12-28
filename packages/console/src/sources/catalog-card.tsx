import { Item } from "@duang-ai/ui/components/item";
import type { ReactNode } from "react";
import { Link } from "../shell/routing";

/** Stretch the detail link over the card without nesting a connection button inside it. */
export function CatalogCard({
  to,
  mark,
  title,
  subtitle,
  summary,
  actions,
}: {
  to: string;
  mark: ReactNode;
  title: string;
  subtitle: ReactNode;
  summary: string;
  actions: ReactNode;
}) {
  return (
    <Item
      variant="outline"
      className="relative h-full flex-col flex-nowrap items-stretch gap-2.5 p-4 hover:border-foreground/20 hover:shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 basis-36 items-center gap-3">
          {mark}
          <div className="min-w-0">
            <Link
              className="block truncate font-medium text-foreground after:absolute after:inset-0"
              to={to}
            >
              {title}
            </Link>
            {subtitle && (
              <div className="text-xs text-muted-foreground">{subtitle}</div>
            )}
          </div>
        </div>
        {actions}
      </div>
      {summary && (
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {summary}
        </p>
      )}
    </Item>
  );
}
