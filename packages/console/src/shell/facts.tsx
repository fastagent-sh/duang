import type { ReactNode } from "react";

/** What is known of one thing, as a name and what it is, a line to each: not a table. */
export function Facts({
  facts,
}: {
  facts: readonly (readonly [name: ReactNode, value: ReactNode])[];
}) {
  return (
    <dl className="grid grid-cols-[minmax(6rem,10rem)_1fr] gap-x-6 gap-y-2 text-sm">
      {facts.map(([name, value], position) => (
        // The names can repeat, so the order is the identity.
        // biome-ignore lint/suspicious/noArrayIndexKey: facts are never reordered
        <div key={position} className="contents">
          <dt className="wrap-anywhere text-muted-foreground">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
