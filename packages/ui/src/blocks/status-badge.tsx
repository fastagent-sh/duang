import { Badge } from "@duang-ai/ui/components/badge";
import { cn } from "cn";
import type { ReactNode } from "react";

export type Tone = "success" | "warning" | "info" | "danger" | "neutral";

const VARIANT = {
  success: "success",
  warning: "warning",
  info: "info",
  danger: "destructive",
  neutral: "secondary",
} as const;

const DOT = {
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground",
} as const;

/**
 * The state of something, in a word and a dot of the tone it has. Green is for what works, amber
 * for what waits for a person, blue for what is under way, red for what failed; a state that is
 * none of these is neutral. The word says it as well, so colour is never all there is to read.
 */
export function StatusBadge({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <Badge variant={VARIANT[tone]}>
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT[tone])} />
      {children}
    </Badge>
  );
}
