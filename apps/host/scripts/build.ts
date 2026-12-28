// Bundles the host into one file that plain Node runs, with the migrations it applies beside it.
import { cp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * Bundles the host into one file that plain Node runs, with the migrations beside it.
 */
export async function buildHost(outdir = join(root, "dist")): Promise<string> {
  await rm(outdir, { recursive: true, force: true });
  await build({
    entryPoints: [join(root, "src/main.ts")],
    outfile: join(outdir, "host.mjs"),
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    sourcemap: true,
    // pg loads its native binding only when asked, and it is never asked.
    external: ["pg-native"],
    // zod says that importing it has no effect, and the MCP SDK builds schemas with it as it loads:
    // trusting that, the bundle runs the SDK before zod has defined its classes and stops with
    // "ZodLazy is not a constructor". The bundle is a few percent larger without the trust.
    ignoreAnnotations: true,
    // Some dependencies are CommonJS and call require for Node's own modules.
    banner: {
      js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
    },
    logLevel: "warning",
  });
  const server = dirname(
    createRequire(join(root, "package.json")).resolve(
      "@duang-ai/server/package.json",
    ),
  );
  await cp(join(server, "migrations"), join(outdir, "migrations"), {
    recursive: true,
  });
  return join(outdir, "host.mjs");
}

if (import.meta.main) await buildHost();
