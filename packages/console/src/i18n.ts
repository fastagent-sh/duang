import * as m from "./paraglide/messages.js";
import { type Locale, useLocale } from "./theme/locale-store";

export type { Locale };
export { m, useLocale };

/** Subscribes the caller to locale changes and returns the compiled Paraglide message catalog. */
export function useM(): typeof m {
  useLocale((state) => state.locale);
  return m;
}
