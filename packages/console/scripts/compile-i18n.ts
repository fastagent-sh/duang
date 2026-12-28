import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@inlang/paraglide-js";
import { consoleParaglideOptions } from "../paraglide.config.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

await compile({
  project: join(root, "project.inlang"),
  outdir: join(root, "src/paraglide"),
  ...consoleParaglideOptions,
});
