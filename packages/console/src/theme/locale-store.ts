import { useSyncExternalStore } from "react";
import {
  type ConsoleLocale,
  htmlLangOf,
  LOCALE_COOKIE_NAME,
  LOCALES,
  type Locale,
} from "../locale-contract";
import {
  getLocale,
  setLocale as setParaglideLocale,
} from "../paraglide/runtime.js";

export {
  type ConsoleLocale,
  htmlLangOf,
  LOCALE_COOKIE_NAME,
  LOCALES,
  type Locale,
};

export function getCurrentLocale(): Locale {
  return getLocale();
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setCurrentLocale(locale: Locale): void {
  void setParaglideLocale(locale, { reload: false });
  if (typeof document !== "undefined") {
    document.documentElement.lang = htmlLangOf(locale);
  }
  for (const listener of listeners) {
    listener();
  }
}

interface LocaleState {
  readonly locale: Locale;
  setLocale(locale: Locale): void;
}

/** Cookie-backed SSR-safe locale hook ("en" or "zh-cn"), shared across console and web apps. */
export function useLocale(): LocaleState;
export function useLocale<Selected>(
  selector: (state: LocaleState) => Selected,
): Selected;
export function useLocale<Selected>(
  selector?: (state: LocaleState) => Selected,
): LocaleState | Selected {
  const locale = useSyncExternalStore(subscribe, getLocale, getLocale);
  const state: LocaleState = {
    locale,
    setLocale: setCurrentLocale,
  };
  return selector === undefined ? state : selector(state);
}
