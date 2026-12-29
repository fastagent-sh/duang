import { Item } from "@duang-ai/ui/components/item";
import type { ReactNode } from "react";
import { Link } from "../shell/routing";

/** Stretch the detail link over the card without nesting a connection button inside it. */
export function CatalogCard({
  to,
  mark,
  title,
  summary,
  actions,
}: {
  to: string;
  mark: ReactNode;
  title: string;
  summary: string;
  actions: ReactNode;
}) {
  return (
    <Item
      variant="outline"
      className="relative h-full flex-col flex-nowrap items-stretch gap-2.5 rounded-2xl p-4.5 shadow-none transition-shadow focus-within:border-brand-text hover:border-brand-text hover:shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 basis-28 items-center gap-3">
          {mark}
          <Link
            className="block min-w-0 truncate text-[15px] font-medium text-foreground after:absolute after:inset-0"
            title={title}
            to={to}
          >
            {title}
          </Link>
        </div>
        {actions}
      </div>
      {summary && (
        <p
          title={summary}
          className="truncate text-[13px] leading-5 text-muted-foreground"
        >
          {summary}
        </p>
      )}
    </Item>
  );
}
