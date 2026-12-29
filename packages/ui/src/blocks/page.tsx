import { cn } from "cn";
import type { ReactNode } from "react";

/** Wide directories reserve extra room for category navigation beside the cards. */
export function Page({
  children,
  className,
  width = "default",
}: {
  children: ReactNode;
  className?: string;
  width?: "default" | "wide";
}) {
  return (
    <div
      className={cn(
        "mx-auto grid w-full gap-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300",
        width === "wide" ? "max-w-[86rem] grid-cols-1" : "max-w-6xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** What a page is, in a word and a sentence, with the one thing it is mostly for at the end. */
export function PageHeader({
  title,
  description,
  mark,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** What the page is about, as a mark before the title. */
  mark?: ReactNode;
  /** The page's main action: one button, not a row of them. */
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-4">
        {mark}
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description !== undefined && (
            <p className="max-w-2xl text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions}
    </div>
  );
}
