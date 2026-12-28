import { ConsoleProvider, followTheme, setApiOrigin } from "@duang-ai/console";
import { htmlLangOf, useLocale } from "@duang-ai/console/locale";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { useEffect } from "react";
import "../styles.css";

export interface RouterContext {
  readonly queryClient: QueryClient;
}

setApiOrigin(import.meta.env.VITE_API_ORIGIN);

const THEME_INIT_SCRIPT =
  'try{var raw=localStorage.getItem("duang.theme");var theme=raw?JSON.parse(raw)?.state?.theme:"system";var dark=theme==="dark"||(theme!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark)}catch{}';

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "duang" },
    ],
    links: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
  }),
  component: RootDocument,
});

function RootDocument() {
  const locale = useLocale((state) => state.locale);

  useEffect(() => followTheme(), []);

  return (
    <html lang={htmlLangOf(locale)} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script>{THEME_INIT_SCRIPT}</script>
      </head>
      <body>
        <ConsoleProvider>
          <Outlet />
        </ConsoleProvider>
        <Scripts />
      </body>
    </html>
  );
}
