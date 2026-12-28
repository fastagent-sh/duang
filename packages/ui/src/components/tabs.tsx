"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "cn";
import { createContext, useContext } from "react";

/**
 * Two variants. `default` is shadcn's: tabs in a filled track, of which the open one is raised
 * and has a border. `line` is a rule under the tabs, and under the open one a line of its own
 * that lies over the rule. PageTab is made of the line ones, so they look the same.
 */
export type TabsVariant = "default" | "line";

const tabBase =
  "inline-flex items-center text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors focus-line hover:text-foreground data-active:text-foreground";

export const tabsListClasses: Record<TabsVariant, string> = {
  default: "inline-flex w-fit items-center rounded-lg bg-muted p-[3px]",
  line: "flex w-full flex-wrap gap-4 border-b border-border",
};

export const tabClasses: Record<TabsVariant, string> = {
  default: cn(
    tabBase,
    "h-8 justify-center rounded-md border border-transparent px-3 data-active:border-border data-active:bg-background data-active:shadow-sm",
  ),
  line: cn(
    tabBase,
    "relative h-9 px-0.5 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-foreground after:opacity-0 data-active:after:opacity-100",
  ),
};

const VariantContext = createContext<TabsVariant>("default");

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("grid gap-3", className)}
      {...props}
    />
  );
}

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & { variant?: TabsVariant }) {
  return (
    <VariantContext.Provider value={variant}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(tabsListClasses[variant], className)}
        {...props}
      />
    </VariantContext.Provider>
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  const variant = useContext(VariantContext);
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(tabClasses[variant], className)}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("grid gap-3 outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
