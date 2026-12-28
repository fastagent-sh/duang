import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { consoleParaglideOptions } from "../../packages/console/paraglide.config.ts";

// In development the page and the server are on different ports; the proxy makes them one origin,
// as they are when the host proxies page requests to web, so sign-in cookies and origin checks
// behave the same.
const HOST = "http://localhost:3000";

export default defineConfig({
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: "vendor-react",
                  test: /node_modules\/(react|react-dom|scheduler|use-sync-external-store)\//,
                  priority: 25,
                },
                {
                  name: "vendor-effect",
                  test: /node_modules\/effect\//,
                  priority: 20,
                },
                {
                  name: "vendor-tanstack",
                  test: /node_modules\/@tanstack\//,
                  priority: 20,
                },
                {
                  name: "ui-base",
                  test: /node_modules\/(@base-ui|@floating-ui)\//,
                  priority: 15,
                },
                {
                  name: "console-catalog-zh",
                  test: /packages\/console\/src\/catalog-zh\.ts$/,
                  priority: 15,
                },
                {
                  name: "console-i18n",
                  test: /packages\/console\/src\/paraglide\//,
                  priority: 15,
                },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    paraglideVitePlugin({
      project: "../../packages/console/project.inlang",
      outdir: "../../packages/console/src/paraglide",
      ...consoleParaglideOptions,
    }),
    tanstackStart({
      srcDirectory: "src",
      router: {
        codeSplittingOptions: {
          defaultBehavior: [
            ["component"],
            ["loader"],
            ["pendingComponent"],
            ["errorComponent"],
            ["notFoundComponent"],
          ],
        },
      },
    }),
    react(),
    tailwindcss(),
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": HOST,
      "/v1": HOST,
      "/mcp": HOST,
      "/.well-known": HOST,
      "/healthz": HOST,
    },
  },
});
