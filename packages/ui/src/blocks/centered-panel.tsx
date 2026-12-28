import { cn } from "cn";
import type * as React from "react";

/**
 * Borderless container for standalone full-page flows such as sign-in,
 * onboarding, invitations, device approvals, connections, and OAuth consent.
 */
export function CenteredPanel({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      className={cn("flex w-full max-w-md flex-col gap-6 text-sm", className)}
      {...props}
    />
  );
}

export function CenteredPanelHeader({
  className,
  ...props
}: React.ComponentProps<"header">) {
  return <header className={cn("grid gap-2", className)} {...props} />;
}

export function CenteredPanelTitle({
  className,
  ...props
}: React.ComponentProps<"h1">) {
  return (
    <h1
      className={cn(
        "font-heading text-2xl font-semibold tracking-tight",
        className,
      )}
      {...props}
    />
  );
}

export function CenteredPanelDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p className={cn("text-sm text-muted-foreground", className)} {...props} />
  );
}

export function CenteredPanelContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return <div className={cn("grid gap-4", className)} {...props} />;
}

export function CenteredPanelFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  );
}
