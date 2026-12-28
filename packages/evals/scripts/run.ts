// Bundles the evaluations, which import the server as TypeScript, builds the `duang` command the
// agent is given, and runs them with the arguments it was given.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = fileURLToPath(new URL("..", import.meta.url));
const root = join(here, "../..");
const out = join(here, ".run");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const built = spawnSync("node", ["scripts/build.ts"], {
  cwd: join(root, "packages/cli"),
  stdio: "inherit",
});
if (built.status !== 0) process.exit(built.status ?? 1);
// What `pi` finds on its path as `duang`.
const command = join(out, "bin", "duang");
mkdirSync(join(out, "bin"), { recursive: true });
writeFileSync(
  command,
  `#!/bin/sh\nexec node "${join(root, "packages/cli/dist/duang.mjs")}" "$@"\n`,
);
chmodSync(command, 0o755);

await build({
  entryPoints: [join(here, "src/main.ts")],
  outfile: join(out, "evals.mjs"),
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  external: ["pg-native"],
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
  // The bundle is the same as the host's, which needs the same care about zod.
  ignoreAnnotations: true,
  logLevel: "warning",
});
// The server's migrations are found beside its package, which the bundle cannot move.
const ran = spawnSync(
  "node",
  [join(out, "evals.mjs"), ...process.argv.slice(2)],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      EVALS_ROOT: root,
      EVALS_CLI_FOLDER: join(out, "bin"),
    },
  },
);
process.exit(ran.status ?? 1);
