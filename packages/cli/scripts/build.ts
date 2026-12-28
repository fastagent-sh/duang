// Bundles the command line into one file that plain Node runs.
import { chmod, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const outfile = join(root, "dist/duang.mjs");
const { version } = JSON.parse(
  await readFile(join(root, "package.json"), "utf8"),
) as { version: string };
const skillsDir = join(root, "../../skills/duang");
const [bundledSkillMd, bundledCliRefMd] = await Promise.all([
  readFile(join(skillsDir, "SKILL.md"), "utf8"),
  readFile(join(skillsDir, "references/command-line.md"), "utf8"),
]);

await rm(join(root, "dist"), { recursive: true, force: true });
const result = await build({
  entryPoints: [join(root, "src/main.ts")],
  outfile,
  bundle: true,
  metafile: true,
  platform: "node",
  target: "node20",
  format: "esm",
  sourcemap: true,
  logLevel: "warning",
  define: {
    __DUANG_VERSION__: JSON.stringify(version),
    __DUANG_BUNDLED_SKILL_MD__: JSON.stringify(bundledSkillMd),
    __DUANG_BUNDLED_CLI_REF_MD__: JSON.stringify(bundledCliRefMd),
  },
});
const effectInputs = Object.keys(result.metafile.inputs).filter((file) =>
  /(?:^|\/)node_modules\/(?:\.bun\/)?effect(?:@|\/)/.test(file),
);
if (effectInputs.length > 0) {
  throw new Error(
    `CLI bundle must not pull in the effect runtime, found: ${effectInputs.slice(0, 5).join(", ")}`,
  );
}
await chmod(outfile, 0o755);
