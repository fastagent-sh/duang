// Holds a provider to every check once, and again only when something it depends on has changed.
//
//   bun providers/check.ts          checks the providers whose stamp is out of date, and stamps them
//   bun providers/check.ts --all    checks every provider, whatever its stamp
//   bun providers/check.ts name...  checks these
//
// Compiling a provider checks that each input schema is a schema and that each example is an input
// its operation takes and builds a request from. Over all providers that is 24,000 operations,
// seconds of work and a gigabyte, so the server skips it for what it ships (`trusted`) and each
// provider carries a stamp, `<provider>/checked.txt`, of what it was last checked with: its own
// files, the files that all providers share, and the engine's sources. The catalog test fails for a
// provider whose stamp no longer matches, and the way to fix it is to run this.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compileProvider } from "@duang-ai/engine/compile";
import type { ProviderDefinition } from "@duang-ai/engine/definition";

const PROVIDERS = import.meta.dirname;
const ENGINE = resolve(PROVIDERS, "../packages/engine/src");
const STAMP = "checked.txt";

/** The files under a directory that the checks read, by path, in a fixed order. */
function filesUnder(dir: string, skip: (path: string) => boolean): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !skip(relative(dir, path)))
    .sort();
}

function hashOf(files: readonly string[], root: string): string {
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(relative(root, file));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** What every provider is checked with besides its own files: the engine, and what providers share. */
function sharedHash(): string {
  const engine = filesUnder(
    ENGINE,
    (path) => path.endsWith(".test.ts") || !path.endsWith(".ts"),
  );
  const shared = readdirSync(PROVIDERS)
    .filter((name) => name.endsWith(".ts") && name !== "check.ts")
    .sort()
    .map((name) => join(PROVIDERS, name));
  return createHash("sha256")
    .update(hashOf(engine, ENGINE))
    .update(hashOf(shared, PROVIDERS))
    .digest("hex");
}

/** The directories of the providers, which are the ones with a `provider.ts`. */
export function providerDirectories(): string[] {
  return readdirSync(PROVIDERS, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(PROVIDERS, entry.name, "provider.ts")),
    )
    .map((entry) => entry.name)
    .sort();
}

/** What a provider is checked with now. A recording does not change how a definition compiles. */
function hashFor(directory: string, shared: string): string {
  const own = filesUnder(
    join(PROVIDERS, directory),
    (path) => path.startsWith("fixtures") || path === STAMP,
  );
  return createHash("sha256")
    .update(shared)
    .update(hashOf(own, join(PROVIDERS, directory)))
    .digest("hex");
}

function stampOf(directory: string): string | undefined {
  const path = join(PROVIDERS, directory, STAMP);
  return existsSync(path) ? readFileSync(path, "utf8").trim() : undefined;
}

/** The providers that have changed, or have never been checked, since their stamp. */
export function staleProviders(): string[] {
  const shared = sharedHash();
  return providerDirectories().filter(
    (directory) => stampOf(directory) !== hashFor(directory, shared),
  );
}

/** The definition a provider's `provider.ts` exports. */
async function definitionOf(directory: string): Promise<ProviderDefinition> {
  const module = (await import(
    pathToFileURL(join(PROVIDERS, directory, "provider.ts")).href
  )) as Record<string, unknown>;
  const found = Object.values(module).find(
    (value): value is ProviderDefinition =>
      typeof value === "object" &&
      value !== null &&
      "hosts" in value &&
      "operations" in value,
  );
  if (found === undefined)
    throw new Error(`${directory}/provider.ts exports no provider`);
  return found;
}

/** Validates any inline SVG data URI logo against unsafe constructs and missing viewBox. */
export function checkLogo(directory: string, logo: string | undefined): void {
  if (logo === undefined) return;
  const match = /^data:image\/svg\+xml([^,]*),(.*)$/is.exec(logo);
  if (match === null) return;
  const params = match[1] ?? "";
  const payload = match[2] ?? "";
  const svg = /;base64/i.test(params)
    ? Buffer.from(payload, "base64").toString("utf8")
    : decodeURIComponent(payload);
  if (!svg.includes("viewBox=")) {
    throw new Error(`${directory}: SVG logo is missing a viewBox attribute`);
  }
  if (/<text\b/i.test(svg)) {
    throw new Error(
      `${directory}: SVG logo must not use <text> elements (use official brand vectors or raster favicon)`,
    );
  }
  if (
    /<script|\bon[a-z]+\s*=|<foreignObject|javascript:|https?:\/\/(?!www\.w3\.org)/i.test(
      svg,
    )
  ) {
    throw new Error(
      `${directory}: SVG logo contains disallowed active or external content`,
    );
  }
}

/** Holds each provider to every check and stamps it, or throws with what is wrong. */
export async function check(directories: readonly string[]): Promise<void> {
  const shared = sharedHash();
  for (const directory of directories) {
    try {
      const def = await definitionOf(directory);
      checkLogo(directory, def.meta?.logo);
      compileProvider(def);
    } catch (error) {
      throw new Error(
        `${directory}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    writeFileSync(
      join(PROVIDERS, directory, STAMP),
      `${hashFor(directory, shared)}\n`,
    );
    console.log(`checked ${directory}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const given = process.argv.slice(2);
  const all = providerDirectories();
  const unknown = given.filter((one) => one !== "--all" && !all.includes(one));
  if (unknown.length > 0) throw new Error(`No provider ${unknown.join(", ")}`);
  const named = given.filter((one) => one !== "--all");
  const chosen = given.includes("--all")
    ? all
    : named.length > 0
      ? named
      : staleProviders();
  await check(chosen);
  console.log(
    chosen.length === 0
      ? "Every provider is checked."
      : `${chosen.length} providers checked.`,
  );
}
