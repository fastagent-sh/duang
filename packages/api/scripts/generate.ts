import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { OpenApi } from "effect/http-api";
import { DuangManagementApi } from "../src/management-api";
import { DuangApi } from "../src/public-api";

const check = process.argv.includes("--check");

function emit(spec: OpenApi.OpenAPISpec, output: string): void {
  const source = `${JSON.stringify(spec, null, 2)}\n`;
  const formatter = spawnSync(
    "biome",
    ["format", "--stdin-file-path", "openapi.json"],
    { input: source, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] },
  );
  if (formatter.status !== 0) throw new Error(`Formatting ${output} failed`);
  const formatted = formatter.stdout;
  const destination = new URL(output, import.meta.url);
  if (check) {
    if (formatted !== readFileSync(destination, "utf8"))
      throw new Error(
        `OpenAPI spec ${output} is stale; run bun run --cwd packages/api generate`,
      );
  } else {
    writeFileSync(destination, formatted);
  }
}

emit(OpenApi.fromApi(DuangApi), "../openapi.json");
emit(OpenApi.fromApi(DuangManagementApi), "../management.openapi.json");
