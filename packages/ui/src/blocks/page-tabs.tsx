import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { tabClasses, tabsListClasses } from "@duang-ai/ui/components/tabs";
import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * The parts of a page that each have an address of their own, under its PageHeader. They are
 * links, not tabs that hide panels: each part is a page that can be opened, shared and gone back to.
 */
export function PageTabs({
  label,
  children,
}: {
  /** What the parts are of, for a screen reader. */
  label: string;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      data-slot="page-tabs"
      className={tabsListClasses.line}
    >
      {children}
    </nav>
  );
}

/** One part of a page: a link, given by `render`, that is marked when its part is open. */
export function PageTab({
  active,
  className,
  render,
  ...props
}: useRender.ComponentProps<"a"> & { active: boolean }) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(tabClasses.line, className),
        ...(active ? { "aria-current": "page" as const } : {}),
      },
      props,
    ),
    render,
    // A state that is true is a `data-` attribute: the open part is `data-active`.
    state: { slot: "page-tab", active },
  });
}
