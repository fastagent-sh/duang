import type { ReactNode } from "react";
import { type ConsoleOptions, ConsoleOptionsProvider } from "./console-options";

export { createQueryClient } from "./session/session-queries";

export function ConsoleProvider({
  options = {},
  children,
}: {
  readonly options?: ConsoleOptions;
  readonly children: ReactNode;
}) {
  return (
    <ConsoleOptionsProvider value={options}>{children}</ConsoleOptionsProvider>
  );
}
