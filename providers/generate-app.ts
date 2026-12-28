// What the generators of the providers that a team connects with its own account (kind "app") share,
// on top of generate-openapi.ts: reading the document in any of its forms, and leaving out what
// takes or gives a credential, since a call's request and response are stored.
//
// A credential is found by name, in the shape of what a call is sent and what it answers:
// - an operation whose answer has a field that is a credential is left out, with the name;
// - an operation whose request requires one is left out; a request that merely may carry one has it
//   taken out of what the request may say, and is kept;
// - an operation on a path that is about keys, tokens, secrets or passwords is left out, unless it
//   only removes one.
// A generator names what it keeps despite this (`keep`), and what else it refuses (`refuse`).
// Nothing here is sent to a provider: documents are only fetched.

import { parse } from "yaml";
import { type Found, generate, type Options } from "./generate-openapi";

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A document in JSON or YAML. */
export async function fetchSpec(url: string): Promise<Node> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const parsed = parse(await response.text(), { maxAliasCount: -1 });
  if (!isNode(parsed)) throw new Error(`${url} is not a document`);
  return parsed.discoveryVersion === undefined
    ? parsed
    : discoveryToOpenApi(parsed);
}

/**
 * The OpenAPI document of a Google API from the discovery document it publishes: each method of
 * each resource is an operation named by its `id` without the API's name (`videos.list`), its
 * parameters are the ones it takes in its path or its query (the ones every Google API takes, such
 * as `fields` and `alt`, are the provider's and not listed), and its schemas are the document's.
 * What the document says of an upload or a download is not carried: the operations that take one
 * are named by the generator that leaves them out.
 */
export function discoveryToOpenApi(discovery: Node): Node {
  // The name of a parameter for an id that a `flatPath` has a placeholder for: `dataStreamsId` is
  // `dataStreamId`, and `gtag_configId` is `gtagConfigId`.
  const idOf = (placeholder: string): string => {
    const words = placeholder
      .replace(/Id$/, "")
      .replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
    const one = words.endsWith("ies")
      ? `${words.slice(0, -3)}y`
      : words.endsWith("s")
        ? words.slice(0, -1)
        : words;
    return `${one}Id`;
  };
  // Google's descriptions end in the notes of its own tooling (`@mutable ...`, `required: true,
  // pattern: ...`), which are not for a reader.
  const noted = (text: unknown): string | undefined =>
    typeof text === "string"
      ? text
          .replace(/\s*@(?:mutable|pii)\b(?: [\w.]+)*/g, "")
          .replace(
            /["',\s]*(?:required: (?:true|false)|pattern: |minValue: |maxValue: ).*$/s,
            "",
          )
          .trim()
      : undefined;
  const number = (value: unknown): number | undefined => {
    const given = typeof value === "string" ? Number(value) : value;
    return typeof given === "number" && Number.isFinite(given)
      ? given
      : undefined;
  };
  const FORMATS = new Set([
    "int32",
    "int64",
    "float",
    "double",
    "date",
    "date-time",
    "byte",
  ]);
  const schema = (given: unknown): Node => {
    if (!isNode(given)) return {};
    if (typeof given.$ref === "string")
      return { $ref: `#/components/schemas/${given.$ref}` };
    const out: Node = {};
    if (typeof given.type === "string" && given.type !== "any")
      out.type = given.type;
    if (typeof given.format === "string" && FORMATS.has(given.format))
      out.format = given.format;
    if (Array.isArray(given.enum)) out.enum = given.enum;
    const description = noted(given.description);
    if (description) out.description = description;
    if (given.readOnly === true) out.readOnly = true;
    if (typeof given.pattern === "string") out.pattern = given.pattern;
    for (const key of ["minimum", "maximum"] as const) {
      const bound = number(given[key]);
      if (bound !== undefined) out[key] = bound;
    }
    if (given.default !== undefined) {
      if (given.type === "integer" || given.type === "number") {
        const value = number(given.default);
        if (value !== undefined) out.default = value;
      } else if (given.type === "boolean")
        out.default = given.default === true || given.default === "true";
      else if (given.type === "string") out.default = given.default;
    }
    if (given.items !== undefined) out.items = schema(given.items);
    if (isNode(given.properties))
      out.properties = Object.fromEntries(
        Object.entries(given.properties).map(([name, one]) => [
          name,
          schema(one),
        ]),
      );
    if (given.additionalProperties !== undefined)
      out.additionalProperties = schema(given.additionalProperties);
    return out;
  };
  const api = String(discovery.name ?? "");
  const base = String(discovery.servicePath ?? "");
  const paths: Record<string, Node> = {};
  const walk = (resources: unknown, top: string | undefined): void => {
    if (!isNode(resources)) return;
    for (const [name, resource] of Object.entries(resources)) {
      if (!isNode(resource)) continue;
      const heading = top ?? name;
      for (const method of Object.values(
        isNode(resource.methods) ? resource.methods : {},
      )) {
        if (!isNode(method) || typeof method.path !== "string") continue;
        // A name that spans segments (`{+name}`, which is `properties/123`) is sent with its
        // slashes encoded, which Google's servers do not take for one. The method's `flatPath`
        // spells the same path out with a placeholder for each id, so that is used, and each
        // id is a parameter of its own.
        const spans =
          typeof method.flatPath === "string" &&
          /\{\+\w+\}/.test(String(method.path));
        const own = isNode(method.parameters) ? method.parameters : {};
        const flat: Record<string, Node> = {};
        let template = String(method.path);
        if (spans) {
          template = String(method.flatPath);
          for (const [, placeholder] of template.matchAll(/\{(\w+)\}/g)) {
            const name = idOf(placeholder as string);
            if (!isNode(own[placeholder as string]))
              flat[name] = {
                location: "path",
                required: true,
                type: "string",
                description: `The id of the ${name
                  .slice(0, -2)
                  .replace(/([A-Z])/g, " $1")
                  .toLowerCase()}, without its \`${(placeholder as string).replace(/Id$/, "")}/\` prefix.`,
              };
          }
          template = template.replace(
            /\{(\w+)\}/g,
            (all, placeholder: string) =>
              isNode(own[placeholder]) ? all : `{${idOf(placeholder)}}`,
          );
        }
        const path = `/${`${base}${template}`.replace(/^\/+/, "")}`.replace(
          /\{\+(\w+)\}/g,
          "{$1}",
        );
        const id = String(method.id ?? "");
        const description = noted(method.description) ?? "";
        const kept = spans
          ? Object.fromEntries(
              Object.entries(own).filter(
                ([name]) => !String(method.path).includes(`{+${name}}`),
              ),
            )
          : own;
        const parameters = Object.entries({ ...flat, ...kept }).map(
          ([parameter, one]) => {
            const given = one as Node;
            const description = noted(given.description);
            // The description is the list's, not each item's.
            const { description: _, ...type } = schema(given);
            const item =
              given.repeated === true
                ? { type: "array", items: type }
                : { ...type, ...(description ? { description } : {}) };
            return {
              name: parameter,
              in: given.location === "path" ? "path" : "query",
              required: given.location === "path" || given.required === true,
              description,
              schema: item,
            };
          },
        );
        const operation: Node = {
          operationId: id.startsWith(`${api}.`) ? id.slice(api.length + 1) : id,
          tags: [heading.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()],
          summary: description.split(/(?<=\.)\s/)[0] ?? "",
          description,
          parameters,
          responses: {
            "200": isNode(method.response)
              ? {
                  description: "OK",
                  content: {
                    "application/json": { schema: schema(method.response) },
                  },
                }
              : { description: "OK" },
          },
        };
        if (isNode(method.request))
          operation.requestBody = {
            required: true,
            content: { "application/json": { schema: schema(method.request) } },
          };
        const verb = String(method.httpMethod ?? "GET").toLowerCase();
        paths[path] = { ...paths[path], [verb]: operation };
      }
      walk(resource.resources, heading);
    }
  };
  walk(discovery.resources, undefined);
  return {
    openapi: "3.0.3",
    info: {
      title: String(discovery.title ?? api),
      version: String(discovery.version ?? ""),
    },
    paths,
    components: {
      schemas: Object.fromEntries(
        Object.entries(isNode(discovery.schemas) ? discovery.schemas : {}).map(
          ([name, one]) => [name, schema(one)],
        ),
      ),
    },
  };
}

const RESERVED = new Set([
  "function",
  "class",
  "new",
  "delete",
  "default",
  "import",
  "export",
  "var",
  "let",
  "const",
  "switch",
  "case",
  "return",
  "if",
  "else",
  "for",
  "while",
  "do",
  "try",
  "catch",
  "finally",
  "throw",
  "with",
  "in",
  "of",
  "this",
  "super",
  "void",
  "typeof",
  "enum",
  "null",
  "true",
  "false",
  "yield",
  "await",
  "static",
  "interface",
  "package",
  "private",
  "protected",
  "public",
  "implements",
  "break",
  "continue",
  "debugger",
  "instanceof",
  "extends",
]);

/**
 * A document whose parts are other documents (every `$ref` an address): the path items and the
 * parameters are read in place, and each schema is put under `definitions` once, by the end of its
 * address.
 */
export async function bundleRemote(document: Node): Promise<Node> {
  const cache = new Map<string, Promise<unknown>>();
  let waiting = 0;
  const get = (url: string): Promise<unknown> => {
    let found = cache.get(url);
    if (found === undefined) {
      found = (async () => {
        // The server turns away what comes at it too fast, so a few at a time, and again.
        while (waiting >= 4) await new Promise((done) => setTimeout(done, 50));
        waiting++;
        try {
          for (let attempt = 0; ; attempt++) {
            // Mailchimp's schemas name a data center of their own, which turns requests away; the
            // same files are served without it.
            const response = await fetch(url.replace(/\/\/us\d+\./, "//"));
            if (response.ok) return response.json();
            if (attempt >= 6) throw new Error(`${url}: ${response.status}`);
            await new Promise((done) => setTimeout(done, 500 * (attempt + 1)));
          }
        } finally {
          waiting--;
        }
      })();
      cache.set(url, found);
    }
    return found;
  };
  const definitions: Node = isNode(document.definitions)
    ? { ...document.definitions }
    : {};
  const started = new Set<string>();
  const walk = async (
    value: unknown,
    open: readonly string[],
  ): Promise<unknown> => {
    if (Array.isArray(value))
      return Promise.all(value.map((part) => walk(part, open)));
    if (!isNode(value)) return value;
    if (typeof value.$ref === "string" && /^https?:\/\//.test(value.$ref)) {
      const url = value.$ref;
      if (/\/(Paths|Parameters)\//.test(url)) {
        if (open.includes(url)) return {};
        return walk(await get(url), [...open, url]);
      }
      const name = url
        .replace(/^https?:\/\/[^/]+\/(schema\/)?/, "")
        .replace(/\.json$/, "")
        .replace(/[^A-Za-z0-9]+/g, "_");
      if (!started.has(name)) {
        started.add(name);
        definitions[name] = {};
        definitions[name] = await walk(await get(url), [...open, url]);
      }
      return { $ref: `#/definitions/${name}` };
    }
    const entries = await Promise.all(
      Object.entries(value).map(
        async ([key, inner]) => [key, await walk(inner, open)] as const,
      ),
    );
    return Object.fromEntries(entries);
  };
  const paths = (await walk(document.paths, [])) as Node;
  return { ...document, paths, definitions };
}

/**
 * A document that refers to parts of its own paths (`#/paths/~1v2~1task/post/...`), which the
 * import reads only under `components`: each such reference is replaced by what it points to.
 */
export function inlinePathRefs(document: Node): Node {
  const inline = (node: unknown, open: readonly string[]): unknown => {
    if (Array.isArray(node)) return node.map((part) => inline(part, open));
    if (!isNode(node)) return node;
    const ref = node.$ref;
    if (typeof ref === "string" && ref.startsWith("#/paths/")) {
      if (open.includes(ref)) return {};
      let target: unknown = document;
      for (const part of ref.slice(2).split("/"))
        target = (target as Node | undefined)?.[
          part.replaceAll("~1", "/").replaceAll("~0", "~")
        ];
      const { $ref: _, ...rest } = node;
      return {
        ...(isNode(target) ? (inline(target, [...open, ref]) as Node) : {}),
        ...(inline(rest, open) as Node),
      };
    }
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, inline(value, open)]),
    );
  };
  return inline(document, []) as Node;
}

const METHODS = ["get", "post", "put", "patch", "delete"];

/** A Swagger 2.0 document, as OpenAPI 3.0 (what the importer reads). */
export function swaggerToOpenApi(
  swagger: Node,
  options: {
    formAsJson?: boolean | undefined;
    drop?: readonly string[] | undefined;
  } = {},
): Node {
  const drop = new Set(options.drop ?? []);
  const rewrite = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rewrite);
    if (!isNode(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        key === "$ref" && typeof inner === "string"
          ? inner
              .replace("#/definitions/", "#/components/schemas/")
              .replace("#/parameters/", "#/components/parameters/")
              .replace("#/responses/", "#/components/responses/")
          : rewrite(inner),
      ]),
    );
  };
  const parameter = (given: unknown): Node | { body: Node } => {
    const one = rewrite(given) as Node;
    if (typeof one.$ref === "string") return one;
    if (one.in === "body") return { body: (one.schema ?? {}) as Node };
    if (one.in === "formData")
      return { ...one, in: "formData", schema: { type: one.type ?? "string" } };
    const {
      type,
      format,
      items,
      enum: values,
      default: fallback,
      ...rest
    } = one;
    return {
      ...rest,
      schema: Object.fromEntries(
        Object.entries({
          type,
          format,
          items,
          enum: values,
          default: fallback,
        }).filter(([, inner]) => inner !== undefined),
      ),
    };
  };
  const operation = (given: Node, shared: unknown[]): Node => {
    const list = [...shared, ...((given.parameters as unknown[]) ?? [])]
      .map(parameter)
      .filter((one) => !drop.has((one as Node).name as string));
    const body = list.find((one) => "body" in one) as
      | { body: Node }
      | undefined;
    const fields = list.filter(
      (one) => (one as Node).in === "formData",
    ) as Node[];
    const form = fields.length > 0;
    // The fields of a form are the properties of a JSON body, for a provider that takes either.
    const asJson: Node = {
      type: "object",
      properties: Object.fromEntries(
        fields.map((one) => [
          one.name,
          {
            ...(isNode(one.schema) ? one.schema : {}),
            ...(typeof one.description === "string"
              ? { description: one.description }
              : {}),
          },
        ]),
      ),
      required: fields
        .filter((one) => one.required === true)
        .map((one) => one.name),
    };
    const {
      parameters: _p,
      consumes: _c,
      produces: _r,
      responses,
      ...rest
    } = rewrite(given) as Node;
    void _p;
    void _c;
    void _r;
    return {
      ...rest,
      parameters: list.filter(
        (one) => !("body" in one) && (one as Node).in !== "formData",
      ),
      ...(body !== undefined
        ? {
            requestBody: {
              content: { "application/json": { schema: body.body } },
            },
          }
        : form
          ? {
              requestBody: {
                content:
                  options.formAsJson === true
                    ? { "application/json": { schema: asJson } }
                    : { "multipart/form-data": { schema: { type: "object" } } },
              },
            }
          : {}),
      responses: Object.fromEntries(
        Object.entries((responses ?? {}) as Node).map(([code, answer]) => {
          const one = answer as Node;
          if (typeof one.$ref === "string" || one.schema === undefined)
            return [code, one];
          const { schema, ...others } = one;
          return [
            code,
            { ...others, content: { "application/json": { schema } } },
          ];
        }),
      ),
    };
  };
  const paths: Node = {};
  for (const [path, item] of Object.entries((swagger.paths ?? {}) as Node)) {
    const shared = ((item as Node).parameters as unknown[]) ?? [];
    paths[path] = Object.fromEntries(
      METHODS.filter((method) => isNode((item as Node)[method])).map(
        (method) => [method, operation((item as Node)[method] as Node, shared)],
      ),
    );
  }
  return {
    openapi: "3.0.0",
    info: swagger.info,
    paths,
    components: {
      schemas: rewrite(swagger.definitions ?? {}),
      parameters: rewrite(swagger.parameters ?? {}),
      responses: rewrite(swagger.responses ?? {}),
    },
  };
}

/** The names a credential has, once lowercased and with `_`, `-` and the like taken out. */
function isCredentialName(name: string): boolean {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (
    /(page|next|prev|previous|cursor|continuation|sync|pagination|idempotency|csrf|resume|delta|skip|request|trace|cache|usage|count|input|output|total|max|min|limit|cost|paging|offset|start|end|after|before|invite|verification|confirmation|unsubscribe|tracking|session)token$/.test(
      flat,
    )
  )
    return false;
  // What is about a credential and not one: its id, name, kind, whether it is set.
  if (
    /(ids?|names?|at|type|kind|count|status|enabled|set|configured|prefix|hint|label|provided|exists)$/.test(
      flat,
    )
  )
    return false;
  return (
    /(secrets?|passw(or)?ds?|credentials?|connectionstring|connectionuri)$/.test(
      flat,
    ) ||
    /^(secrets?|passw(or)?d)(key|value|text|hash)/.test(flat) ||
    /(apikeys?|privatekeys?|secretkeys?|accesskeys?|signingkeys?|sshkeys?|deploykeys?|bearer)$/.test(
      flat,
    ) ||
    /(root|admin|user|db)pass$|^(token|pass|pwd|accesstoken|refreshtoken|authtoken|apitoken|idtoken)$/.test(
      flat,
    ) ||
    /(access|refresh|auth|api|bot|oauth|personal|bearer|secret|session|webhook)token$/.test(
      flat,
    )
  );
}

interface Found1 {
  readonly name: string;
  readonly required: boolean;
}

/** The credentials a schema may carry, under the references it has. */
function credentialsIn(document: Node, schema: unknown): Found1[] {
  const found: Found1[] = [];
  const open: string[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (depth > 14 || !isNode(node)) {
      if (Array.isArray(node)) for (const part of node) walk(part, depth + 1);
      return;
    }
    if (typeof node.$ref === "string") {
      if (open.includes(node.$ref)) return;
      let target: unknown = document;
      for (const part of node.$ref.replace(/^#\//, "").split("/"))
        target = (target as Node | undefined)?.[
          part.replaceAll("~1", "/").replaceAll("~0", "~")
        ];
      open.push(node.$ref);
      walk(target, depth + 1);
      open.pop();
      return;
    }
    const required = Array.isArray(node.required) ? node.required : [];
    for (const [key, value] of Object.entries(node)) {
      if (
        key === "example" ||
        key === "examples" ||
        key === "default" ||
        key === "enum"
      )
        continue;
      if (key === "properties" && isNode(value)) {
        for (const [name, property] of Object.entries(value)) {
          const kind = isNode(property) ? property.type : undefined;
          const said =
            isNode(property) && typeof property.description === "string"
              ? property.description
              : "";
          // A field the provider says is an id, a name, or masked is not the credential.
          if (
            !/\b(ID|identifier|id of|name of|whether|masked|redacted|last four|prefix)\b/.test(
              said,
            ) &&
            isCredentialName(name) &&
            kind !== "boolean" &&
            kind !== "integer" &&
            kind !== "number"
          )
            found.push({ name, required: required.includes(name) });
          walk(property, depth + 1);
        }
      } else walk(value, depth + 1);
    }
  };
  walk(schema, 0);
  return found;
}

const SECRET_PATH =
  /(^|\/)([a-z0-9]+[-_])*(api[-_]?keys?|access[-_]?tokens?|auth[-_]?tokens?|tokens?|secrets?|credentials?|passwords?|oauth2?|signing[-_]?keys?|private[-_]?keys?|client[-_]?secrets?)(\/|$|\{|\.)/i;

const ENV_PATH =
  /(^|\/)(env[-_]?vars?|envs|environment[-_]?variables?|variables|secrets?|secret[-_]?files?)(\/|$|\{)/i;

const jsonOf = (content: unknown): unknown =>
  isNode(content)
    ? (content["application/json"] as Node | undefined)?.schema
    : undefined;

export interface App extends Omit<Options, "document" | "place" | "source"> {
  /** A document in JSON or YAML, or Swagger 2.0. */
  readonly url?: string;
  readonly document?: Node;
  readonly source: string;
  /** Changes the document before it is read. */
  readonly prepareDocument?: (document: Node) => void;
  /** The fields of a form become the properties of a JSON body (for a provider that takes both). */
  readonly formAsJson?: boolean;
  /** Parameters to take out of every operation, by name, wherever they are. */
  readonly dropParameters?: readonly string[];
  /** Operations the provider marks as deprecated are kept (where their replacements are not in the document). */
  readonly keepDeprecated?: boolean;
  /** The document's parts are other documents, which are fetched. */
  readonly remote?: boolean;
  /** Header parameters to take out of every operation, because the provider's headers set them. */
  readonly ignoreHeaders?: readonly string[];
  /** Names of fields to take out of every request, besides the ones found. */
  readonly credentialFields?: readonly string[];
  /** The reason to leave an operation out, which is said before the credentials are looked for. */
  readonly refuse?: (found: Found) => string | undefined;
  /** An operation that is kept though a credential was found in it. */
  readonly keep?: (found: Found) => boolean;
  /** The heading an operation is listed under; by default its first tag. */
  readonly group?: (found: Found) => string;
}

/** Writes providers/<provider>/generated from the document, without what holds a credential. */
export async function generateApp(app: App): Promise<void> {
  let document = app.document ?? (await fetchSpec(app.url as string));
  if (app.remote === true) document = await bundleRemote(document);
  if (document.swagger !== undefined)
    document = swaggerToOpenApi(document, {
      formAsJson: app.formAsJson,
      drop: app.dropParameters,
    });
  if (JSON.stringify(document).includes('"#/paths/'))
    document = inlinePathRefs(document);
  app.prepareDocument?.(document);
  // The linter reads "${" in a string as a template that was meant.
  const plain = (value: unknown): void => {
    if (Array.isArray(value))
      value.forEach((part, at) => {
        if (typeof part === "string") value[at] = part.replaceAll("${", "{");
        else plain(part);
      });
    else if (isNode(value))
      for (const [key, part] of Object.entries(value)) {
        if (typeof part === "string") value[key] = part.replaceAll("${", "{");
        else plain(part);
      }
  };
  plain(document);
  // `if`, `then` and `else` of a schema are conditions on what a value must be; the import does
  // not read them, and a key named `then` is a lint error in the file that is written.
  const unconditional = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(unconditional);
    else if (isNode(value)) {
      if (value.if !== undefined && isNode(value.if)) {
        delete value.if;
        delete value.then;
        delete value.else;
      }
      Object.values(value).forEach(unconditional);
    }
  };
  unconditional(document);
  if (isNode(document.paths))
    document.paths = Object.fromEntries(
      Object.entries(document.paths).map(([path, item]) => [
        path.replaceAll("${", "{"),
        item,
      ]),
    );
  const ignored = new Set(
    (app.ignoreHeaders ?? []).map((name) => name.toLowerCase()),
  );
  for (const item of Object.values(
    (document.paths ?? {}) as Record<string, Node>,
  ))
    for (const operation of [item, ...METHODS.map((method) => item[method])]) {
      if (!isNode(operation) || !Array.isArray(operation.parameters)) continue;
      operation.parameters = operation.parameters.filter((given) => {
        let one: unknown = given;
        if (isNode(given) && typeof given.$ref === "string") {
          one = document;
          for (const part of given.$ref.replace(/^#\//, "").split("/"))
            one = (one as Node | undefined)?.[part];
        }
        // What the importer cannot send is left out of the operation, which is kept without it:
        // a filter on a list, in the form of an object.
        if (
          isNode(one) &&
          typeof one.name === "string" &&
          (app.dropParameters ?? []).includes(one.name)
        )
          return false;
        if (
          isNode(one) &&
          one.in === "query" &&
          (one.style === "deepObject" ||
            (isNode(one.schema) && one.schema.type === "object"))
        )
          return false;
        return !(
          isNode(one) &&
          one.in === "header" &&
          typeof one.name === "string" &&
          ignored.has(one.name.toLowerCase())
        );
      });
    }
  const prefix = app.prefix ?? "";
  const paths = (document.paths ?? {}) as Record<string, Node>;
  const verdicts = new Map<
    string,
    { answers: string[]; requires: string[]; any: string[] }
  >();
  for (const [path, item] of Object.entries(paths))
    for (const method of METHODS) {
      const operation = item[method];
      if (!isNode(operation)) continue;
      const answers = new Set<string>();
      for (const [code, answer] of Object.entries(
        (operation.responses ?? {}) as Node,
      ))
        if (code.startsWith("2") && isNode(answer))
          for (const one of credentialsIn(
            document,
            jsonOf(answer.content) ?? answer.schema,
          ))
            answers.add(one.name);
      const body = isNode(operation.requestBody)
        ? credentialsIn(document, jsonOf(operation.requestBody.content))
        : [];
      verdicts.set(`${method.toUpperCase()} ${prefix}${path}`, {
        answers: [...answers],
        requires: body.filter((one) => one.required).map((one) => one.name),
        any: body.map((one) => one.name),
      });
    }
  const extra = new Set(app.credentialFields ?? []);
  const fields = new Set<string>();
  for (const verdict of verdicts.values())
    for (const name of verdict.any) fields.add(name);
  const strip = (schema: unknown, seen: Set<unknown>): void => {
    if (Array.isArray(schema)) {
      for (const part of schema) strip(part, seen);
      return;
    }
    if (!isNode(schema) || seen.has(schema)) return;
    seen.add(schema);
    if (typeof schema.$ref === "string") {
      let target: unknown = document;
      for (const part of schema.$ref.replace(/^#\//, "").split("/"))
        target = (target as Node | undefined)?.[
          part.replaceAll("~1", "/").replaceAll("~0", "~")
        ];
      strip(target, seen);
      return;
    }
    if (isNode(schema.properties))
      for (const name of Object.keys(schema.properties))
        if (isCredentialName(name) || extra.has(name)) {
          delete schema.properties[name];
          if (Array.isArray(schema.required))
            schema.required = schema.required.filter((one) => one !== name);
        }
    for (const [key, value] of Object.entries(schema))
      if (key !== "example" && key !== "examples") strip(value, seen);
  };
  const seen = new Set<unknown>();
  for (const [path, item] of Object.entries(paths))
    for (const method of METHODS) {
      const operation = item[method];
      if (!isNode(operation) || !isNode(operation.requestBody)) continue;
      const verdict = verdicts.get(`${method.toUpperCase()} ${prefix}${path}`);
      if (verdict === undefined) continue;
      strip(jsonOf(operation.requestBody.content), seen);
    }
  generate({
    ...app,
    document,
    place: (found) => {
      if (found.deprecated && app.keepDeprecated !== true)
        return { skip: "The provider says it is on its way out" };
      const own = app.refuse?.(found);
      if (own !== undefined) return { skip: own };
      if (!(app.keep?.(found) ?? false)) {
        if (
          (found.method === "POST" ||
            found.method === "PUT" ||
            found.method === "PATCH") &&
          ENV_PATH.test(found.path.slice(prefix.length))
        )
          return {
            skip: "It sets the value of an environment variable or a secret",
          };
        if (
          found.method !== "DELETE" &&
          SECRET_PATH.test(found.path.slice(prefix.length))
        )
          return {
            skip: "It is about keys, tokens, secrets or passwords, which are credentials",
          };
        const verdict = verdicts.get(`${found.method} ${found.path}`);
        if (verdict !== undefined && verdict.answers.length > 0)
          return {
            skip: `Its answer holds a credential: ${verdict.answers.slice(0, 3).join(", ")}`,
          };
        if (verdict !== undefined && verdict.requires.length > 0)
          return {
            skip: `It takes a credential: ${verdict.requires.slice(0, 3).join(", ")}`,
          };
      }
      if (app.group !== undefined) return app.group(found);
      const first =
        found.tags[0] ??
        found.path
          .slice(prefix.length)
          .split("/")
          .find((part) => part !== "" && !part.startsWith("{")) ??
        "Other";
      const heading = first.replace(/&/g, "and").slice(0, 40);
      // A group is a name in the files that are written, which a word of the language cannot be.
      return RESERVED.has(heading.toLowerCase()) ? `${heading} group` : heading;
    },
  });
}

/**
 * A name for an operation of a document that gives none, from the method and the path: `list-` for
 * a collection, `get-` for one of its members, `create-`, `update-` and `delete-`, then the path's
 * words without its parameters and without `strip`.
 */
export function nameFromPath(
  method: string,
  path: string,
  strip: RegExp,
): string {
  const parts = path
    .replace(strip, "")
    .split("/")
    .filter((part) => part !== "");
  const member = parts.at(-1)?.startsWith("{") ?? false;
  const verb =
    method === "GET"
      ? member
        ? "get"
        : "list"
      : method === "POST"
        ? "create"
        : method === "DELETE"
          ? "delete"
          : "update";
  const words = parts
    .filter((part) => !part.startsWith("{"))
    .map((part) => part.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase());
  return `${verb}-${words.join("-")}${method === "PUT" ? "-put" : ""}`;
}

/**
 * Several documents put together as one: the components of each are put under a prefix of its own,
 * so two that name a schema alike do not meet, and the paths are joined, each behind the prefix
 * its document is given for the base address its own servers have.
 */
export async function mergeSpecs(
  urls: readonly (string | { url: string; pathPrefix: string })[],
): Promise<Node> {
  const merged: Node = { openapi: "3.0.3", paths: {}, components: {} };
  let index = 0;
  for (const entry of urls) {
    const url = typeof entry === "string" ? entry : entry.url;
    const pathPrefix = typeof entry === "string" ? "" : entry.pathPrefix;
    const prefix = `D${index++}_`;
    const rewrite = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(rewrite);
      if (!isNode(value)) return value;
      return Object.fromEntries(
        Object.entries(value).map(([key, inner]) => [
          key,
          key === "$ref" && typeof inner === "string"
            ? inner.replace(
                /^#\/components\/(\w+)\//,
                `#/components/$1/${prefix}`,
              )
            : rewrite(inner),
        ]),
      );
    };
    const document = rewrite(await fetchSpec(url)) as Node;
    for (const key of ["info", "servers", "security"])
      if (merged[key] === undefined && document[key] !== undefined)
        merged[key] = document[key];
    for (const [path, item] of Object.entries(document.paths as Node))
      (merged.paths as Node)[`${pathPrefix}${path}`] = item;
    const components = (merged.components ?? {}) as Record<string, Node>;
    for (const [kind, group] of Object.entries(
      (document.components ?? {}) as Node,
    )) {
      if (!isNode(group)) continue;
      components[kind] = components[kind] ?? {};
      for (const [name, value] of Object.entries(group))
        (components[kind] as Node)[`${prefix}${name}`] = value;
    }
    merged.components = components;
  }
  return merged;
}

/**
 * The OpenAPI document of a documentation site (ReadMe's or Mintlify's) whose reference page for
 * each endpoint carries, as a JSON or YAML block, the definition of that endpoint with the schemas it uses. The pages
 * are the ones `llms.txt` lists that `include` accepts, and their paths are put in one document.
 */
export async function fetchReferencePages(
  llms: string,
  include: RegExp,
): Promise<Node> {
  const index = await (await fetch(llms)).text();
  const pages = [
    ...new Set(
      [...index.matchAll(/\((https:\/\/[^)\s]+\.md)\)/g)]
        .map((one) => one[1] as string)
        .filter((one) => include.test(one)),
    ),
  ];
  let document: Node | undefined;
  for (const page of pages) {
    const text = await (await fetch(page)).text();
    let one: Node | undefined;
    for (const block of text.matchAll(
      /`{3,}(?:json|yaml)[^\n]*\n([\s\S]*?)\n`{3,}/g,
    )) {
      let parsed: Node | undefined;
      try {
        parsed = parse(block[1] as string, { maxAliasCount: -1 }) as Node;
      } catch {
        parsed = undefined;
      }
      if (isNode(parsed) && typeof parsed.openapi === "string") {
        one = parsed;
        break;
      }
    }
    if (one === undefined) continue;
    if (document === undefined) {
      document = one;
      continue;
    }
    // Two pages can be of one path, with different methods.
    const paths = document.paths as Record<string, object>;
    for (const [path, item] of Object.entries(
      one.paths as Record<string, object>,
    ))
      paths[path] = { ...paths[path], ...item };
    const schemas = (one.components as { schemas?: object } | undefined)
      ?.schemas;
    const into = document.components as { schemas?: object } | undefined;
    if (schemas !== undefined && into !== undefined)
      into.schemas = { ...into.schemas, ...schemas };
  }
  if (document === undefined)
    throw new Error("no reference page carries a definition");
  return document;
}
