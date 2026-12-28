import { useId } from "react";
import { MARKS, type MarkSpec, SUBJECT_MARKS } from "./subject-marks";
import type { Subject } from "./subjects";

const BOX = { md: "size-10 rounded-xl", lg: "size-14 rounded-2xl" } as const;
const BADGE_ICON = { md: "size-6", lg: "size-8" } as const;
const TILE_ICON = {
  md: "size-6 rounded-md",
  lg: "size-8 rounded-lg",
} as const;

/**
 * What a subject is, at a glance: a multicolor brand or concept mark, drawn inline so it never
 * needs an external image request. The title is written beside it, so it is hidden from screen
 * readers.
 */
export function SubjectMark({
  subject,
  size = "md",
}: {
  subject: Subject;
  size?: keyof typeof BOX;
}) {
  const id = useId();
  const spec: MarkSpec = MARKS[SUBJECT_MARKS[subject]];
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center border bg-card text-foreground ${BOX[size]}`}
    >
      {spec.kind === "tile" ? (
        <span className={`flex overflow-hidden ${TILE_ICON[size]}`}>
          {spec.render({ className: "size-full", id })}
        </span>
      ) : (
        spec.render({ className: BADGE_ICON[size], id })
      )}
    </span>
  );
}
