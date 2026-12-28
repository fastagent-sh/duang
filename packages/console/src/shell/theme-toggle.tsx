import { Monitor, Moon, Sun } from "lucide-react";
import { m, useM } from "../i18n";
import { type Theme, useTheme } from "../theme/theme-store";

const OPTIONS: readonly {
  readonly value: Theme;
  readonly label: () => string;
  readonly icon: typeof Sun;
}[] = [
  { value: "light", label: () => m.shell_theme_light(), icon: Sun },
  { value: "dark", label: () => m.shell_theme_dark(), icon: Moon },
  { value: "system", label: () => m.shell_theme_system(), icon: Monitor },
];

/** Segmented control for switching between light, dark, and system themes. */
export function ThemeToggle() {
  const theme = useTheme((state) => state.theme);
  const setTheme = useTheme((state) => state.setTheme);
  const t = useM();
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
      <span className="text-sm text-muted-foreground">
        {t.shell_theme_label()}
      </span>
      <div className="flex items-center rounded-md bg-muted p-0.5">
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = theme === value;
          const text = label();
          return (
            <button
              key={value}
              type="button"
              aria-label={`${t.shell_theme_label()}: ${text}`}
              aria-pressed={active}
              title={text}
              onClick={() => setTheme(value)}
              className={
                active
                  ? "flex size-6 items-center justify-center rounded-sm bg-background text-foreground shadow-xs outline-none focus-line"
                  : "flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-line"
              }
            >
              <Icon className="size-3.5" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
