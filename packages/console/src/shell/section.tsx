import type { ReactNode } from "react";

/** A part of a page that is one of several: its title, and what it holds. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <h2 className="text-[15px] font-medium">{title}</h2>
      {children}
    </section>
  );
}
