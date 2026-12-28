import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "light" | "dark" | "system";

const DARK_QUERY = "(prefers-color-scheme: dark)";

interface ThemeState {
  readonly theme: Theme;
  setTheme(theme: Theme): void;
}

/** Only this browser knows it: how the person wants the console to look. */
export const useTheme = create<ThemeState>()(
  persist((set) => ({ theme: "system", setTheme: (theme) => set({ theme }) }), {
    name: "duang.theme",
    partialize: ({ theme }) => ({ theme }),
  }),
);

/** Whether the page is dark for this choice, which "system" leaves to the browser. */
export function isDark(theme: Theme): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return typeof matchMedia === "undefined"
    ? false
    : matchMedia(DARK_QUERY).matches;
}

function apply(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark(theme));
}

/**
 * Keeps the page as the choice says, now and as it changes, and as the browser's own choice
 * changes while that is the choice. Returns the way to stop.
 */
export function followTheme(): () => void {
  if (typeof window === "undefined") return () => {};
  apply(useTheme.getState().theme);
  const stored = useTheme.subscribe((state) => apply(state.theme));
  const media = matchMedia(DARK_QUERY);
  const browser = () => apply(useTheme.getState().theme);
  media.addEventListener("change", browser);
  return () => {
    stored();
    media.removeEventListener("change", browser);
  };
}
