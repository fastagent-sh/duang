import { Fragment } from "react";

/** Prose in which a word between backticks is code: how the definitions write a name or a value. */
export function Words({ text }: { text: string }) {
  let at = 0;
  return text.split("`").map((part, index) => {
    // Where a part starts in the text is its own, since no two start at the same place.
    const start = at;
    at += part.length + 1;
    return index % 2 === 1 ? (
      <code
        key={start}
        className="rounded bg-muted px-1 font-mono text-[0.85em]"
      >
        {part}
      </code>
    ) : (
      <Fragment key={start}>{part}</Fragment>
    );
  });
}
