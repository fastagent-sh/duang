import * as m from "../paraglide/messages.js";
import { type ConsoleLocale, useLocale } from "../theme/locale-store";

const OPTIONS: readonly {
  readonly value: ConsoleLocale;
  readonly label: () => string;
}[] = [
  { value: "en", label: () => m.locale_en() },
  { value: "zh-cn", label: () => m.locale_zh() },
];

/** Segmented control for switching console language between English and Simplified Chinese. */
export function LocaleToggle() {
  const locale = useLocale((state) => state.locale);
  const setLocale = useLocale((state) => state.setLocale);

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
      <span className="text-sm text-muted-foreground">{m.locale_label()}</span>
      <div className="flex items-center rounded-md bg-muted p-0.5">
        {OPTIONS.map(({ value, label }) => {
          const active = locale === value;
          const text = label();
          return (
            <button
              key={value}
              type="button"
              aria-label={`Language: ${text}`}
              aria-pressed={active}
              onClick={() => setLocale(value)}
              className={
                active
                  ? "flex h-6 items-center justify-center rounded-sm bg-background px-2 text-xs font-medium text-foreground shadow-xs outline-none focus-line"
                  : "flex h-6 items-center justify-center rounded-sm px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-line"
              }
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
