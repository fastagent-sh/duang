// What the generators of providers/* share to write the operations of a provider from its OpenAPI
// document: the document is read as a team's imported one is (packages/engine/src/openapi), and what
// is written, under generated/, is each operation as data, with the group it is listed under.
// Nothing here is sent to a provider: documents are only fetched.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { compileProvider } from "@duang-ai/engine/compile";
import type { Json } from "@duang-ai/engine/definition";
import {
  type ImportedOperation,
  importedExample,
  importedOperation,
  importOpenApi,
  MAX_OPERATIONS,
  type Skipped,
} from "@duang-ai/engine/openapi";
import { parse } from "yaml";
import { withoutRealExamples } from "./anonymize";

type Node = Record<string, unknown>;

/** What a generator knows of an operation when it says where it goes. */
export interface Found {
  readonly name: string;
  readonly method: string;
  /** The path as the provider is sent it, with `prefix` in front. */
  readonly path: string;
  readonly tags: readonly string[];
  /** The fields its input requires. */
  readonly required: readonly string[];
  /** The provider says it is on its way out. */
  readonly deprecated: boolean;
  readonly summary: string;
}

const NAMED_SCHEMAS = new Set([
  "properties",
  "patternProperties",
  "dependentSchemas",
  "$defs",
]);
const PROSE = new Set(["title", "description", "examples", "example"]);
const SCHEMAS = new Set([
  "items",
  "additionalProperties",
  "not",
  "if",
  "then",
  "else",
  "contains",
  "propertyNames",
  "unevaluatedItems",
  "unevaluatedProperties",
  "allOf",
  "anyOf",
  "oneOf",
  "prefixItems",
]);

/** A schema without its annotations. A property that is named like one of them stays. */
function withoutProse(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withoutProse);
  if (!isObject(schema)) return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => !PROSE.has(key))
      .map(([key, value]) => [
        key,
        NAMED_SCHEMAS.has(key) && isObject(value)
          ? Object.fromEntries(
              Object.entries(value).map(([name, one]) => [
                name,
                withoutProse(one),
              ]),
            )
          : SCHEMAS.has(key)
            ? withoutProse(value)
            : value,
      ]),
  );
}

/** An operation with our summary and none of the document's prose: names, types and limits stay. */
export function withSummary<T extends ImportedOperation>(
  operation: T,
  summary: string,
): T {
  return {
    ...operation,
    summary,
    description: summary,
    input: withoutProse(operation.input) as T["input"],
  };
}

export interface Options {
  /** The provider's directory name: what is written goes to `providers/<provider>/generated`. */
  readonly provider: string;
  /** Where the document is from, for the line at the top of each file. */
  readonly source: string;
  readonly document: unknown;
  /** In front of every path: the path of the document's server, where it has one. */
  readonly prefix?: string;
  /**
   * Rewrites an operation of the document before it is read: a name, a language, a description. It
   * is given a copy of the operation, and of the document's path and method.
   */
  readonly prepare?: (
    operation: Record<string, unknown>,
    at: { readonly method: string; readonly path: string },
  ) => void;
  /**
   * For a document whose terms do not let its text be copied: the summary of each operation, by its
   * name, in our own words. What is written then has the document's paths, names and types, and
   * none of its prose or examples. An operation without a summary here stops the generator.
   */
  readonly summaries?: Readonly<Record<string, string>>;
  /**
   * An input to give as the example of an operation, by the name the importer gives it, where
   * what the document says of its input is too little to make one.
   */
  readonly examples?: Readonly<Record<string, Record<string, unknown>>>;
  /** POST operations that only read, by name, or the test of one. */
  readonly read?: readonly string[] | ((name: string) => boolean);
  /** GET operations that change something, or cost something each time, by name. */
  readonly write?: readonly string[];
  /**
   * Writes each schema under an operation's `$defs` once, in generated/defs.ts, and has the
   * operations refer to it, for a document whose operations share many large schemas. What an
   * operation is as data is the same.
   */
  readonly shareDefs?: boolean;
  /** The heading an operation is listed under, or why it is left out. */
  readonly place: (found: Found) => string | { readonly skip: string };
  /** A name the document gives that is better said otherwise. */
  readonly rename?: (found: Found) => string | undefined;
}

/**
 * The OpenAPI document of a documentation site that Mintlify hosts and that publishes none of its
 * own: each page of an endpoint has, under "## OpenAPI", the document for that endpoint, which is
 * read from the page (the site's `llms.txt` lists the pages) and put together with the others.
 * `llms` is the site's `llms.txt`, or its `sitemap.xml`. `include` picks the pages by their
 * address; a page that is an index is not one. What the
 * pages share (the components) is taken from the first that has it.
 */
export async function fetchMintlify(
  llms: string,
  include: RegExp,
): Promise<unknown> {
  const index = await (await fetch(llms)).text();
  // A site whose `llms.txt` lists too little has a sitemap, whose pages are fetched as markdown.
  const found = llms.endsWith(".xml")
    ? [...index.matchAll(/<loc>(https:\/\/[^<\s]+)<\/loc>/g)].map(
        (one) => `${one[1]}.md`,
      )
    : [...index.matchAll(/\((https:\/\/[^)\s]+\.md)\)/g)].map(
        (one) => one[1] as string,
      );
  const links = [
    ...new Set(
      found.filter((link) => include.test(link) && !/\/index\.md$/.test(link)),
    ),
  ];
  const documents: Record<string, unknown>[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let at = next++; at < links.length; at = next++) {
        const page = await (await fetch(links[at] as string)).text();
        const start = /^`{3,}yaml[^\n]*\n/m.exec(page);
        if (start === null) continue;
        const open = (start[0].match(/^`+/) as RegExpMatchArray)[0];
        const from = start.index + start[0].length;
        const to = page.indexOf(`\n${open}`, from);
        const parsed = parse(page.slice(from, to < 0 ? undefined : to));
        if (isObject(parsed) && isObject(parsed.paths)) documents[at] = parsed;
      }
    }),
  );
  const merged: Record<string, unknown> = {};
  const paths: Record<string, Record<string, unknown>> = {};
  const components: Record<string, Record<string, unknown>> = {};
  for (const document of documents) {
    if (document === undefined) continue;
    for (const key of ["openapi", "info", "servers", "security"])
      if (merged[key] === undefined && document[key] !== undefined)
        merged[key] = document[key];
    for (const [path, item] of Object.entries(
      document.paths as Record<string, Record<string, unknown>>,
    ))
      paths[path] = { ...paths[path], ...item };
    if (isObject(document.components))
      for (const [kind, group] of Object.entries(document.components))
        if (isObject(group))
          components[kind] = { ...group, ...components[kind] };
  }
  return { ...merged, paths, components };
}

export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

const slug = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const GROUP_MAX = 40;

type Schema = Record<string, unknown>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A string that a pattern matches, made of its smallest parts: the first of what a class names,
 * one of what is repeated, and the longest of what is alternated. Enough for the patterns that
 * documents write for ids; anything it does not read gives nothing.
 */
export function fromPattern(pattern: string): string | undefined {
  let at = 0;
  const alternation = (): string => {
    const branches: string[] = [sequence()];
    while (pattern[at] === "|") {
      at++;
      branches.push(sequence());
    }
    return branches.reduce((a, b) => (b.length > a.length ? b : a));
  };
  const sequence = (): string => {
    let out = "";
    while (at < pattern.length && pattern[at] !== "|" && pattern[at] !== ")") {
      const char = pattern[at] as string;
      if (char === "^" || char === "$") {
        at++;
        continue;
      }
      let unit: string;
      if (char === "(") {
        at++;
        if (pattern.startsWith("?:", at)) at += 2;
        unit = alternation();
        if (pattern[at] !== ")") throw new Error("unclosed");
        at++;
      } else if (char === "[") {
        at++;
        if (pattern[at] === "^") throw new Error("negated");
        unit =
          pattern[at] === "\\"
            ? escaped(pattern[++at] as string)
            : (pattern[at] as string);
        while (pattern[at] !== "]") {
          if (at >= pattern.length) throw new Error("unclosed");
          at++;
        }
        at++;
      } else if (char === "\\") {
        unit = escaped(pattern[at + 1] as string);
        at += 2;
      } else if (char === ".") {
        unit = "a";
        at++;
      } else {
        unit = char;
        at++;
      }
      let times = 1;
      const next = pattern[at];
      if (next === "?" || next === "*") at++;
      else if (next === "+") at++;
      else if (next === "{") {
        const close = pattern.indexOf("}", at);
        const min = Number.parseInt(pattern.slice(at + 1, close), 10);
        times = Math.max(1, min);
        at = close + 1;
      }
      out += unit.repeat(times);
    }
    return out;
  };
  const escaped = (letter: string): string =>
    letter === "d" ? "1" : letter === "w" ? "a" : letter === "s" ? " " : letter;
  try {
    const made = alternation();
    return at === pattern.length && new RegExp(pattern).test(made)
      ? made
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A value that a schema accepts, for an example to start from: what the document gives (its
 * default, its example, the first of an enumeration) or else the least that the type allows.
 */
function sample(
  schema: unknown,
  defs: Schema,
  documented: boolean,
  depth = 0,
): unknown {
  if (!isObject(schema) || depth > 6) return undefined;
  if (typeof schema.$ref === "string") {
    const name = schema.$ref.split("/").at(-1) as string;
    return sample(defs[name], defs, documented, depth + 1);
  }
  if (documented) {
    if (schema.default !== undefined) return schema.default;
    if (schema.example !== undefined) return schema.example;
    if (Array.isArray(schema.examples) && schema.examples.length > 0)
      return schema.examples[0];
  }
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0)
    return schema.enum[0];
  for (const key of ["oneOf", "anyOf"] as const) {
    const first = Array.isArray(schema[key]) ? schema[key][0] : undefined;
    if (first !== undefined) return sample(first, defs, documented, depth + 1);
  }
  if (Array.isArray(schema.allOf)) {
    const merged: Record<string, unknown> = {};
    let scalar: unknown;
    for (const part of schema.allOf) {
      const one = sample(part, defs, documented, depth + 1);
      if (isObject(one)) Object.assign(merged, one);
      else if (one !== undefined && scalar === undefined) scalar = one;
    }
    // A schema that narrows a string or a number by `allOf` (a reference and its description) is
    // that value, not an object.
    return Object.keys(merged).length === 0 && scalar !== undefined
      ? scalar
      : merged;
  }
  const type = Array.isArray(schema.type)
    ? schema.type.find((one) => one !== "null")
    : schema.type;
  switch (type) {
    case "string": {
      if (schema.format === "uuid")
        return "123e4567-e89b-42d3-a456-426614174000";
      if (schema.format === "date") return "2024-01-01";
      if (schema.format === "date-time") return "2024-01-01T00:00:00Z";
      if (schema.format === "uri") return "https://example.com";
      if (schema.format === "email") return "name@example.com";
      if (typeof schema.pattern === "string") {
        let made = fromPattern(schema.pattern);
        const least =
          typeof schema.minLength === "number" ? schema.minLength : 0;
        // A pattern that is met but is too short is made longer by its last character, if that is met too.
        if (made !== undefined && made.length < least) {
          const longer = made + made.slice(-1).repeat(least - made.length);
          made = new RegExp(schema.pattern).test(longer) ? longer : undefined;
        }
        if (made !== undefined) return made;
      }
      const min = typeof schema.minLength === "number" ? schema.minLength : 1;
      return "example".padEnd(min, "x");
    }
    case "integer":
    case "number": {
      const min = typeof schema.minimum === "number" ? schema.minimum : 1;
      const max = typeof schema.maximum === "number" ? schema.maximum : min;
      return Math.min(Math.max(1, min), max);
    }
    case "boolean":
      return true;
    case "array": {
      const item = sample(schema.items, defs, documented, depth + 1);
      return item === undefined ? [] : [item];
    }
    case "object":
    case undefined: {
      const properties = isObject(schema.properties) ? schema.properties : {};
      const required = Array.isArray(schema.required) ? schema.required : [];
      const made: Record<string, unknown> = {};
      for (const name of required) {
        const value = sample(
          properties[name as string],
          defs,
          documented,
          depth + 1,
        );
        if (value !== undefined) made[name as string] = value;
      }
      return type === undefined && Object.keys(made).length === 0
        ? undefined
        : made;
    }
    default:
      return undefined;
  }
}

/** The input of an example: each field that the operation requires, with a value for it. */
function exampleOf(
  operation: ImportedOperation,
  documented: boolean,
  given: Record<string, unknown>,
): Record<string, unknown> {
  const { properties, required, $defs } = operation.input as unknown as {
    properties: Schema;
    required?: string[];
    $defs?: Schema;
  };
  const input: Record<string, unknown> = {};
  for (const name of required ?? []) {
    const value =
      documented && given[name] !== undefined
        ? given[name]
        : sample(properties[name], $defs ?? {}, documented);
    if (value !== undefined) input[name] = value;
  }
  return input;
}

/** The example an operation accepts: from what the document gives, or else from the types alone. */
export function acceptedExample(
  operation: ImportedOperation,
  given: Record<string, unknown>,
  written?: Record<string, unknown>,
): Record<string, unknown> | string {
  let problem = "";
  for (const documented of [true, false]) {
    const input = written ?? exampleOf(operation, documented, given);
    try {
      compileProvider({
        name: "example",
        hosts: ["https://example.invalid"],
        operations: [
          {
            ...importedOperation(operation),
            examples: [
              {
                input: importedExample(
                  operation,
                  input as Record<string, Json>,
                ),
              },
            ],
          },
        ],
      });
      return input;
    } catch (error) {
      // The next kind of example, or none.
      problem = error instanceof Error ? error.message : String(error);
    }
  }
  return problem;
}

/** A document with more than `MAX_OPERATIONS` operations is imported in parts, each within it. */
function parts(document: Node): Node[] {
  const paths = (document.paths ?? {}) as Node;
  const size = Math.floor(MAX_OPERATIONS * 0.6);
  const out: Node[] = [];
  let part: Node = {};
  let count = 0;
  for (const [key, item] of Object.entries(paths)) {
    const operations = Object.values(item as Node).filter(isObject).length;
    if (count > 0 && count + operations > size) {
      out.push({ ...document, paths: part });
      part = {};
      count = 0;
    }
    part[key] = item;
    count += operations;
  }
  if (count > 0 || out.length === 0) out.push({ ...document, paths: part });
  return out;
}

/** Writes a generated file, with the real accounts and posts of the vendor's examples taken out. */
function write(path: string, content: string): void {
  const file = path.slice(path.lastIndexOf("/providers/") + 1);
  writeFileSync(path, withoutRealExamples(file, content));
}

export function generate(options: Options): void {
  const document = structuredClone(options.document) as Node;
  if (options.prepare !== undefined)
    for (const [path, item] of Object.entries((document.paths ?? {}) as Node))
      for (const [method, operation] of Object.entries(item as Node))
        if (isObject(operation))
          options.prepare(operation, { method: method.toUpperCase(), path });
  const prefix = options.prefix ?? "";
  const raw = new Map<string, Node>();
  for (const [path, item] of Object.entries((document.paths ?? {}) as Node))
    for (const [method, operation] of Object.entries(item as Node))
      if (typeof operation === "object" && operation !== null)
        raw.set(`${method.toUpperCase()} ${path}`, operation as Node);

  const operations: ImportedOperation[] = [];
  const skipped: Skipped[] = [];
  for (const part of parts(document)) {
    const imported = importOpenApi(part);
    operations.push(...imported.operations);
    skipped.push(...imported.skipped);
  }

  const taken = new Set<string>();
  const unwritten: string[] = [];
  const byGroup = new Map<
    string,
    (ImportedOperation & { example: Record<string, unknown> })[]
  >();
  for (const operation of operations) {
    const tags = (
      (raw.get(`${operation.method} ${operation.path}`)?.tags ??
        []) as unknown[]
    ).filter((tag): tag is string => typeof tag === "string");
    const found: Found = {
      name: operation.name,
      method: operation.method,
      path: prefix + operation.path,
      tags,
      required: (operation.input.required ?? []) as string[],
      deprecated: operation.deprecated === true,
      summary: operation.summary,
    };
    const placed = options.place(found);
    if (typeof placed !== "string") {
      skipped.push({
        method: operation.method,
        path: operation.path,
        reason: placed.skip,
      });
      continue;
    }
    if (placed.length > GROUP_MAX) throw new Error(`Group too long: ${placed}`);
    const name = options.rename?.(found) ?? operation.name;
    if (taken.has(name)) {
      skipped.push({
        method: operation.method,
        path: operation.path,
        reason: `Its name ${name} is taken`,
      });
      continue;
    }
    const summary = options.summaries?.[name];
    if (options.summaries !== undefined && summary === undefined) {
      unwritten.push(name);
      continue;
    }
    const kept =
      summary === undefined ? operation : withSummary(operation, summary);
    // What the document gives as the example of a parameter, which is not part of its schema.
    const rawOperation = raw.get(`${operation.method} ${operation.path}`);
    const given: Record<string, unknown> = {};
    if (summary === undefined)
      for (const parameter of (rawOperation?.parameters ?? []) as unknown[])
        if (isObject(parameter) && parameter.example !== undefined)
          given[parameter.name as string] = parameter.example;
    const example = acceptedExample(
      kept,
      given,
      options.examples?.[operation.name],
    );
    if (typeof example === "string") {
      skipped.push({
        method: operation.method,
        path: operation.path,
        reason: `No example of its input is accepted: ${example.slice(0, 160)}`,
      });
      continue;
    }
    taken.add(name);
    const list = byGroup.get(placed) ?? [];
    list.push({
      ...kept,
      name,
      path: prefix + operation.path,
      example,
      ...(options.write?.includes(operation.name)
        ? { effect: "write" as const }
        : {}),
      ...(operation.method === "POST" &&
      (typeof options.read === "function"
        ? options.read(operation.name)
        : options.read?.includes(operation.name))
        ? { effect: "read" as const }
        : {}),
    });
    byGroup.set(placed, list);
  }

  if (unwritten.length > 0)
    throw new Error(
      `Write a summary for each of these in providers/${options.provider}/summaries.ts: ${unwritten.join(", ")}`,
    );

  const dir = resolve(import.meta.dirname, options.provider, "generated");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const header = `// Generated by providers/${options.provider}/generate.ts from ${options.source}. Do not edit.\n`;
  const files: { id: string; file: string; group: string }[] = [];
  const shared = new Map<string, { id: string; text: string }>();
  const share = (one: { input: object; group: string }): unknown => {
    const defs = (one.input as { $defs?: unknown }).$defs;
    if (
      options.shareDefs !== true ||
      typeof defs !== "object" ||
      defs === null ||
      Array.isArray(defs)
    )
      return one;
    const refs: Record<string, string> = {};
    for (const [name, schema] of Object.entries(defs)) {
      const text = JSON.stringify(schema);
      const key = `${name}\0${text}`;
      let entry = shared.get(key);
      if (entry === undefined) {
        entry = { id: `d${shared.size}`, text };
        shared.set(key, entry);
      }
      refs[name] = `@@${entry.id}`;
    }
    return { ...one, input: { ...one.input, $defs: refs } };
  };
  const used = new Set<string>();
  for (const [group, list] of [...byGroup].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    let file = slug(group) || "operations";
    while (used.has(file)) file += "-x";
    used.add(file);
    const id = file.replace(/-(.)/g, (_, c: string) => c.toUpperCase());
    files.push({ id: id.replace(/^(\d)/, "_$1"), file, group });
    const body = JSON.stringify(
      list.map((one) => share({ ...one, group })),
      null,
      2,
    ).replace(/"@@(d\d+)"/g, "defs.$1");
    write(
      resolve(dir, `${file}.ts`),
      `${header}import type { Generated } from "../../openapi";\n${
        body.includes("defs.") ? 'import { defs } from "./defs";\n' : ""
      }\nexport const ${files.at(-1)?.id}: readonly Generated[] = ${body};\n`,
    );
  }
  if (shared.size > 0) {
    // Several files, each under the formatter's size limit.
    const parts: string[][] = [[]];
    let size = 0;
    for (const one of shared.values()) {
      if (size > 600_000) {
        parts.push([]);
        size = 0;
      }
      parts.at(-1)?.push(`${one.id}: ${one.text},`);
      size += one.text.length;
    }
    parts.forEach((entries, at) => {
      write(
        resolve(dir, `defs-${at + 1}.ts`),
        `${header}import type { Json } from "@duang-ai/engine/definition";\n\nexport const defs${at + 1} = {\n${entries.join("\n")}\n} satisfies Record<string, Json>;\n`,
      );
    });
    write(
      resolve(dir, "defs.ts"),
      `${header}${parts.map((_, at) => `import { defs${at + 1} } from "./defs-${at + 1}";\n`).join("")}\nexport const defs = { ${parts.map((_, at) => `...defs${at + 1}`).join(", ")} };\n`,
    );
  }
  write(
    resolve(dir, "index.ts"),
    `${header}import type { Generated } from "../../openapi";\n${files
      .map((one) => `import { ${one.id} } from "./${one.file}";`)
      .join("\n")}\n\nexport const generated: readonly Generated[] = [\n${files
      .map((one) => `  ...${one.id},`)
      .join("\n")}\n];\n`,
  );
  write(
    resolve(dir, "skipped.ts"),
    `${header}\nexport const skipped: readonly { readonly method: string; readonly path: string; readonly reason: string }[] = ${JSON.stringify(
      skipped,
      null,
      2,
    )};\n`,
  );
  const total = [...byGroup.values()].reduce((sum, one) => sum + one.length, 0);
  console.log(
    `${options.provider}: ${total} operations in ${byGroup.size} groups, ${skipped.length} left out`,
  );
  console.log(
    `Then format it, and hold it to every check: bunx biome check --write providers/${options.provider} && bun run providers:check`,
  );
  const reasons = new Map<string, number>();
  for (const one of skipped)
    reasons.set(one.reason, (reasons.get(one.reason) ?? 0) + 1);
  for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1]))
    console.log(`  ${count} × ${reason}`);
}
