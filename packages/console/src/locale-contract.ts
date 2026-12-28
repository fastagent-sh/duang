export const LOCALE_COOKIE_NAME = "duang_locale";

export const LOCALES = ["en", "zh-cn"] as const;

export type Locale = (typeof LOCALES)[number];
export type ConsoleLocale = Locale;

export function htmlLangOf(locale: Locale): "en" | "zh-CN" {
  return locale === "zh-cn" ? "zh-CN" : "en";
}
