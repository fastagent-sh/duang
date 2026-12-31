import type {
  AccountConnectResponse,
  AccountList,
  CallList,
  CallProblem,
  CallResult,
  DiscoverResult,
  DryRunResult,
  InspectResult,
} from "@duang-ai/api";
import type { Command as CommanderCommand } from "commander";
import {
  asTeamApi,
  type CommandRegistrar,
  type Context,
  unreachable,
} from "./command";
import { UsageError } from "./errors";
import { compileSelector, written } from "./jq";
import { NetworkFailure } from "./login";
import { EXIT, failure, type Outcome } from "./outcome";
import { makeStyle, type Style, startSpinner } from "./style";

const PLAIN_STYLE = makeStyle(false);
// biome-ignore lint/suspicious/noControlCharactersInRegex: strip ANSI SGR sequences when computing column widths
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;
const visibleLength = (text: string) => text.replace(ANSI_PATTERN, "").length;
const padVisible = (text: string, width: number) =>
  text + " ".repeat(Math.max(0, width - visibleLength(text)));

type Json = Record<string, unknown>;

const DEFAULT_WAIT_S = 60;
const MIN_POLL_MS = 1000;
const CALL_ID_PATTERN = /^call_.+$/;
const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const OPERATION_ID_PATTERN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?\/\S*$/i;
const INSPECT_ID_PATTERN = /^(?:[a-z0-9]+(?:\.[a-z0-9]+)+|[^\s/]+\/\S*)$/;
const USD_PATTERN = /^[0-9]+(?:\.[0-9]{1,6})?$/;

/**
 * Accepts ids copied directly from `duang discover` (`GET api.example.com/v1/x`) or full URLs
 * (`https://api.example.com/v1/x?a=1`), stripping method, scheme, query and fragment.
 */
function parseInspectTarget(raw: string): {
  readonly id: string;
  readonly method?: string;
} {
  let id = raw.trim();
  let extractedMethod: string | undefined;
  const methodMatch = /^([A-Za-z]+)\s+(\S+)$/.exec(id);
  const method = methodMatch?.[1];
  const rest = methodMatch?.[2];
  if (
    method !== undefined &&
    rest !== undefined &&
    isHttpMethod(method.toUpperCase())
  ) {
    extractedMethod = method.toUpperCase();
    id = rest;
  }
  const hadScheme = /^https?:\/\//i.test(id);
  if (hadScheme) {
    id = id.replace(/^https?:\/\//i, "");
  }
  if (hadScheme || id.includes("/")) {
    const cut = id.search(/[?#]/);
    if (cut !== -1) id = id.slice(0, cut);
  }
  return extractedMethod === undefined
    ? { id }
    : { id, method: extractedMethod };
}

function normalizeInspectId(raw: string): string {
  return parseInspectTarget(raw).id;
}
const METADATA_KEY_PATTERN = /^[a-z0-9_]{1,32}$/;
const HTTP_METHODS = [
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
] as const;

const HTTP_METHOD_SET = new Set<string>(HTTP_METHODS);

function isHttpMethod(value: string): boolean {
  return HTTP_METHOD_SET.has(value);
}

function isMetadata(value: Json): boolean {
  const entries = Object.entries(value);
  if (entries.length > 5) return false;
  return entries.every(
    ([key, item]) =>
      METADATA_KEY_PATTERN.test(key) &&
      typeof item === "string" &&
      item.length <= 128,
  );
}

function validateProviderName(provider: string): string {
  const normalized = provider.trim().toLowerCase();
  if (!PROVIDER_ID_PATTERN.test(normalized))
    throw new UsageError(
      `Invalid --provider "${provider}". Use lowercase letters, digits, and hyphens (e.g. hunter, bright-data).`,
    );
  return normalized;
}

function integer(
  said: string | undefined,
  name: string,
  min: number,
  max: number,
): number | undefined {
  if (said === undefined) return undefined;
  if (!/^[0-9]{1,6}$/.test(said) || Number(said) < min || Number(said) > max)
    throw new UsageError(`--${name} is a whole number from ${min} to ${max}`);
  return Number(said);
}

function list(said: string | undefined): string[] | undefined {
  if (said === undefined) return undefined;
  const items = said.split(",").map((item) => item.trim());
  if (items.some((item) => item === ""))
    throw new UsageError("A list is names separated by commas");
  return items;
}

/** What the server answered, for a person who reads it: a refusal that has a body is shown, and the rest is said plainly. */
function unexpected(status?: number): Outcome {
  return failure(
    EXIT.failed,
    "unexpected_answer",
    `The server answered ${status ?? "unexpectedly"} with something this version does not understand.`,
  );
}

function object(value: unknown): Json | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : undefined;
}

// --- discover, inspect ---------------------------------------------------------------------

function listOf(value: unknown): Json[] {
  return Array.isArray(value)
    ? value.flatMap((one) => {
        const item = object(one);
        return item === undefined ? [] : [item];
      })
    : [];
}

/** How many a level has below it, when it is not listed: `(12 groups)`. */
function countText(item: Json): string {
  const counts = [
    ["capability_count", "capability", "capabilities"],
    ["provider_count", "provider", "providers"],
    ["group_count", "group", "groups"],
    ["operation_count", "operation", "operations"],
    ["account_count", "account", "accounts"],
  ].flatMap(([field, singular, plural]) => {
    const value = item[field as string];
    return typeof value === "number"
      ? [`${value} ${value === 1 ? singular : plural}`]
      : [];
  });
  return counts.length === 0 ? "" : `  (${counts.join(", ")})`;
}

/** Rows of two columns, the first padded so that the second lines up (ANSI-aware). */
function columns(
  rows: readonly (readonly [string, string])[],
  indent: string,
): string[] {
  const width = Math.max(0, ...rows.map(([left]) => visibleLength(left)));
  return rows.map(([left, right]) =>
    `${indent}${padVisible(left, width)}  ${right}`.trimEnd(),
  );
}

function operationLines(
  operations: unknown,
  indent: string,
  style: Style = PLAIN_STYLE,
): string[] {
  return columns(
    listOf(operations).map((operation) => [
      `${style.yellow(String(operation.method).padEnd(6))} ${style.cyan(String(operation.id))}`,
      String(operation.summary ?? ""),
    ]),
    indent,
  );
}

function groupLines(
  groups: unknown,
  indent: string,
  style: Style = PLAIN_STYLE,
): string[] {
  return listOf(groups).flatMap((group) => [
    `${indent}${style.bold(String(group.name))}${style.dim(countText(group))}`,
    ...operationLines(group.operations, `${indent}  `, style),
  ]);
}

/**
 * What a person is told of a `state`: nothing when it can be used now, which is most of what is
 * listed, and otherwise what to do first.
 */
const STATE_WORDS: Readonly<Record<string, string>> = {
  needs_attention: "reconnect an account",
  not_set_up: "connect an account first",
  connected: "connected",
  stopped: "reconnect an account",
  not_connected: "connect an account first",
};

/** A provider's `kind`, as a person says it. */
const KIND_WORDS: Readonly<Record<string, string>> = {
  data: "data provider",
  app: "app",
};

function stateText(state: unknown, style: Style): string {
  if (typeof state !== "string") return "";
  const words = STATE_WORDS[state];
  if (words === undefined) return "";
  if (state === "connected") return style.green(words);
  if (state === "stopped" || state === "needs_attention")
    return style.red(words);
  return style.yellow(words);
}

function kindText(kind: unknown, style: Style): string {
  return typeof kind === "string" ? style.dim(KIND_WORDS[kind] ?? kind) : "";
}

/** A word of a command as a shell reads it: quoted when it has anything a shell would act on. */
function shellWord(text: string): string {
  return /^[A-Za-z0-9._\-/:@]+$/.test(text) ? text : shellQuoted(text);
}

/** Words joined with commas, broken into lines no wider than `width`. */
function wrapped(words: readonly string[], width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line === "" ? word : `${line}, ${word}`;
    if (line !== "" && visibleLength(next) > width) {
      lines.push(`${line},`);
      line = word;
    } else line = next;
  }
  if (line !== "") lines.push(line);
  return lines;
}

/** Rows of cells, each column padded so that the next lines up (ANSI-aware). */
function table(rows: readonly (readonly string[])[], indent: string): string[] {
  const widths: number[] = [];
  for (const row of rows)
    row.forEach((cell, at) => {
      widths[at] = Math.max(widths[at] ?? 0, visibleLength(cell));
    });
  return rows.map((row) =>
    `${indent}${row.map((cell, at) => padVisible(cell, widths[at] ?? 0)).join("  ")}`.trimEnd(),
  );
}

/** Providers in columns: what each is called, what to do before using it, and what is listed below it. */
function providerLines(
  providers: unknown,
  indent: string,
  style: Style = PLAIN_STYLE,
  withState = true,
): string[] {
  const all = listOf(providers);
  const heads = table(
    all.map((provider) => [
      style.cyan(String(provider.name)),
      String(provider.title),
      (withState ? stateText(provider.state, style) : "") +
        style.dim(countText(provider)),
    ]),
    indent,
  );
  return all.flatMap((provider, index) => [
    heads[index] ?? "",
    ...(typeof provider.summary === "string" && provider.summary !== ""
      ? [`${indent}  ${style.dim(provider.summary)}`]
      : []),
    ...groupLines(provider.groups, `${indent}  `, style),
    ...operationLines(provider.operations, `${indent}  `, style),
  ]);
}

/** A line for each capability: its id, what it gets, and what to do before asking for it. */
function capabilityHeads(
  all: readonly Json[],
  indent: string,
  style: Style,
  withState = true,
): string[] {
  return table(
    all.map((capability) => [
      style.cyan(String(capability.id)),
      String(capability.title),
      withState ? stateText(capability.state, style) : "",
    ]),
    indent,
  );
}

/**
 * What to do before using every one of them, when it is the same for all and there is something
 * to do: it is said once, by their heading, and not on each line.
 */
function sharedState(items: readonly Json[], style: Style): string | undefined {
  const said = new Set(items.map((one) => stateText(one.state, style)));
  const [only] = said;
  return said.size === 1 && only !== undefined && only !== ""
    ? only
    : undefined;
}

/** A heading, with what to do before using all that is under it when that is the same for all. */
function heading(
  text: string,
  shared: string | undefined,
  style: Style,
): string {
  return `${style.bold(text)}${shared === undefined ? "" : `  ${style.dim("—")} ${shared}`}`;
}

/** Capabilities, each with, when given, what it is and the providers that serve it. */
function capabilityLines(
  capabilities: unknown,
  indent: string,
  style: Style = PLAIN_STYLE,
  withState = true,
): string[] {
  const all = listOf(capabilities);
  const heads = capabilityHeads(all, indent, style, withState);
  return all.flatMap((capability, index) => {
    const served = stringList(capability.providers);
    const below =
      typeof capability.summary === "string" && capability.summary !== ""
        ? `${capability.summary}${served.length > 0 ? ` From ${served.join(", ")}.` : ""}`
        : "";
    return [
      heads[index] ?? "",
      ...(below === "" ? [] : [`${indent}  ${style.dim(below)}`]),
    ];
  });
}

const DATA_HEADING = "Data";
const DATA_PROVIDERS_HEADING = "Data providers";
const APPS_HEADING = "Apps";

/** The providers of one kind: what supplies data, or what the team connects and uses. */
function ofKind(providers: unknown, kind: "data" | "app"): Json[] {
  return listOf(providers).filter((one) => one.kind === kind);
}

/** A topic's data, the providers that supply it, and the team's apps, each under its heading. */
function topicLines(
  topic: Json,
  indent: string,
  style: Style = PLAIN_STYLE,
): string[] {
  const capabilities = listOf(topic.capabilities);
  const forData = sharedState(capabilities, style);
  const sections: [string, string[]][] = [
    [
      heading(DATA_HEADING, forData, style),
      capabilityLines(
        capabilities,
        `${indent}  `,
        style,
        forData === undefined,
      ),
    ],
  ];
  for (const [title, kind] of [
    [DATA_PROVIDERS_HEADING, "data"],
    [APPS_HEADING, "app"],
  ] as const) {
    const providers = ofKind(topic.providers, kind);
    const shared = sharedState(providers, style);
    sections.push([
      heading(title, shared, style),
      providerLines(providers, `${indent}  `, style, shared === undefined),
    ]);
  }
  return sections
    .filter(([, lines]) => lines.length > 0)
    .flatMap(([title, lines], index) => [
      ...(index === 0 ? [] : [""]),
      `${indent}${title}`,
      ...lines,
    ]);
}

/** A topic's providers by name, gathered by what to do before using them, as the root lists them. */
function providerNamesByState(
  providers: unknown,
  indent: string,
  style: Style,
): string[] {
  const byState = new Map<string, string[]>();
  for (const provider of listOf(providers)) {
    const said = stateText(provider.state, style);
    const label = said === "" ? style.green("ready to use") : said;
    byState.set(label, [...(byState.get(label) ?? []), String(provider.name)]);
  }
  const width = Math.max(0, ...[...byState.keys()].map(visibleLength));
  return [...byState].flatMap(([label, names]) =>
    wrapped(names, 96 - indent.length - width - 2).map((line, at) =>
      at === 0
        ? `${indent}${padVisible(label, width)}  ${line}`
        : `${indent}${" ".repeat(width)}  ${line}`,
    ),
  );
}

/** What a topic is: what it is called, with what was not listed under it counted, and what is under it. */
function topicHead(topic: Json, style: Style, command = ""): string[] {
  return [
    `${command === "" ? style.bold(String(topic.title ?? topic.topic)) : command}${style.dim(countText(topic))}`,
    ...(typeof topic.summary === "string" && topic.summary !== ""
      ? [`  ${style.dim(topic.summary)}`]
      : []),
  ];
}

/** What a person can run next, each command with what it shows: only what was listed. */
function goOn(
  rows: readonly (readonly string[] | false | undefined)[],
  style: Style,
): string[] {
  const given = rows.filter(
    (one): one is readonly string[] => one !== false && one !== undefined,
  );
  return given.length === 0
    ? []
    : [
        style.bold("To go on:"),
        ...table(
          given.map(([command = "", what = ""]) => [
            style.cyan(command),
            style.dim(what),
          ]),
          "  ",
        ),
      ];
}

const INSPECT_CAPABILITY =
  "what the capability needs and returns, with a command to run";
const INSPECT_OPERATION =
  "what the operation needs and returns, with a command to run";

/** What a person reads first: the words every listing below uses, said once. */
const INTRO = [
  "Topics group what duang offers. Under each topic:",
  "  Data            what you can ask for (a capability), such as finding a work email",
  "  Data providers  the companies that supply that data, such as Hunter",
  "  Apps            what your team connects and uses, such as GitHub",
];

function accountRows(
  accounts: unknown,
  indent: string,
  includeProvider: boolean,
  style: Style = PLAIN_STYLE,
): string[] {
  const items = listOf(accounts);
  if (items.length === 0) return [];
  const tags = (account: Json) =>
    `${account.default === true ? `  ${style.green("[default]")}` : ""}${account.state === "needs_authorization" ? `  ${style.yellow("[needs_authorization]")}` : ""}`;
  if (!includeProvider) {
    return columns(
      items.map((account) => [
        style.cyan(String(account.id)),
        `${String(account.name)}${tags(account)}`,
      ]),
      indent,
    );
  }
  const providerWidth = Math.max(
    0,
    ...items.map((account) => String(account.provider).length),
  );
  return columns(
    items.map((account) => [
      style.cyan(String(account.id)),
      `${style.bold(String(account.provider).padEnd(providerWidth))}  ${String(account.name)}${tags(account)}`,
    ]),
    indent,
  );
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function discoverText(
  result: DiscoverResult,
  style: Style = PLAIN_STYLE,
  limit?: number,
): string {
  const raw = result as unknown as Json;
  const lines: string[] = [];
  if (Array.isArray(raw.topics)) {
    const topics = listOf(raw.topics);
    const titleWidth = Math.max(
      0,
      ...topics.map((topic) => String(topic.title ?? topic.topic).length),
    );
    const who = object(raw.team);
    if (who !== undefined)
      lines.push(
        `${style.dim("Team:")} ${style.bold(String(who.name))}${typeof who.balance_usd === "string" ? `  ${style.dim("Balance:")} $${who.balance_usd}` : ""}`,
        "",
      );
    lines.push(...INTRO.map((line) => style.dim(line)), "");
    for (const topic of topics) {
      const forData = sharedState(listOf(topic.capabilities), style);
      const capabilities = capabilityHeads(
        listOf(topic.capabilities),
        "    ",
        style,
        forData === undefined,
      );
      const dataProviders = providerNamesByState(
        ofKind(topic.providers, "data"),
        "    ",
        style,
      );
      const apps = providerNamesByState(
        ofKind(topic.providers, "app"),
        "    ",
        style,
      );
      const title = String(topic.title ?? topic.topic);
      lines.push(
        ...topicHead(
          topic,
          style,
          `${style.bold(title.padEnd(titleWidth))}  ${style.cyan(`duang discover ${shellWord(String(topic.topic))}`)}`,
        ),
        ...(capabilities.length === 0
          ? []
          : [`  ${heading(DATA_HEADING, forData, style)}`, ...capabilities]),
        ...(dataProviders.length === 0
          ? []
          : [`  ${style.bold(DATA_PROVIDERS_HEADING)}`, ...dataProviders]),
        ...(apps.length === 0
          ? []
          : [`  ${style.bold(APPS_HEADING)}`, ...apps]),
        "",
      );
    }
    const own = listOf(raw.custom_providers);
    if (own.length > 0)
      lines.push(
        style.bold("Your own providers"),
        ...providerLines(own, "  ", style),
        "",
      );
    const firstTopic = topics[0];
    const firstCapability = topics
      .flatMap((topic) => listOf(topic.capabilities))
      .at(0);
    const firstProvider = [
      ...topics.flatMap((topic) => listOf(topic.providers)),
      ...own,
    ].at(0);
    lines.push(
      ...goOn(
        [
          firstTopic !== undefined && [
            `duang discover ${shellWord(String(firstTopic.topic))}`,
            `summaries and providers under ${firstTopic.title ?? firstTopic.topic}`,
          ],
          firstCapability !== undefined && [
            `duang inspect ${shellWord(String(firstCapability.id))}`,
            INSPECT_CAPABILITY,
          ],
          firstProvider !== undefined && [
            `duang discover ${shellWord(String(firstProvider.name))}`,
            `${firstProvider.title ?? firstProvider.name}'s operations`,
          ],
        ],
        style,
      ),
    );
  } else if (typeof raw.topic === "string") {
    const firstCapability = listOf(raw.capabilities).at(0);
    const firstDataProvider = ofKind(raw.providers, "data").at(0);
    const firstApp = ofKind(raw.providers, "app").at(0);
    lines.push(
      ...topicHead(raw, style),
      "",
      ...topicLines(raw, "", style),
      "",
      ...goOn(
        [
          firstCapability !== undefined && [
            `duang inspect ${shellWord(String(firstCapability.id))}`,
            INSPECT_CAPABILITY,
          ],
          firstDataProvider !== undefined && [
            `duang discover ${shellWord(String(firstDataProvider.name))}`,
            `${firstDataProvider.title ?? firstDataProvider.name}'s operations`,
          ],
          firstApp !== undefined && [
            `duang discover ${shellWord(String(firstApp.name))}`,
            `${firstApp.title ?? firstApp.name}'s operations`,
          ],
        ],
        style,
      ),
    );
  } else {
    const provider = object(raw.provider);
    const providerName = String(provider?.name ?? "");
    const healthState = object(provider?.health)?.state;
    const healthBadge =
      typeof healthState === "string" && healthState !== "healthy"
        ? `  ${healthState === "outage" ? style.red(`[${healthState}]`) : style.yellow(`[${healthState}]`)}`
        : "";
    const standing =
      typeof raw.group === "string"
        ? ""
        : [kindText(provider?.kind, style), stateText(provider?.state, style)]
            .filter(Boolean)
            .join("  ");
    lines.push(
      `${style.bold(String(provider?.title ?? providerName))}${typeof raw.group === "string" ? ` / ${raw.group}` : ""}${standing === "" ? "" : `  ${standing}`}${healthBadge}`,
    );
    if (
      typeof raw.group !== "string" &&
      typeof provider?.summary === "string" &&
      provider.summary !== ""
    ) {
      lines.push(`  ${style.dim(provider.summary)}`);
    }
    const limits =
      typeof raw.group === "string" ? [] : stringList(provider?.limits);
    if (limits.length > 0) {
      lines.push(
        "",
        `  ${style.bold("Limits")}`,
        ...limits.map((limit) => `    ${style.dim(`- ${limit}`)}`),
      );
    }
    const accounts = accountRows(provider?.accounts, "    ", false, style);
    if (accounts.length > 0) {
      lines.push("", `  ${style.bold("Accounts")}`, ...accounts, "");
    } else if (limits.length > 0) {
      lines.push("");
    }
    const groups = groupLines(raw.groups, "  ", style);
    const operations = operationLines(raw.operations, "  ", style);
    lines.push(...groups, ...operations);
    // A cursor is for the provider and group it was given with, which the next page names again.
    if (typeof raw.next === "string") {
      lines.push(
        `${style.dim("More:")} ${style.cyan(`duang discover --provider ${shellQuoted(providerName)}${typeof raw.group === "string" ? ` --group ${shellQuoted(raw.group)}` : ""}${limit === undefined ? "" : ` --limit ${limit}`} --cursor ${shellQuoted(raw.next)}`)}`,
      );
    } else {
      const firstGroup = listOf(raw.groups).at(0);
      const firstOperation = [
        ...listOf(raw.operations),
        ...listOf(raw.groups).flatMap((group) => listOf(group.operations)),
      ].at(0);
      const asked = [
        firstGroup !== undefined &&
          firstOperation === undefined && [
            `duang discover ${shellWord(providerName)} ${shellWord(String(firstGroup.name))}`,
            "the operations in one group",
          ],
        firstOperation !== undefined && [
          `duang inspect ${shellWord(String(firstOperation.id))}`,
          INSPECT_OPERATION,
        ],
      ];
      const next = goOn(asked, style);
      if (next.length > 0) lines.push("", ...next);
    }
  }
  return lines.join("\n").trimEnd();
}

function resolveSchemaRef(
  schema: unknown,
  defs: Json | undefined,
  seen: ReadonlySet<string> = new Set(),
): Json | undefined {
  const obj = object(schema);
  if (obj === undefined) return undefined;
  const ref = typeof obj.$ref === "string" ? obj.$ref : undefined;
  if (ref === undefined || defs === undefined || seen.has(ref)) return obj;
  const key = ref.startsWith("#/$defs/")
    ? ref.slice("#/$defs/".length)
    : ref.startsWith("#/definitions/")
      ? ref.slice("#/definitions/".length)
      : undefined;
  if (key === undefined) return obj;
  const target = object(defs[key]);
  if (target === undefined) return obj;
  const nextSeen = new Set(seen);
  nextSeen.add(ref);
  const resolved = resolveSchemaRef(target, defs, nextSeen) ?? target;
  return typeof obj.description === "string" &&
    obj.description !== "" &&
    typeof resolved.description !== "string"
    ? { ...resolved, description: obj.description }
    : resolved;
}

function schemaTypeText(
  raw: Json,
  defs?: Json,
  seen: ReadonlySet<string> = new Set(),
): string {
  const schema = resolveSchemaRef(raw, defs, seen) ?? raw;
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    const vals = schema.enum.slice(0, 12).map(String).join(" | ");
    return schema.enum.length > 12 ? `${vals} | ...` : vals;
  }
  if (Array.isArray(schema.type)) {
    const types = schema.type.filter(
      (item): item is string => typeof item === "string",
    );
    if (types.length > 0) return types.join(" | ");
  }
  if (schema.type === "array") {
    const items = resolveSchemaRef(schema.items, defs, seen);
    if (items === undefined) return "array";
    if (items.type === "object" || object(items.properties) !== undefined) {
      const itemProps = Object.keys(object(items.properties) ?? {});
      if (itemProps.length > 0) {
        const preview = itemProps.slice(0, 6).join(", ");
        return `array<{${itemProps.length > 6 ? `${preview}, ...` : preview}}>`;
      }
    }
    return `array<${schemaTypeText(items, defs, seen)}>`;
  }
  if (schema.type === "object" || object(schema.properties) !== undefined) {
    const objProps = Object.keys(object(schema.properties) ?? {});
    if (objProps.length > 0) {
      const preview = objProps.slice(0, 6).join(", ");
      return `object<{${objProps.length > 6 ? `${preview}, ...` : preview}}>`;
    }
    return "object";
  }
  if (typeof schema.type === "string") {
    const bounds: string[] = [];
    if (typeof schema.minimum === "number") bounds.push(`>=${schema.minimum}`);
    if (typeof schema.maximum === "number") bounds.push(`<=${schema.maximum}`);
    return bounds.length > 0
      ? `${schema.type} (${bounds.join(", ")})`
      : schema.type;
  }
  const union = Array.isArray(schema.oneOf)
    ? schema.oneOf
    : Array.isArray(schema.anyOf)
      ? schema.anyOf
      : undefined;
  if (union !== undefined && union.length > 0) {
    const parts = [
      ...new Set(
        union
          .slice(0, 4)
          .map((branch) => object(branch))
          .filter((branch): branch is Json => branch !== undefined)
          .map((branch) => schemaTypeText(branch, defs, seen)),
      ),
    ];
    if (parts.length > 0) {
      return union.length > 4
        ? `${parts.join(" | ")} | ...`
        : parts.join(" | ");
    }
  }
  return "any";
}

const MAX_VISIBLE_FIELDS = 25;
const MAX_EXAMPLE_CHARS = 360;

/**
 * Decides whether a `:suffix` after the last `/` in an operation id is a virtual GraphQL/JSON-RPC
 * selector (which must be stripped to get the HTTP URL) or part of a real REST custom-method path
 * (e.g. `googleads.googleapis.com/v26/customers:listAccessibleCustomers`).
 */
export function resolveOperationUrlTemplate(
  id: string,
  method: Json,
): {
  readonly urlTemplate: string;
  readonly isGraphqlSelector: boolean;
  readonly isJsonRpc: boolean;
} {
  const inputSchema = object(method.input_schema);
  const defs = object(inputSchema?.$defs);
  const bodySchema = resolveSchemaRef(
    object(inputSchema?.properties)?.body,
    defs,
  );
  const bodyProps = object(bodySchema?.properties);
  const isJsonRpc = resolveSchemaRef(bodyProps?.jsonrpc, defs)?.const === "2.0";

  const slashIdx = id.lastIndexOf("/");
  const suffixColon = slashIdx === -1 ? -1 : id.indexOf(":", slashIdx);
  if (suffixColon === -1) {
    return { urlTemplate: id, isGraphqlSelector: false, isJsonRpc };
  }
  const suffix = id.slice(suffixColon);
  if (isJsonRpc) {
    return {
      urlTemplate: id.slice(0, suffixColon),
      isGraphqlSelector: false,
      isJsonRpc: true,
    };
  }
  const firstRequest = object(listOf(method.examples)[0]?.request);
  if (typeof firstRequest?.url === "string" && URL.canParse(firstRequest.url)) {
    const pathname = new URL(firstRequest.url).pathname;
    if (!pathname.includes(suffix)) {
      return {
        urlTemplate: id.slice(0, suffixColon),
        isGraphqlSelector: bodyProps?.query !== undefined,
        isJsonRpc: false,
      };
    }
    return { urlTemplate: id, isGraphqlSelector: false, isJsonRpc: false };
  }
  if (
    bodyProps?.query !== undefined &&
    /^:(?:Query|Mutation|Subscription)\./.test(suffix)
  ) {
    return {
      urlTemplate: id.slice(0, suffixColon),
      isGraphqlSelector: true,
      isJsonRpc: false,
    };
  }
  return { urlTemplate: id, isGraphqlSelector: false, isJsonRpc: false };
}

function exampleGraphqlQuery(method: Json): string | undefined {
  const req = object(listOf(method.examples)[0]?.request);
  const body = object(req?.body);
  return typeof body?.query === "string" && body.query.trim() !== ""
    ? body.query
    : undefined;
}

function schemaFieldRows(
  schema: unknown,
  indent: string,
  style: Style = PLAIN_STYLE,
  options?: {
    readonly defs?: Json | undefined;
    readonly expandNested?: boolean | undefined;
    readonly maxFields?: number | undefined;
  },
): string[] {
  const defs = options?.defs;
  const obj = resolveSchemaRef(schema, defs);
  const props = object(obj?.properties);
  if (props === undefined) return [];
  const allEntries = Object.entries(props);
  if (allEntries.length === 0) return [];
  const required = new Set(
    Array.isArray(obj?.required) ? obj.required.map(String) : [],
  );
  const limit = options?.maxFields ?? MAX_VISIBLE_FIELDS;
  let entries = allEntries;
  let hiddenOptional = 0;
  if (allEntries.length > limit) {
    const reqEntries = allEntries.filter(([name]) => required.has(name));
    const optEntries = allEntries.filter(([name]) => !required.has(name));
    const optBudget = Math.max(0, limit - reqEntries.length);
    entries = [...reqEntries, ...optEntries.slice(0, optBudget)];
    hiddenOptional = optEntries.length - Math.min(optEntries.length, optBudget);
  }
  const formatted = columns(
    entries.map(([name, raw]) => {
      const def = resolveSchemaRef(raw, defs) ?? object(raw) ?? {};
      const req = required.has(name) ? ` ${style.yellow("(required)")}` : "";
      const desc =
        typeof def.description === "string" && def.description !== ""
          ? `  ${style.dim(def.description.split("\n")[0] ?? "")}`
          : "";
      return [style.cyan(name), `${schemaTypeText(def, defs)}${req}${desc}`];
    }),
    indent,
  );
  const hiddenNote =
    hiddenOptional > 0
      ? [
          `${indent}${style.dim(`... and ${hiddenOptional} more optional ${hiddenOptional === 1 ? "field" : "fields"} (run with --json for full schema)`)}`,
        ]
      : [];
  if (options?.expandNested !== true) return [...formatted, ...hiddenNote];
  const lines: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const row = formatted[index];
    if (row !== undefined) lines.push(row);
    const raw = entries[index]?.[1];
    const resolved = resolveSchemaRef(raw, defs);
    const nestedProps = object(resolved?.properties);
    if (nestedProps !== undefined) {
      const count = Object.keys(nestedProps).length;
      if (count > 0 && count <= 12) {
        lines.push(
          ...schemaFieldRows(resolved, `${indent}  `, style, {
            defs,
            expandNested: false,
          }),
        );
      }
    }
  }
  return [...lines, ...hiddenNote];
}

function priceAccessText(access: unknown, price: unknown): string {
  const priceObj = object(price);
  let cost = "";
  if (priceObj !== undefined) {
    const examples = listOf(priceObj.examples)
      .map((ex) => (typeof ex.usd === "string" ? ex.usd : undefined))
      .filter((usd): usd is string => usd !== undefined);
    if (examples.length > 0) {
      const unique = [...new Set(examples)];
      if (unique.every((usd) => Number(usd) === 0)) {
        cost = "free";
      } else {
        const amount =
          unique.length === 1
            ? `$${unique[0]}`
            : `$${unique[0]}..$${unique[unique.length - 1]}`;
        cost =
          priceObj.charged_by === "use"
            ? `up to ${amount} (by use)`
            : `${amount}/call`;
      }
    }
  }
  if (access === "free") return "free";
  if (access === "deployment_account")
    return cost === "" ? "deployment account" : cost;
  if (access === "team_account") return "team account (provider-billed)";
  if (access === "choose_account") return "choose account (--account <id>)";
  if (access === "connect_first") return "connect account first";
  if (access === "reconnect_first") return "reconnect account first";
  return cost === "" ? String(access ?? "") : cost;
}

function capabilityExampleCommand(id: string, input: unknown): string {
  const obj = object(input);
  if (obj !== undefined) {
    const entries = Object.entries(obj);
    const simple =
      entries.length > 0 &&
      entries.length <= 4 &&
      entries.every(
        ([, v]) =>
          typeof v === "string" ||
          typeof v === "number" ||
          typeof v === "boolean",
      );
    if (simple) {
      const flags = entries.map(([k, v]) =>
        typeof v === "string"
          ? `-f ${shellQuoted(`${k}=${v}`)}`
          : `-F ${k}=${JSON.stringify(v)}`,
      );
      return `duang call ${id} ${flags.join(" ")}`;
    }
  }
  return `duang call ${id} --input ${shellQuoted(JSON.stringify(input))}`;
}

export function inspectText(
  result: InspectResult,
  style: Style = PLAIN_STYLE,
): string {
  const raw = result as unknown as Json;
  const lines: string[] = [];
  const styleHealth = (state: unknown) =>
    typeof state === "string" && state !== "healthy"
      ? `  ${state === "outage" ? style.red(`[${state}]`) : style.yellow(`[${state}]`)}`
      : "";
  const stylePricing = (access: unknown, price: unknown) => {
    const label = priceAccessText(access, price);
    if (label === "") return "";
    if (access === "connect_first" || access === "reconnect_first")
      return style.yellow(label);
    if (label === "free" || label.includes("$")) return style.green(label);
    return label;
  };
  if (raw.object === "capability") {
    lines.push(`${style.bold(String(raw.id))}  ${raw.title}`);
    if (typeof raw.summary === "string" && raw.summary !== "") {
      lines.push(style.dim(raw.summary));
    }
    if (
      typeof raw.description === "string" &&
      raw.description !== "" &&
      raw.description !== raw.summary
    ) {
      lines.push("", raw.description);
    }
    const inputRows = schemaFieldRows(raw.input_schema, "  ", style, {
      defs: object(object(raw.input_schema)?.$defs),
    });
    if (inputRows.length > 0) {
      lines.push("", style.bold("Input"), ...inputRows);
    }
    const outputRows = schemaFieldRows(raw.output_schema, "  ", style, {
      defs: object(object(raw.output_schema)?.$defs),
    });
    if (outputRows.length > 0) {
      lines.push("", style.bold("Output"), ...outputRows);
    }
    const notes = stringList(raw.notes);
    if (notes.length > 0) {
      lines.push(
        "",
        style.bold("Notes"),
        ...notes.map((note) => `  ${style.dim(`- ${note}`)}`),
      );
    }
    const ops = listOf(raw.operations);
    if (ops.length > 0) {
      lines.push(
        "",
        style.bold("Providers"),
        ...columns(
          ops.map((op) => {
            const prov = object(op.provider);
            const badges = [
              op.paginated === true ? style.dim("[paginated]") : "",
              op.execution === "async" ? style.dim("[async]") : "",
            ]
              .filter(Boolean)
              .join("  ");
            return [
              style.cyan(String(prov?.name ?? op.id)),
              `${stylePricing(op.access, op.price)}${badges === "" ? "" : `  ${badges}`}${styleHealth(object(op.health)?.state)}`,
            ];
          }),
          "  ",
        ),
      );
    }
    const firstExample = listOf(raw.examples)[0];
    if (firstExample?.input !== undefined) {
      lines.push(
        "",
        style.bold("Example"),
        `  ${style.cyan(capabilityExampleCommand(String(raw.id), firstExample.input))}`,
      );
    }
  } else {
    const provider = object(raw.provider);
    lines.push(
      `${style.bold(String(raw.id))}${provider?.title ? `  ${style.dim(`(${provider.title})`)}` : ""}`,
    );
    const accounts = accountRows(raw.accounts, "  ", false, style);
    if (accounts.length > 0) {
      lines.push("", style.bold("Accounts"), ...accounts);
    }
    for (const method of listOf(raw.methods)) {
      const badges = [
        typeof method.effect === "string"
          ? method.effect === "write"
            ? style.yellow("[write · requires --idempotency-key]")
            : style.dim(`[${method.effect}]`)
          : "",
        method.paginated === true ? style.dim("[paginated]") : "",
        method.execution === "async" ? style.dim("[async]") : "",
        typeof method.capability === "string"
          ? `${style.dim("capability:")} ${style.cyan(method.capability)}`
          : "",
      ].filter(Boolean);
      lines.push(
        "",
        `${style.bold(String(method.method))}${badges.length > 0 ? `  ${badges.join("  ")}` : ""}`,
      );
      if (typeof method.summary === "string" && method.summary !== "") {
        lines.push(`  ${style.dim(method.summary)}`);
      }
      const health = styleHealth(object(method.health)?.state);
      const pricing = stylePricing(method.access, method.price);
      const connectHint =
        (method.access === "connect_first" ||
          method.access === "reconnect_first") &&
        typeof provider?.name === "string" &&
        provider.name !== ""
          ? `  ${style.dim(`(run: duang accounts connect ${shellWord(provider.name)})`)}`
          : "";
      if (pricing !== "" || health !== "") {
        lines.push(
          `  ${style.dim("Access:")} ${pricing}${connectHint}${health}`,
        );
      }
      const inputSchema = object(method.input_schema);
      const defs = object(inputSchema?.$defs);
      const topProps = object(inputSchema?.properties);
      const topRequired = new Set(
        Array.isArray(inputSchema?.required)
          ? inputSchema.required.map(String)
          : [],
      );
      if (topProps !== undefined) {
        for (const section of ["path", "query", "body", "headers"] as const) {
          const rawSection = topProps[section];
          if (rawSection === undefined) continue;
          const resolvedSection = resolveSchemaRef(rawSection, defs);
          const sectionRows = schemaFieldRows(resolvedSection, "    ", style, {
            defs,
            expandNested: section === "body",
          });
          if (sectionRows.length > 0) {
            lines.push(`  ${style.bold(`${section}:`)}`, ...sectionRows);
          } else if (resolvedSection !== undefined) {
            const req = topRequired.has(section)
              ? ` ${style.yellow("(required)")}`
              : "";
            lines.push(
              `  ${style.bold(`${section}:`)}  ${schemaTypeText(resolvedSection, defs)}${req}`,
            );
            if (resolvedSection.type === "array") {
              const itemRows = schemaFieldRows(
                resolvedSection.items,
                "    ",
                style,
                { defs, expandNested: false },
              );
              if (itemRows.length > 0) lines.push(...itemRows);
            }
          }
        }
      }
      const methodNotes = stringList(method.notes);
      if (methodNotes.length > 0) {
        lines.push(
          `  ${style.bold("Notes:")}`,
          ...methodNotes.map((note) => `    ${style.dim(`- ${note}`)}`),
        );
      }
      const firstRequest = object(listOf(method.examples)[0]?.request);
      const urlInfo = resolveOperationUrlTemplate(String(raw.id), method);
      if (
        urlInfo.isGraphqlSelector &&
        exampleGraphqlQuery(method) !== undefined
      ) {
        const bodyProps = object(
          resolveSchemaRef(topProps?.body, defs)?.properties,
        );
        const hasVars = bodyProps?.variables !== undefined;
        const gqlCmd = `duang call ${shellWord(String(raw.id))}${hasVars ? " -F 'variables={...}'" : ""}${method.effect === "write" ? " --idempotency-key '<unique-key>'" : ""}`;
        lines.push(`  ${style.dim("Example:")} ${style.cyan(gqlCmd)}`);
      } else if (typeof firstRequest?.url === "string") {
        const fullCmd =
          method.effect === "write"
            ? `${nextPageCommand(firstRequest)} --idempotency-key '<unique-key>'`
            : nextPageCommand(firstRequest);
        const shownCmd =
          fullCmd.length > MAX_EXAMPLE_CHARS
            ? `${fullCmd.slice(0, MAX_EXAMPLE_CHARS)}… ${style.dim("(run with --json for full example)")}`
            : style.cyan(fullCmd);
        lines.push(`  ${style.dim("Example:")} ${shownCmd}`);
      }
      // The provider's own documentation, often paragraphs long: cap to a compact preview so
      // required parameters and examples stay visible; --json has the full text.
      if (
        typeof method.description === "string" &&
        method.description.trim() !== "" &&
        method.description !== method.summary
      ) {
        const rawLines = method.description
          .trim()
          .split("\n")
          .map((line) => line.trimEnd())
          .filter((line, index, all) => line !== "" || all[index - 1] !== "");
        const shown: string[] = [];
        let chars = 0;
        let truncated = false;
        for (const line of rawLines) {
          if (
            shown.length >= 6 ||
            (shown.length > 0 && chars + line.length > 420)
          ) {
            truncated = true;
            break;
          }
          shown.push(line);
          chars += line.length;
        }
        while (truncated && shown.at(-1) === "") shown.pop();
        lines.push(
          `  ${style.bold("About:")}`,
          ...shown.map((line) => (line === "" ? "" : `    ${line}`)),
          ...(truncated
            ? [
                `    ${style.dim("... (run with --json for full documentation)")}`,
              ]
            : []),
        );
      }
    }
  }
  lines.push("", style.dim("Run with --json for full input/output schemas."));
  return lines.join("\n").trimEnd();
}

function warningLines(warnings: unknown, style: Style): string[] {
  return listOf(warnings).map(
    ({ code, at, message }) =>
      `${style.yellow("Warning:")} ${code} ${at}: ${message}`,
  );
}

function dryRunText(result: DryRunResult, style: Style = PLAIN_STYLE): string {
  const cost =
    result.estimated_max_cost_usd === "0"
      ? "$0"
      : `up to $${result.estimated_max_cost_usd}`;
  const head = [
    style.green("dry-run"),
    result.needs_user_action === undefined
      ? style.bold("ok")
      : style.yellow("needs_user_action"),
    style.dim(cost),
  ].join("  ");
  const lines = [head];
  const target =
    result.kind === "capability"
      ? `${result.capability ?? ""}  ${style.dim(`via ${result.provider}`)}`
      : result.provider;
  lines.push(`Target:    ${target}`);
  if (result.operation !== undefined || result.method !== undefined) {
    const op = [result.method, result.operation].filter(Boolean).join(" ");
    lines.push(`Operation: ${op}  ${style.dim(`[${result.effect}]`)}`);
  }
  const accessLabel =
    result.access === "free"
      ? style.green("free")
      : result.access === "deployment_account"
        ? style.green("deployment account")
        : result.access === "team_account"
          ? `team account${result.account === undefined ? "" : ` (${result.account})`}`
          : style.yellow(
              result.access === "reconnect_first"
                ? "reconnect account first"
                : "connect account first",
            );
  lines.push(`Access:    ${accessLabel}`);
  if (
    result.fallback_providers !== undefined &&
    result.fallback_providers.length > 0
  ) {
    lines.push(`Fallbacks: ${result.fallback_providers.join(", ")}`);
  }
  if (
    result.ignored_filters !== undefined &&
    result.ignored_filters.length > 0
  ) {
    lines.push(`Ignored:   ${result.ignored_filters.join(", ")}`);
  }
  if (result.warnings?.length)
    lines.push(
      "Not sent. Provider acceptance is unknown.",
      ...warningLines(result.warnings, style),
    );
  if (result.needs_user_action !== undefined) {
    const repairFlag =
      result.needs_user_action.connection === undefined
        ? ""
        : ` --repair ${shellWord(result.needs_user_action.connection)}`;
    lines.push(
      `${style.bold("Next:")} Run ${style.cyan(`duang accounts connect ${shellWord(result.needs_user_action.provider)}${repairFlag}`)} before making this call.`,
    );
  }
  return lines.join("\n");
}

/** A refusal of the server that is not a call: what it said, in the contract's words. */
function apiRefusal(status: number, error: unknown): Outcome {
  const body = object(error);
  const code = typeof body?.error === "string" ? body.error : undefined;
  if (status === 404) {
    const suggestions = Array.isArray(body?.did_you_mean)
      ? body.did_you_mean.filter(
          (item): item is string => typeof item === "string" && item.length > 0,
        )
      : [];
    const message =
      suggestions.length > 0
        ? `There is nothing with that id. Did you mean: ${suggestions.join(", ")}?`
        : "There is nothing with that id.";
    return failure(
      EXIT.failed,
      "not_found",
      message,
      suggestions.length > 0 ? { did_you_mean: suggestions } : {},
    );
  }
  if (status === 400 || status === 422) {
    const errFields = listOf(object(body?.error)?.fields);
    const detail =
      errFields.length > 0
        ? errFields
            .map((field) => {
              const at =
                typeof field.at === "string" && field.at !== ""
                  ? field.at
                  : "/";
              return `${at}: ${String(field.problem ?? "")}`;
            })
            .join("\n")
        : typeof body?.detail === "string" && body.detail !== ""
          ? body.detail
          : "The request was not accepted. Check what was given.";
    return {
      exit: EXIT.fixInput,
      value: body ?? { error: { code: "invalid_input" } },
      text: detail,
    };
  }
  if (status === 429 || status >= 500)
    return failure(
      EXIT.retry,
      code ?? "unavailable",
      "The server could not answer. Try again.",
    );
  return unexpected(status);
}

// --- calls -------------------------------------------------------------------------------

/** How a call ended, as a script tells it apart (§11.2). */
export function exitOfCall(body: Json & { state: string }): number {
  switch (body.state) {
    case "succeeded":
    case "no_result":
      return EXIT.ok;
    case "pending":
      return EXIT.waiting;
    case "needs_user_action":
      return EXIT.humanAction;
    case "failed": {
      const recovery = object(body.error)?.recovery;
      if (recovery === "fix_input") return EXIT.fixInput;
      if (recovery === "ask_human") return EXIT.humanAction;
      if (recovery === "retry" || recovery === "switch_provider")
        return EXIT.retry;
      // An unknown outcome is not one to retry: the same idempotency key gives it back and does
      // not send the call again, so a script that retried it would never leave.
      return EXIT.failed;
    }
    default:
      return EXIT.failed;
  }
}

const shellQuoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

/**
 * The command that sends a `next_page` request. Its address and body come from what the provider
 * answered, so each is quoted for a shell: a cursor with a quote in it is one argument, not more.
 */
export function nextPageCommand(page: Json): string {
  const url = pageUrlWithQuery(String(page.url), object(page.query));
  const headers = Object.entries(object(page.headers) ?? {}).map(
    ([name, value]) => `-H ${shellQuoted(`${name}: ${String(value)}`)}`,
  );
  return [
    "duang call",
    ...(page.method === "GET" ? [] : [`-X ${String(page.method)}`]),
    shellQuoted(url),
    ...headers,
    ...(page.body === undefined
      ? []
      : [`-d ${shellQuoted(JSON.stringify(page.body))}`]),
  ].join(" ");
}

function pageUrlWithQuery(rawUrl: string, query: Json | undefined): string {
  if (query === undefined || Object.keys(query).length === 0) return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) parsed.searchParams.append(key, String(item));
    } else if (value !== undefined && value !== null) {
      parsed.searchParams.append(key, String(value));
    }
  }
  return parsed.toString();
}

function styleState(state: string, style: Style): string {
  switch (state) {
    case "succeeded":
      return style.green(state);
    case "no_result":
      return style.dim(state);
    case "pending":
    case "needs_user_action":
      return style.yellow(state);
    case "failed":
      return style.red(state);
    default:
      return state;
  }
}

/** What a person is asked to do by a `user_action`, in words, or nothing when it is not known. */
function actionText(action: Json): string | undefined {
  const provider =
    typeof action.provider === "string" ? action.provider : undefined;
  const why = typeof action.reason === "string" ? ` (${action.reason})` : "";
  switch (action.kind) {
    case "connect_account":
      return provider === undefined
        ? `A person has to connect an account${why}.`
        : `A person has to connect an account for ${provider}${why}.`;
    case "top_up":
      return "A person has to add funds to the balance.";
    default:
      return undefined;
  }
}

/** What a provider answered, on one line and no longer than a person reads at a glance. */
function shortened(answer: unknown, limit = 400): string {
  const text = typeof answer === "string" ? answer : JSON.stringify(answer);
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > limit ? `${line.slice(0, limit)}…` : line;
}

function textFieldsMap(
  fields: readonly string[] | undefined,
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const entry of fields ?? []) {
    const eq = entry.indexOf("=");
    if (eq > 0) map.set(entry.slice(0, eq), entry.slice(eq + 1));
  }
  return map;
}

const CALL_STATES = [
  "succeeded",
  "no_result",
  "pending",
  "needs_user_action",
  "failed",
] as const;
const CAPABILITY_ID_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9]+)+$/;
const LARGE_OUTPUT_LINES = 200;

function callProviderOf(body: Json): string | undefined {
  const served = object(body.served_by)?.provider;
  if (typeof served === "string" && served !== "") return served;
  return typeof body.provider === "string" && body.provider !== ""
    ? body.provider
    : undefined;
}

function callText(
  body: Json & { state: string },
  style: Style = PLAIN_STYLE,
  nextCursorBase?: string,
  textFields?: ReadonlyMap<string, string>,
  savedTo?: { readonly file: string; readonly bytes: number },
  dryRunFailure = false,
): string {
  const lines: string[] = [];
  const cost = object(body.cost)?.charged_usd;
  const served = callProviderOf(body);
  lines.push(
    dryRunFailure
      ? `${style.bold(style.red("dry-run"))}  ${style.red("failed")}`
      : `${style.bold(styleState(body.state, style))}${typeof body.call_id === "string" ? `  ${style.cyan(body.call_id)}` : ""}${served === undefined ? "" : `  ${style.dim(`via ${served}`)}`}${cost === undefined ? "" : `  ${style.green(`$${cost}`)}`}`,
  );
  const http = object(body.http);
  // What the provider answered a request with is its status.
  if (typeof http?.status === "number")
    lines.push(style.dim(`HTTP ${http.status}`));
  lines.push(...warningLines(body.warnings, style));
  const error = object(body.error);
  const guidance = object(body.next_step);
  if (error !== undefined) {
    lines.push(
      `${style.red(String(error.code))} ${style.dim("—")} ${String(error.recovery)}`,
    );
    // A call that every provider failed says why each did, which is what tells a caller whether
    // to try again, change what it asked, or wait.
    if (error.code === "all_providers_failed")
      for (const attempt of listOf(body.attempts))
        if (typeof attempt.error === "string")
          lines.push(`  ${String(attempt.provider)}: ${attempt.error}`);
    if (error.code === "unknown_provider") {
      const reqUrl = object(body.request)?.url;
      let host: string | undefined;
      if (typeof reqUrl === "string") {
        try {
          host = new URL(reqUrl).host;
        } catch {
          host = undefined;
        }
      }
      lines.push(
        host === undefined
          ? "The host is not a provider in duang's catalog. Run `duang discover` to see available providers."
          : `Host "${host}" is not a provider in duang's catalog. Run \`duang discover\` to see available providers.`,
      );
    }
    // What a provider said when it refused is what tells a caller whether its input was wrong.
    if (typeof error.provider_status === "number") {
      const said = error.provider_response;
      lines.push(
        style.dim(
          `The provider answered HTTP ${error.provider_status}${said === undefined ? "" : `: ${shortened(said)}`}`,
        ),
      );
    }
    if (
      typeof body.detail === "string" &&
      body.detail !== "" &&
      body.detail !== guidance?.message
    ) {
      lines.push(body.detail);
    }
    if (Array.isArray(error.fields)) {
      for (const field of listOf(error.fields)) {
        const at =
          typeof field.at === "string" && field.at !== "" ? field.at : "/";
        const allowed =
          Array.isArray(field.allowed_values) && field.allowed_values.length > 0
            ? ` (allowed: ${field.allowed_values.map(String).join(", ")})`
            : "";
        const problem = String(field.problem ?? "");
        lines.push(`  ${style.yellow(at)}: ${problem}${allowed}`);
        // Passing numbers/booleans/lists via -f instead of -F is the most common CLI mistake.
        if (textFields !== undefined && at.startsWith("/input/")) {
          const key = at.slice("/input/".length);
          const rawValue = textFields.get(key);
          const expected =
            /Expected "(integer|number|boolean|array|object)"/i.exec(
              problem,
            )?.[1];
          if (rawValue !== undefined && expected !== undefined) {
            lines.push(
              `    ${style.dim(`Hint: -f sends text; use -F ${shellWord(`${key}=${rawValue}`)} for ${expected.toLowerCase()}.`)}`,
            );
          }
        }
      }
    }
    if (Array.isArray(error.did_you_mean) && error.did_you_mean.length > 0) {
      const suggestions = error.did_you_mean.map(String);
      lines.push(
        `Did you mean: ${suggestions.map((s) => style.cyan(s)).join(", ")}?`,
      );
      if (error.code === "unknown_operation" && suggestions[0] !== undefined) {
        const first = suggestions[0];
        lines.push(
          style.dim(
            `Run \`duang inspect ${shellWord(first)}\` to see its ${body.request !== undefined ? "path and method" : "input"}.`,
          ),
        );
      }
    }
    if (Array.isArray(error.alternatives) && error.alternatives.length > 0) {
      lines.push(
        `Available accounts: ${error.alternatives.map((s) => style.cyan(String(s))).join(", ")} (run \`duang accounts\` to see names)`,
      );
    }
    if (typeof error.retry_after_s === "number") {
      lines.push(style.dim(`Retry after ${error.retry_after_s}s.`));
    }
  }
  const action = object(body.user_action);
  if (action !== undefined) {
    // What the link is for: the guidance says that a person has to act, not on what.
    const what = actionText(action);
    if (what !== undefined) lines.push(style.yellow(what));
    // The link is in what the server says to do about it, which is also when it says the link
    // has run out; a server that says nothing is left with the link as it is.
    if (typeof guidance?.message !== "string")
      lines.push(`${action.kind}: ${style.cyan(String(action.url))}`);
  }
  if (savedTo !== undefined) {
    lines.push(
      `${style.dim("Saved to:")} ${style.cyan(savedTo.file)} ${style.dim(`(${savedTo.bytes} bytes)`)}`,
    );
  } else {
    for (const name of ["output", "data"])
      if (body[name] !== undefined)
        lines.push(JSON.stringify(body[name], null, 2));
  }
  const page = object(body.next_page);
  if (typeof page?.url === "string")
    lines.push(
      `${style.dim("Next page:")} ${style.cyan(nextPageCommand(page))}`,
    );
  // A capability's next page is the same command with the cursor; none is said once there is no more.
  if (typeof body.next_cursor === "string")
    lines.push(
      nextCursorBase === undefined
        ? `${style.dim("Next page:")} the same command with ${style.cyan(`--cursor ${shellWord(body.next_cursor)}`)}`
        : `${style.dim("Next page:")} ${style.cyan(`${nextCursorBase} --cursor ${shellWord(body.next_cursor)}`)}`,
    );
  else if (body.next_cursor === null && body.capability !== undefined)
    lines.push(style.dim("Last page."));
  if (body.state === "pending" && typeof body.call_id === "string") {
    const waitHint =
      typeof body.poll_after_s === "number" &&
      Number.isFinite(body.poll_after_s)
        ? `Wait ${Math.max(1, Math.ceil(body.poll_after_s))}s, then run`
        : "Run";
    lines.push(
      `${style.bold("Next:")} ${waitHint} ${style.cyan(`duang calls get ${shellWord(body.call_id)} --wait`)} to check progress and retrieve the result.`,
    );
  } else if (typeof guidance?.message === "string") {
    const rawMessage =
      error?.code === "outcome_unknown"
        ? guidance.message.replace(/\bget_call\b/g, "`duang calls get`")
        : guidance.message;
    const message = rawMessage.replace(
      /`?\bidempotency_key\b`?/g,
      "`--idempotency-key`",
    );
    lines.push(`${style.bold("Next:")} ${message}`);
  }
  if (
    action?.kind === "connect_account" &&
    typeof action.provider === "string" &&
    action.provider !== ""
  ) {
    lines.push(
      style.dim(`Or run: duang accounts connect ${shellWord(action.provider)}`),
    );
  }
  return lines.join("\n");
}

function callOutcome(
  body: CallResult | CallProblem,
  style: Style = PLAIN_STYLE,
  nextCursorBase?: string,
  textFields?: ReadonlyMap<string, string>,
  savedTo?: { readonly file: string; readonly bytes: number },
  dryRunFailure = false,
): Outcome {
  const raw = body as unknown as Json & { state: string };
  return {
    exit: exitOfCall(raw),
    value: raw,
    text: callText(
      raw,
      style,
      nextCursorBase,
      textFields,
      savedTo,
      dryRunFailure,
    ),
  };
}

function rawPayloadOf(raw: Json): unknown {
  if (raw.output !== undefined) return raw.output;
  if (raw.data !== undefined) return raw.data;
  const { warnings: _warnings, ...envelope } = raw;
  return envelope;
}

/**
 * Formats a payload for `--raw` stdout or `-o` file writing: strings are written verbatim (never
 * double-escaped with JSON quotes), while objects, arrays, numbers, and booleans are formatted JSON.
 */
export function formatPayloadText(value: unknown): string {
  if (typeof value === "string") {
    return value.endsWith("\n") ? value : `${value}\n`;
  }
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function finalizeCallOutcome(
  context: Context,
  outcome: Outcome,
  options: {
    readonly output?: string | undefined;
    readonly raw?: boolean | undefined;
    readonly json: boolean;
    readonly jq?: string | undefined;
    readonly nextCursorBase?: string | undefined;
  },
): Promise<Outcome> {
  if (outcome.exit !== EXIT.ok) return outcome;
  const raw = object(outcome.value) as (Json & { state: string }) | undefined;
  if (raw === undefined) return outcome;

  if (options.output !== undefined) {
    const file = options.output;
    let payload: string;
    if (options.jq !== undefined) {
      const selected = compileSelector(options.jq)(raw);
      payload =
        selected.length === 1
          ? formatPayloadText(selected[0])
          : written(selected);
    } else if (options.json) {
      payload = `${JSON.stringify(raw, null, 2)}\n`;
    } else {
      payload = formatPayloadText(rawPayloadOf(raw));
    }
    if (context.io.writeText === undefined) {
      throw new UsageError("--output is not supported in this environment");
    }
    try {
      await context.io.writeText(file, payload);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new UsageError(`Could not write to ${file}: ${reason}`);
    }
    const bytes = new TextEncoder().encode(payload).byteLength;
    const summaryText = callText(
      raw,
      context.style,
      options.nextCursorBase,
      undefined,
      { file, bytes },
    );
    const summaryValue: Json = {
      saved_to: file,
      bytes,
      ...(typeof raw.call_id === "string" ? { call_id: raw.call_id } : {}),
      state: raw.state,
      ...(raw.served_by !== undefined ? { served_by: raw.served_by } : {}),
      ...(typeof raw.provider === "string" ? { provider: raw.provider } : {}),
      ...(raw.cost !== undefined ? { cost: raw.cost } : {}),
      ...(raw.warnings !== undefined ? { warnings: raw.warnings } : {}),
      ...(raw.next_cursor !== undefined
        ? { next_cursor: raw.next_cursor }
        : {}),
      ...(raw.next_page !== undefined ? { next_page: raw.next_page } : {}),
    };
    return {
      exit: outcome.exit,
      value: summaryValue,
      text: summaryText,
      skipJq: true,
    };
  }

  if (options.raw === true) {
    const formatted = formatPayloadText(rawPayloadOf(raw));
    return {
      exit: outcome.exit,
      value: outcome.value,
      text: formatted.endsWith("\n") ? formatted.slice(0, -1) : formatted,
      skipJq: true,
    };
  }

  if (
    !options.json &&
    options.jq === undefined &&
    typeof outcome.text === "string" &&
    outcome.text.split("\n").length > LARGE_OUTPUT_LINES
  ) {
    context.io.stderr.write(
      `${context.style.dim("Tip: pass -o <file> to save large responses or --jq <selector> to filter.")}\n`,
    );
  }
  return outcome;
}

/**
 * Rebuilds a copy-pasteable `duang call` command for following a capability's `next_cursor`,
 * intentionally omitting any previous `--cursor` and `--idempotency-key` (reusing an idempotency
 * key would replay page 1). Returns `undefined` when `--input -` read from stdin.
 */
function capabilityNextCursorBase(
  capability: string,
  opts: CallOptions,
  cmd: CommanderCommand,
): string | undefined {
  if (opts.input === "-") return undefined;
  const parts = ["duang call", shellWord(capability)];
  for (const field of opts.field ?? []) parts.push("-f", shellWord(field));
  for (const field of opts.jsonField ?? []) parts.push("-F", shellWord(field));
  if (opts.input !== undefined) parts.push("--input", shellQuoted(opts.input));
  if (opts.provider !== undefined)
    parts.push("--provider", shellWord(opts.provider));
  if (cmd.getOptionValueSource("fallback") === "cli")
    parts.push("--no-fallback");
  if (opts.allowIgnoredFilters !== undefined)
    parts.push("--allow-ignored-filters", shellWord(opts.allowIgnoredFilters));
  if (opts.maxCost !== undefined) parts.push("--max-cost", opts.maxCost);
  if (opts.include !== undefined)
    parts.push("--include", shellWord(opts.include));
  return parts.join(" ");
}

/** Reads a call until it is no longer pending, or the time given for waiting is spent. */
async function waitFor(
  context: Context,
  first: CallResult,
  deadline: number,
  nextCursorBase?: string,
): Promise<Outcome> {
  let latest: CallResult = first;
  let interrupted = false;
  const controller = new AbortController();
  const onStop = () => {
    interrupted = true;
    controller.abort();
  };
  const offInt = context.io.onSignal?.("SIGINT", onStop);
  const offTerm = context.io.onSignal?.("SIGTERM", onStop);
  const spinner =
    latest.state === "pending" && deadline > context.io.now()
      ? startSpinner(
          context.io,
          context.human,
          context.style,
          `Waiting for ${latest.call_id}… (Ctrl+C to stop waiting; the call continues)`,
        )
      : { stop() {} };
  try {
    while (latest.state === "pending" && !interrupted) {
      const remaining = deadline - context.io.now();
      if (remaining <= 0) break;
      const pause = Math.min(
        Math.max(latest.poll_after_s * 1000, MIN_POLL_MS),
        remaining,
      );
      await context.io.sleep(pause, controller.signal);
      if (interrupted) break;
      const callId = latest.call_id;
      const asked = await asTeamApi<CallResult>(context, {
        method: "GET",
        path: `/v1/calls/${encodeURIComponent(callId)}`,
        query: { include: "next_step" },
      });
      if (asked.kind === "outcome") return asked.outcome;
      if (asked.kind === "unreachable")
        return failure(
          EXIT.retry,
          "unreachable",
          "The server cannot be reached. The call continues; read it again with `duang calls get`.",
          {
            call_id: latest.call_id,
          },
        );
      if (asked.kind === "unexpected") return unexpected(asked.status);
      if (asked.kind === "error") return apiRefusal(asked.status, asked.error);
      latest = asked.value;
    }
    if (interrupted && latest.state === "pending") {
      return failure(
        EXIT.interrupted,
        "interrupted",
        `Interrupted while waiting. The call continues; read it again with \`duang calls get ${latest.call_id}\`.`,
        { call_id: latest.call_id },
      );
    }
    return callOutcome(latest, context.style, nextCursorBase);
  } finally {
    spinner.stop();
    offInt?.();
    offTerm?.();
    controller.abort();
  }
}

/** What an option says, or the standard input for `-`, or a file for `@file`. */
async function textOf(
  context: Context,
  said: string,
  option: string,
): Promise<string> {
  let raw: string;
  if (said === "-") {
    raw = await context.io.readText({ stdin: true });
  } else if (!said.startsWith("@")) {
    raw = said;
  } else {
    try {
      raw = await context.io.readText({ file: said.slice(1) });
    } catch {
      throw new UsageError(
        `${said.slice(1)}, given to ${option}, could not be read`,
      );
    }
  }
  // Strip a leading UTF-8 BOM (common in PowerShell files and pipes on Windows).
  return raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
}

async function inputOf(
  context: Context,
  said: string | undefined,
): Promise<Json> {
  if (said === undefined) return {};
  const text = await textOf(context, said, "--input");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UsageError("--input is not JSON");
  }
  const input = object(parsed);
  if (input === undefined) throw new UsageError("--input is a JSON object");
  return input;
}

/**
 * A request given whole, as a result's `next_page` is: what the provider answered becomes the
 * next request without being written into a command, so nothing in it needs quoting.
 */
async function wholeRequest(context: Context, said: string): Promise<Json> {
  const text = await textOf(context, said, "--request");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UsageError("--request is not JSON");
  }
  // `--jq .next_page` of a last page writes null.
  if (parsed === null)
    throw new UsageError("--request is null: there is no next page");
  const request = object(parsed);
  if (
    request === undefined ||
    typeof request.url !== "string" ||
    !request.url.startsWith("https://")
  )
    throw new UsageError(
      "--request is a JSON object with an https `url`, and `method`, `headers` and `body` when it has them",
    );
  if (
    Object.keys(request).some(
      (key) =>
        !["method", "url", "query", "headers", "body", "body_base64"].includes(
          key,
        ),
    )
  )
    throw new UsageError(
      "--request accepts only method, url, query, headers, body and body_base64",
    );
  if (request.method !== undefined && typeof request.method !== "string")
    throw new UsageError("--request method must be a string");
  const method =
    typeof request.method === "string"
      ? request.method.toUpperCase()
      : request.body === undefined && request.body_base64 === undefined
        ? "GET"
        : "POST";
  if (!isHttpMethod(method))
    throw new UsageError(
      `--request method must be one of: ${HTTP_METHODS.join(", ")}`,
    );
  if (request.body !== undefined && request.body_base64 !== undefined)
    throw new UsageError("--request cannot have both `body` and `body_base64`");
  if (
    request.body_base64 !== undefined &&
    typeof request.body_base64 !== "string"
  )
    throw new UsageError("--request `body_base64` must be a base64 string");
  if (request.query !== undefined && object(request.query) === undefined)
    throw new UsageError("--request `query` must be a JSON object");
  const query = object(request.query);
  if (request.headers !== undefined && object(request.headers) === undefined)
    throw new UsageError("--request `headers` must be a JSON object");
  const headers = object(request.headers);
  return {
    method,
    url: request.url,
    ...(query === undefined || Object.keys(query).length === 0
      ? {}
      : { query }),
    ...(headers === undefined || Object.keys(headers).length === 0
      ? {}
      : { headers }),
    ...(request.body === undefined ? {} : { body: request.body }),
    ...(request.body_base64 === undefined
      ? {}
      : { body_base64: request.body_base64 }),
  };
}

interface CallOptions {
  readonly input?: string;
  readonly field?: readonly string[];
  readonly jsonField?: readonly string[];
  readonly provider?: string;
  readonly fallback?: boolean;
  readonly allowIgnoredFilters?: string;
  readonly cursor?: string;
  readonly account?: string;
  readonly maxCost?: string;
  readonly idempotencyKey?: string;
  readonly metadata?: string;
  readonly include?: string;
  readonly method?: string;
  readonly header?: readonly string[];
  readonly data?: string;
  readonly request?: string;
  readonly wait?: string | boolean;
  readonly dryRun?: boolean;
  readonly output?: string;
  readonly raw?: boolean;
}

/** What a person who gives a capability's input some other way is told. */
const INPUT_HINT =
  "Pass the input with -f key=value, -F key=json, or --input '<json>'.";

function givenOf(
  cmd: CommanderCommand,
  opts: CallOptions,
  entries: readonly (readonly [keyof CallOptions, string])[],
): string | undefined {
  for (const [prop, flagName] of entries) {
    if (prop === "fallback") {
      if (cmd.getOptionValueSource("fallback") === "cli") return flagName;
    } else if (prop === "header" || prop === "field" || prop === "jsonField") {
      const arr = opts[prop];
      if (Array.isArray(arr) && arr.length > 0) return flagName;
    } else if (opts[prop] !== undefined) {
      return flagName;
    }
  }
  return undefined;
}

const CAPABILITY_ROUTING_ONLY: readonly (readonly [
  keyof CallOptions,
  string,
])[] = [
  ["provider", "provider"],
  ["fallback", "no-fallback"],
  ["allowIgnoredFilters", "allow-ignored-filters"],
  ["cursor", "cursor"],
  ["include", "include"],
];

const CAPABILITY_ONLY: readonly (readonly [keyof CallOptions, string])[] = [
  ["field", "field"],
  ["jsonField", "json-field"],
  ...CAPABILITY_ROUTING_ONLY,
];

function fieldsToInput(
  fields: readonly string[] | undefined,
  jsonFields: readonly string[] | undefined,
): Json {
  const result: Json = {};
  for (const pair of fields ?? []) {
    const eq = pair.indexOf("=");
    const key = eq === -1 ? "" : pair.slice(0, eq).trim();
    if (key === "")
      throw new UsageError(`--field must be key=value, not “${pair}”`);
    result[key] = pair.slice(eq + 1);
  }
  for (const pair of jsonFields ?? []) {
    const eq = pair.indexOf("=");
    const key = eq === -1 ? "" : pair.slice(0, eq).trim();
    if (key === "")
      throw new UsageError(`--json-field must be key=json, not “${pair}”`);
    const raw = pair.slice(eq + 1);
    try {
      result[key] = JSON.parse(raw);
    } catch {
      throw new UsageError(
        `--json-field ${key}=... must be valid JSON (use -f ${key}=... for plain strings)`,
      );
    }
  }
  return result;
}
const NATIVE_ONLY: readonly (readonly [keyof CallOptions, string])[] = [
  ["method", "method"],
  ["header", "header"],
  ["data", "data"],
  ["account", "account"],
];

/**
 * The request as the provider documents it. As with curl, it is a GET unless it has a body, which
 * makes it a POST, or -X says otherwise.
 */
async function nativeRequest(
  context: Context,
  opts: CallOptions,
  url: string,
): Promise<Json> {
  const headers: Record<string, string> = {};
  for (const line of opts.header ?? []) {
    const colon = line.indexOf(":");
    const name = colon === -1 ? "" : line.slice(0, colon).trim();
    if (name === "")
      throw new UsageError(`--header is "Name: value", not “${line}”`);
    if (
      Object.keys(headers).some(
        (had) => had.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new UsageError(`The header ${name} is given twice`);
    headers[name] = line.slice(colon + 1).trim();
  }
  let body: unknown;
  if (opts.data !== undefined) {
    const text = await textOf(context, opts.data, "--data");
    try {
      body = JSON.parse(text);
    } catch {
      throw new UsageError(
        "--data is JSON; to send text as it is, give it as a JSON string",
      );
    }
  }
  const method = (
    opts.method ?? (opts.data === undefined ? "GET" : "POST")
  ).toUpperCase();
  if (!isHttpMethod(method))
    throw new UsageError(`--method must be one of: ${HTTP_METHODS.join(", ")}`);
  return {
    method,
    url,
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
    ...(opts.data === undefined ? {} : { body }),
  };
}

async function operationCallTarget(
  context: Context,
  cmd: CommanderCommand,
  opts: CallOptions,
  rawId: string,
): Promise<
  | { readonly kind: "ok"; readonly body: Json }
  | { readonly kind: "outcome"; readonly outcome: Outcome }
> {
  const misplaced = givenOf(cmd, opts, CAPABILITY_ROUTING_ONLY);
  if (misplaced !== undefined)
    throw new UsageError(`--${misplaced} is only for a capability`);
  const parsed = parseInspectTarget(rawId);
  const id = parsed.id;
  if (!OPERATION_ID_PATTERN.test(id))
    throw new UsageError(
      `Invalid operation id "${rawId}". Use an operation address like \`api.hunter.io/v2/email-finder\` or an https:// URL.`,
    );
  const flagMethod = opts.method?.trim().toUpperCase();
  if (flagMethod !== undefined && !isHttpMethod(flagMethod))
    throw new UsageError(`--method must be one of: ${HTTP_METHODS.join(", ")}`);
  if (
    parsed.method !== undefined &&
    flagMethod !== undefined &&
    parsed.method !== flagMethod
  )
    throw new UsageError(
      `Conflicting methods: "${parsed.method}" in the operation id and --method ${flagMethod}`,
    );
  const hasFields =
    (opts.field?.length ?? 0) > 0 || (opts.jsonField?.length ?? 0) > 0;
  if (opts.input !== undefined && hasFields)
    throw new UsageError(
      "--input cannot be used with -f/--field or -F/--json-field",
    );
  if (opts.data !== undefined && opts.input !== undefined)
    throw new UsageError("--data cannot be used with --input");
  const fieldMap: Json = hasFields
    ? fieldsToInput(opts.field, opts.jsonField)
    : opts.input !== undefined
      ? await inputOf(context, opts.input)
      : {};
  const asked = await asTeamApi<InspectResult>(context, {
    method: "GET",
    path: "/v1/inspect",
    query: { id },
  });
  if (asked.kind === "outcome") return asked;
  if (asked.kind === "unreachable")
    return {
      kind: "outcome",
      outcome: unreachable(new NetworkFailure("The server cannot be reached")),
    };
  if (asked.kind === "unexpected")
    return { kind: "outcome", outcome: unexpected(asked.status) };
  if (asked.kind === "error")
    return {
      kind: "outcome",
      outcome: apiRefusal(asked.status, asked.error),
    };
  const inspected = asked.value as unknown as Json;
  if (inspected.object !== "operation")
    throw new UsageError(`${id} is not an operation`);
  const methods = listOf(inspected.methods);
  const wantedMethod = flagMethod ?? parsed.method;
  let chosen: Json | undefined;
  if (wantedMethod !== undefined) {
    chosen = methods.find(
      (one) => String(one.method).toUpperCase() === wantedMethod,
    );
    if (chosen === undefined) {
      const available = methods.map((one) => String(one.method)).join(", ");
      throw new UsageError(
        `Method ${wantedMethod} is not on ${id} (available: ${available}).`,
      );
    }
  } else if (methods.length === 1) {
    chosen = methods[0];
  } else {
    const choices = methods
      .map((one) => `-X ${String(one.method)}`)
      .join(" or ");
    throw new UsageError(`Multiple methods on ${id}: pass ${choices}`);
  }
  if (chosen === undefined)
    throw new UsageError(`${id} has no callable method`);
  const methodName = String(chosen.method).toUpperCase();
  const inputSchema = object(chosen.input_schema);
  const defs = object(inputSchema?.$defs);
  const topProps = object(inputSchema?.properties);
  const pathSchema = resolveSchemaRef(topProps?.path, defs);
  const querySchema = resolveSchemaRef(topProps?.query, defs);
  const headersSchema = resolveSchemaRef(topProps?.headers, defs);
  const bodySchema = resolveSchemaRef(topProps?.body, defs);
  const pathPropNames = new Set(
    Object.keys(object(pathSchema?.properties) ?? {}),
  );
  const queryPropNames = new Set(
    Object.keys(object(querySchema?.properties) ?? {}),
  );
  const headerPropNames = new Set(
    Object.keys(object(headersSchema?.properties) ?? {}),
  );
  const bodyProps = object(bodySchema?.properties);
  const bodyPropNames = new Set(Object.keys(bodyProps ?? {}));
  const bodyRequired = new Set(
    Array.isArray(bodySchema?.required) ? bodySchema.required.map(String) : [],
  );

  // Build base URL, stripping only virtual GraphQL/JSON-RPC :selector suffixes while preserving
  // real REST custom-method paths such as `googleads.../customers:listAccessibleCustomers`.
  const urlInfo = resolveOperationUrlTemplate(id, chosen);
  const remaining: Record<string, unknown> = { ...fieldMap };
  const resolvedPathUrl = urlInfo.urlTemplate.replace(
    /\{([^}]+)\}/g,
    (_full, name: string) => {
      if (!(name in remaining) || remaining[name] === undefined)
        throw new UsageError(
          `Missing required path parameter "${name}" for ${id} (pass -f ${name}=...)`,
        );
      const val = remaining[name];
      // Keep the field when the request body also requires a property of the same name.
      if (!bodyRequired.has(name)) delete remaining[name];
      return encodeURIComponent(String(val));
    },
  );
  const url = `https://${resolvedPathUrl}`;

  const headers: Record<string, string> = {};
  for (const line of opts.header ?? []) {
    const colon = line.indexOf(":");
    const name = colon === -1 ? "" : line.slice(0, colon).trim();
    if (name === "")
      throw new UsageError(`--header is "Name: value", not “${line}”`);
    if (
      Object.keys(headers).some(
        (had) => had.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new UsageError(`The header ${name} is given twice`);
    headers[name] = line.slice(colon + 1).trim();
  }
  let explicitBody: unknown;
  if (opts.data !== undefined) {
    const text = await textOf(context, opts.data, "--data");
    try {
      explicitBody = JSON.parse(text);
    } catch {
      throw new UsageError(
        "--data is JSON; to send text as it is, give it as a JSON string",
      );
    }
  }

  const query: Record<string, unknown> = {};
  const bodyObj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(remaining)) {
    if (pathPropNames.has(key) && !bodyRequired.has(key)) continue;
    if (headerPropNames.has(key)) {
      if (
        !Object.keys(headers).some(
          (had) => had.toLowerCase() === key.toLowerCase(),
        )
      )
        headers[key] = String(value);
    } else if (queryPropNames.has(key)) {
      query[key] = value;
    } else if (bodyPropNames.has(key)) {
      if (opts.data !== undefined)
        throw new UsageError(
          `--data already supplies the body. Put "${key}" inside --data or use only -f/-F for body fields.`,
        );
      bodyObj[key] = value;
    } else if (bodySchema !== undefined && opts.data === undefined) {
      bodyObj[key] = value;
    } else {
      query[key] = value;
    }
  }
  if (opts.data === undefined && bodyProps !== undefined) {
    for (const [key, rawDef] of Object.entries(bodyProps)) {
      const def = resolveSchemaRef(rawDef, defs);
      if (def?.const !== undefined && !(key in bodyObj)) {
        bodyObj[key] = def.const;
      }
    }
    // JSON-RPC operations require a protocol envelope `id` alongside `jsonrpc` and `method`.
    if (
      bodyObj.jsonrpc === "2.0" &&
      bodyRequired.has("id") &&
      !("id" in bodyObj)
    ) {
      bodyObj.id = 1;
    }
    // GraphQL selector operations carry their canonical query document in examples[0].
    if (urlInfo.isGraphqlSelector && !("query" in bodyObj)) {
      const defaultQuery = exampleGraphqlQuery(chosen);
      if (defaultQuery !== undefined) {
        bodyObj.query = defaultQuery;
      }
    }
  }

  const finalBody =
    opts.data !== undefined
      ? explicitBody
      : Object.keys(bodyObj).length > 0
        ? bodyObj
        : undefined;
  return {
    kind: "ok",
    body: {
      request: {
        method: methodName,
        url,
        ...(Object.keys(query).length === 0 ? {} : { query }),
        ...(Object.keys(headers).length === 0 ? {} : { headers }),
        ...(finalBody === undefined ? {} : { body: finalBody }),
      },
      ...(opts.account === undefined ? {} : { account: opts.account }),
      include: ["next_step"],
    },
  };
}

async function targetOf(
  context: Context,
  cmd: CommanderCommand,
  opts: CallOptions,
  positionals: readonly string[],
  jsonFlag: boolean,
): Promise<
  | { readonly kind: "ok"; readonly body: Json }
  | { readonly kind: "outcome"; readonly outcome: Outcome }
> {
  if (opts.account === "") throw new UsageError("--account cannot be empty");
  if (opts.cursor === "") throw new UsageError("--cursor cannot be empty");
  if (opts.request !== undefined) {
    if (positionals.length > 0)
      throw new UsageError(
        "--request is the whole request: give no address or capability with it",
      );
    const misplaced = givenOf(cmd, opts, [
      ...CAPABILITY_ONLY,
      ["input", "input"],
      ["method", "method"],
      ["header", "header"],
      ["data", "data"],
    ]);
    if (misplaced !== undefined)
      throw new UsageError(`--${misplaced} is not for --request`);
    return {
      kind: "ok",
      body: {
        request: await wholeRequest(context, opts.request),
        ...(opts.account === undefined ? {} : { account: opts.account }),
        include: ["next_step"],
      },
    };
  }
  if (positionals.length === 0)
    throw new UsageError(
      "call needs what to call: a capability (people.email.find), a provider's address (https://…), or --request",
    );
  if (positionals.length > 1)
    throw new UsageError(
      `call takes one argument, the capability or the address to call. ${INPUT_HINT}${
        jsonFlag
          ? " --json takes no value: it only writes the answer as JSON."
          : ""
      }`,
    );
  const id = positionals[0] as string;
  if (id.startsWith("https://")) {
    const misplaced = givenOf(cmd, opts, [
      ...CAPABILITY_ONLY,
      ["input", "input"],
    ]);
    if (misplaced !== undefined) {
      if (
        misplaced === "field" ||
        misplaced === "json-field" ||
        misplaced === "input"
      ) {
        const opId = normalizeInspectId(id);
        throw new UsageError(
          `--${misplaced} is for capabilities and operation ids, not https:// URLs. Drop "https://" to call by operation id (e.g. duang call ${shellWord(opId)} -f ...), or pass query parameters in the URL / JSON body with -d.`,
        );
      }
      throw new UsageError(`--${misplaced} is not for a request`);
    }
    return {
      kind: "ok",
      body: {
        request: await nativeRequest(context, opts, id),
        ...(opts.account === undefined ? {} : { account: opts.account }),
        include: ["next_step"],
      },
    };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(id))
    throw new UsageError(`Native requests must use https:// (got ${id}).`);
  if (id.includes("/")) {
    // A URL missing https:// (carries ?query or #fragment) still points at the https:// form.
    if (id.includes("?") || id.includes("#")) {
      const inspectTarget = normalizeInspectId(id);
      throw new UsageError(
        `${id} is an operation, which is called by its request: duang call ${shellQuoted(`https://${id}`)}, with -X METHOD, -H and -d as duang inspect ${shellWord(inspectTarget)} shows it`,
      );
    }
    return operationCallTarget(context, cmd, opts, id);
  }
  const native = givenOf(cmd, opts, NATIVE_ONLY);
  if (native !== undefined)
    throw new UsageError(`--${native} is only for a request to an address`);
  if (!id.includes("."))
    throw new UsageError(
      `${id} is a provider, which is not called directly: run \`duang discover --provider ${id}\` to see its operations`,
    );
  const hasFields =
    (opts.field?.length ?? 0) > 0 || (opts.jsonField?.length ?? 0) > 0;
  if (opts.input !== undefined && hasFields)
    throw new UsageError(
      "--input cannot be used with -f/--field or -F/--json-field",
    );
  const input = hasFields
    ? fieldsToInput(opts.field, opts.jsonField)
    : await inputOf(context, opts.input);
  const providers = list(opts.provider)?.map((one) => one.toLowerCase());
  const ignored = list(opts.allowIgnoredFilters);
  const noFallback = cmd.getOptionValueSource("fallback") === "cli";
  const routing =
    providers === undefined && ignored === undefined && !noFallback
      ? undefined
      : {
          ...(providers === undefined ? {} : { providers }),
          ...(noFallback ? { fallback: false } : {}),
          ...(ignored === undefined ? {} : { allow_ignored_filters: ignored }),
        };
  const included = list(opts.include) ?? [];
  if (included.some((one) => one !== "data"))
    throw new UsageError("--include takes `data`");
  return {
    kind: "ok",
    body: {
      capability: id,
      input,
      ...(routing === undefined ? {} : { routing }),
      ...(opts.cursor === undefined ? {} : { cursor: opts.cursor }),
      include: [...included, "next_step"],
    },
  };
}

/** The team's calls, one to a line: its id, when, how it ended, what it cost, and what it called. */
function callRows(
  calls: readonly Json[],
  style: Style = PLAIN_STYLE,
): string[] {
  return columns(
    calls.map((call) => {
      const request = object(call.request);
      const provider = callProviderOf(call);
      const called =
        typeof call.capability === "string"
          ? call.capability
          : request === undefined
            ? ""
            : `${request.method} ${request.url}`;
      const calledLabel =
        provider === undefined
          ? called
          : called === ""
            ? style.dim(`via ${provider}`)
            : `${called}  ${style.dim(`via ${provider}`)}`;
      const at =
        typeof call.created_at === "string"
          ? call.created_at.replace(/\.\d+Z$/, "Z")
          : "";
      const charged = object(call.cost)?.charged_usd;
      const state = String(call.state);
      return [
        `${style.cyan(String(call.call_id))}  ${style.dim(at)}  ${padVisible(styleState(state, style), 17)}  ${charged === undefined ? "" : style.green(`$${charged}`)}`,
        calledLabel,
      ];
    }),
    "",
  );
}

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

export const dataCommands: CommandRegistrar = {
  register(program, { execute, setMeta }) {
    const discover = program
      .command("discover")
      .helpGroup("Core Commands:")
      .usage("[options] [topic|provider] [group]")
      .argument(
        "[target]",
        "A topic, such as seo, or a provider, such as github",
      )
      .argument("[group]", "A group of the provider's operations")
      .description(
        "See what duang offers by topic: data to ask for (capabilities), and the providers and apps behind it",
      )
      .option(
        "--topic <topic>",
        "List the capabilities and providers in a topic",
      )
      .option("--provider <name>", "Show a provider's groups or operations")
      .option("--group <group>", "List the operations in a provider's group")
      .option("--limit <n>", "Max operations per page (1-200)")
      .option("--cursor <cursor>", "Pagination cursor from `next`")
      .action(
        async (
          targetArg: string | undefined,
          groupArg: string | undefined,
          opts: {
            readonly topic?: string;
            readonly provider?: string;
            readonly group?: string;
            readonly limit?: string;
            readonly cursor?: string;
          },
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            if (
              targetArg !== undefined &&
              (opts.topic !== undefined || opts.provider !== undefined)
            ) {
              throw new UsageError(
                "Pass either a positional <topic|provider> or --topic/--provider, not both",
              );
            }
            if (groupArg !== undefined && opts.group !== undefined) {
              throw new UsageError(
                "Pass either a positional <group> or --group, not both",
              );
            }
            const group = groupArg ?? opts.group;
            const topic = opts.topic?.trim().toLowerCase();
            let provider = opts.provider?.trim().toLowerCase();
            const normalizedTarget =
              targetArg === undefined
                ? undefined
                : targetArg.includes("/")
                  ? targetArg.trim()
                  : targetArg.trim().toLowerCase();
            // A name alone is a topic or a provider, which only the server knows. It is asked for as a
            // topic first, which the server refuses before it reads anything when it is not one.
            let either: string | undefined;
            if (normalizedTarget !== undefined) {
              if (
                group !== undefined ||
                opts.limit !== undefined ||
                opts.cursor !== undefined
              ) {
                provider = normalizedTarget;
              } else if (PROVIDER_ID_PATTERN.test(normalizedTarget)) {
                either = normalizedTarget;
              } else if (INSPECT_ID_PATTERN.test(normalizedTarget)) {
                throw new UsageError(
                  `"${targetArg}" looks like a capability or operation id. Run \`duang inspect ${normalizedTarget}\` instead.`,
                );
              } else {
                throw new UsageError(
                  `"${targetArg}" is not the name of a topic or a provider. Run \`duang discover\` to list the topics.`,
                );
              }
            }
            if (provider !== undefined) {
              provider = validateProviderName(provider);
            }
            if (topic !== undefined && provider !== undefined)
              throw new UsageError(
                "--topic and --provider cannot be used together",
              );
            if (group !== undefined && provider === undefined)
              throw new UsageError("--group requires --provider");
            const limit = integer(opts.limit, "limit", 1, 200);
            if (opts.cursor !== undefined && provider === undefined)
              throw new UsageError(
                "--cursor goes with the --provider (and --group) of the page it came from",
              );
            const discoverWith = (query: {
              readonly topic?: string | undefined;
              readonly provider?: string | undefined;
            }) =>
              asTeamApi<DiscoverResult>(context, {
                method: "GET",
                path: "/v1/discover",
                query: {
                  ...query,
                  group,
                  limit,
                  cursor: opts.cursor,
                },
              });
            let asked =
              either === undefined
                ? await discoverWith({ topic, provider })
                : await discoverWith({ topic: either });
            if (
              either !== undefined &&
              asked.kind === "error" &&
              asked.status === 422
            )
              asked = await discoverWith({ provider: either });
            if (asked.kind === "outcome") return asked.outcome;
            if (asked.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (asked.kind === "unexpected") return unexpected(asked.status);
            // A name given alone was asked as a topic and then as a provider: when neither knows it,
            // that is what is said, not the "id" that the lookup of one provider would say.
            if (
              either !== undefined &&
              asked.kind === "error" &&
              asked.status === 404
            ) {
              const close = object(asked.error)?.did_you_mean;
              const suggestions = Array.isArray(close)
                ? close.filter(
                    (item): item is string => typeof item === "string",
                  )
                : [];
              return failure(
                EXIT.usage,
                "not_found",
                `"${either}" is not the name of a topic or a provider.${suggestions.length > 0 ? ` Did you mean: ${suggestions.join(", ")}?` : ""} Run \`duang discover\` to list the topics.`,
                suggestions.length > 0 ? { did_you_mean: suggestions } : {},
              );
            }
            if (asked.kind === "error" && asked.status === 404) {
              const close = object(asked.error)?.did_you_mean;
              const suggestions = Array.isArray(close)
                ? close.filter(
                    (item): item is string => typeof item === "string",
                  )
                : [];
              const hint =
                suggestions.length > 0
                  ? ` Did you mean: ${suggestions.join(", ")}?`
                  : "";
              const message =
                group !== undefined && provider !== undefined
                  ? `No such group "${group}" on ${provider}.${hint}`
                  : provider !== undefined
                    ? `No such provider "${provider}".${hint}`
                    : `There is nothing with that id.${hint}`;
              return failure(
                EXIT.failed,
                "not_found",
                message,
                suggestions.length > 0 ? { did_you_mean: suggestions } : {},
              );
            }
            if (asked.kind === "error")
              return apiRefusal(asked.status, asked.error);
            return {
              exit: EXIT.ok,
              value: asked.value,
              text: discoverText(asked.value, context.style, limit),
            };
          });
        },
      );
    setMeta(discover, {
      unknownOptionHint: (rawMessage) =>
        /'(?:-q|--(?:query|search|keyword|filter|find))'/.test(rawMessage)
          ? "discover has no keyword search: run `duang discover` to list the topics, then `duang discover <topic>`."
          : "Run `duang discover --help` to see available options.",
      examples: [
        "duang discover",
        "duang discover gtm",
        "duang discover github",
        'duang discover github "Pull requests"',
      ],
    });

    const inspect = program
      .command("inspect <id>")
      .helpGroup("Core Commands:")
      .description(
        "Show what a capability or operation needs and returns, its price, and a command to run",
      )
      .option(
        "-X, --method <method>",
        "Filter an operation to one HTTP method (e.g. GET, POST)",
      )
      .action(
        async (
          rawId: string,
          opts: { readonly method?: string },
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            const parsed = parseInspectTarget(rawId);
            const id = parsed.id;
            const flagMethod = opts.method?.trim().toUpperCase();
            if (flagMethod !== undefined && !isHttpMethod(flagMethod))
              throw new UsageError(
                `--method must be one of: ${HTTP_METHODS.join(", ")}`,
              );
            if (
              parsed.method !== undefined &&
              flagMethod !== undefined &&
              parsed.method !== flagMethod
            )
              throw new UsageError(
                `Conflicting methods: "${parsed.method}" in the id and --method ${flagMethod}`,
              );
            const filterMethod = flagMethod ?? parsed.method;
            if (!INSPECT_ID_PATTERN.test(id)) {
              if (PROVIDER_ID_PATTERN.test(id))
                throw new UsageError(
                  `${id} looks like a provider name, not a capability or operation id. Run \`duang discover --provider ${id}\` instead.`,
                );
              throw new UsageError(
                `Invalid id "${rawId}". An id is a capability (\`people.email.find\`) or an operation address (\`api.hunter.io/v2/email-finder\`). For a provider, run \`duang discover <name>\`.`,
              );
            }
            const asked = await asTeamApi<InspectResult>(context, {
              method: "GET",
              path: "/v1/inspect",
              query: { id },
            });
            if (asked.kind === "outcome") return asked.outcome;
            if (asked.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (asked.kind === "unexpected") return unexpected(asked.status);
            if (asked.kind === "error")
              return apiRefusal(asked.status, asked.error);
            let shown: InspectResult = asked.value;
            if (filterMethod !== undefined) {
              const raw = asked.value as unknown as Json;
              if (raw.object !== "operation")
                throw new UsageError(
                  "--method is only for an operation, not a capability",
                );
              const methods = listOf(raw.methods);
              const matched = methods.filter(
                (one) => String(one.method).toUpperCase() === filterMethod,
              );
              if (methods.length > 0 && matched.length === 0) {
                const available = methods
                  .map((one) => String(one.method))
                  .join(", ");
                throw new UsageError(
                  `Method ${filterMethod} is not on ${id} (available: ${available}).`,
                );
              }
              shown = { ...raw, methods: matched } as unknown as InspectResult;
            }
            return {
              exit: EXIT.ok,
              value: shown,
              text: inspectText(shown, context.style),
            };
          });
        },
      );
    setMeta(inspect, {
      missingArgumentHint:
        "inspect requires an id (e.g. `duang inspect people.email.find` or `duang inspect api.hunter.io/v2/email-finder`).",
      examples: [
        "duang inspect people.email.find",
        "duang inspect api.hunter.io/v2/email-finder",
        "duang inspect api.github.com/repos/{owner}/{repo}/issues -X POST",
      ],
    });

    const call = program
      .command("call")
      .helpGroup("Core Commands:")
      .usage("[options] <capability|operation|url>")
      .argument("[target]")
      .allowExcessArguments(true)
      .description(
        "Call a capability or operation by its id, or send a request to a provider's API by its URL",
      )
      .option(
        "-f, --field <key=value>",
        "A field of the capability's input, as text (repeatable)",
        collect,
      )
      .option(
        "-F, --json-field <key=json>",
        "A field that is a number, boolean, list or object, as JSON (repeatable)",
        collect,
      )
      .option("--input <json|@file|->", "Capability input JSON object")
      .option("--provider <a,b>", "Providers to try for a capability, in order")
      .option("--no-fallback", "Stop if the first provider fails")
      .option(
        "--allow-ignored-filters <a,b>",
        "Capability filters a provider may ignore",
      )
      .option(
        "--cursor <cursor>",
        "The page after a result: its `next_cursor`, with the same capability and input",
      )
      .option("--account <id>", "Team account id for a provider request")
      .option("--max-cost <usd>", "Maximum pre-call hold in USD")
      .option(
        "--idempotency-key <key>",
        "Deduplicate retries (required on writes)",
      )
      .option("--metadata <json>", "Up to 5 string key-value pairs as JSON")
      .option("--include <data>", "Include raw provider `data` in output")
      .option(
        "-X, --method <method>",
        "HTTP method (default: GET, or POST with -d)",
      )
      .option(
        "-H, --header <Name: value>",
        "Request header (repeatable)",
        collect,
      )
      .option("-d, --data <json|@file|->", "Request JSON body")
      .option(
        "--request <json|@file|->",
        "Whole request JSON (e.g. from .next_page)",
      )
      .option(
        "--wait <seconds>",
        "Max seconds to wait for pending calls (default: 60; 0 returns immediately)",
      )
      .option(
        "--no-wait",
        "Return immediately without waiting for pending calls",
      )
      .option(
        "--dry-run",
        "Validate input, routing, account access, and estimated max cost without executing",
      )
      .option(
        "-o, --output <file>",
        "Write the response payload to a file and print a compact summary",
      )
      .option(
        "--raw",
        "Write only the response payload to stdout without status headers (for piping)",
      );
    // Commander keeps only the last value, which can silently drop a refund amount.
    for (const name of ["data", "input", "request"]) {
      let seen = false;
      call.on(`option:${name}`, () => {
        if (seen)
          throw new UsageError(
            `Use --${name} only once. Combine the values in a single JSON document.`,
          );
        seen = true;
      });
    }
    let sawCallWait = false;
    let sawCallNoWait = false;
    call.on("option:wait", () => {
      sawCallWait = true;
    });
    call.on("option:no-wait", () => {
      sawCallNoWait = true;
    });
    call.action(
      async (
        _target: string | undefined,
        opts: CallOptions,
        cmd: CommanderCommand,
      ) => {
        const targets = cmd.args;
        const hadWait = sawCallWait;
        const hadNoWait = sawCallNoWait;
        sawCallWait = false;
        sawCallNoWait = false;
        await execute(cmd, async (context) => {
          if (hadWait && hadNoWait)
            throw new UsageError(
              "--no-wait and --wait cannot be used together",
            );
          const explicitWait =
            typeof opts.wait === "string"
              ? integer(opts.wait, "wait", 0, 86_400)
              : undefined;
          const noWait = opts.wait === false || explicitWait === 0;
          const waitSeconds = explicitWait ?? DEFAULT_WAIT_S;
          let metadataObject: Json | undefined;
          if (opts.metadata !== undefined) {
            try {
              metadataObject = object(JSON.parse(opts.metadata));
            } catch {
              metadataObject = undefined;
            }
            if (metadataObject === undefined || !isMetadata(metadataObject))
              throw new UsageError(
                "--metadata must be a JSON object with up to 5 pairs: keys matching [a-z0-9_]{1,32} and string values up to 128 characters",
              );
          }
          if (opts.maxCost !== undefined && !USD_PATTERN.test(opts.maxCost))
            throw new UsageError(
              "--max-cost must be a non-negative USD amount with up to 6 decimal places (e.g. 0.05)",
            );
          if (opts.idempotencyKey === "")
            throw new UsageError("--idempotency-key cannot be empty");
          if (opts.output === "")
            throw new UsageError("--output cannot be empty");
          if (
            opts.output !== undefined &&
            opts.dryRun !== true &&
            context.io.checkWritable !== undefined
          ) {
            try {
              await context.io.checkWritable(opts.output);
            } catch (error) {
              const reason =
                error instanceof Error ? error.message : String(error);
              throw new UsageError(
                `Cannot write to --output "${opts.output}": ${reason}`,
              );
            }
          }
          const globals = cmd.optsWithGlobals<{
            readonly json?: boolean;
            readonly jq?: string;
          }>();
          if (
            opts.raw === true &&
            (globals.json === true || globals.jq !== undefined)
          )
            throw new UsageError("--raw cannot be used with --json or --jq");
          if (opts.raw === true && opts.dryRun === true)
            throw new UsageError("--raw cannot be used with --dry-run");
          const resolved = await targetOf(
            context,
            cmd,
            opts,
            targets,
            globals.json === true,
          );
          if (resolved.kind === "outcome") return resolved.outcome;
          const payload = {
            ...resolved.body,
            ...(opts.maxCost === undefined
              ? {}
              : { max_cost_usd: opts.maxCost }),
            ...(opts.idempotencyKey === undefined
              ? {}
              : { idempotency_key: opts.idempotencyKey }),
            ...(noWait
              ? { wait_s: 0 }
              : explicitWait !== undefined
                ? { wait_s: Math.min(45, explicitWait) }
                : {}),
            ...(metadataObject === undefined
              ? {}
              : { metadata: metadataObject }),
          };
          const started = context.io.now();
          if (opts.dryRun === true) {
            const checked = await asTeamApi<DryRunResult>(context, {
              method: "POST",
              path: "/v1/calls/dry-run",
              body: payload,
            });
            if (checked.kind === "outcome") return checked.outcome;
            if (checked.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (checked.kind === "unexpected")
              return unexpected(checked.status);
            const textFields = textFieldsMap(opts.field);
            if (checked.kind === "error") {
              const problem = object(checked.error);
              if (typeof problem?.state === "string")
                return callOutcome(
                  checked.error as CallProblem,
                  context.style,
                  undefined,
                  textFields,
                  undefined,
                  true,
                );
              return apiRefusal(checked.status, checked.error);
            }
            return {
              exit: EXIT.ok,
              value: checked.value,
              text: dryRunText(checked.value, context.style),
            };
          }
          const asked = await asTeamApi<CallResult>(context, {
            method: "POST",
            path: "/v1/calls",
            body: payload,
          });
          if (asked.kind === "outcome") return asked.outcome;
          if (asked.kind === "unreachable")
            return opts.idempotencyKey === undefined
              ? failure(
                  EXIT.failed,
                  "outcome_unknown",
                  "The server could not be reached, and the call may have been made. Do not send it again as it was: look at `duang calls list`, and give an --idempotency-key next time.",
                )
              : failure(
                  EXIT.retry,
                  "outcome_unknown",
                  "The server could not be reached, and the call may have been made. Send it again with the same --idempotency-key.",
                );
          if (asked.kind === "unexpected") return unexpected(asked.status);
          const textFields = textFieldsMap(opts.field);
          if (asked.kind === "error") {
            const problem = object(asked.error);
            if (typeof problem?.state === "string")
              return callOutcome(
                asked.error as CallProblem,
                context.style,
                undefined,
                textFields,
              );
            return apiRefusal(asked.status, asked.error);
          }
          const nextCursorBase =
            "capability" in payload && typeof payload.capability === "string"
              ? capabilityNextCursorBase(payload.capability, opts, cmd)
              : undefined;
          const resultOutcome =
            asked.value.state !== "pending" || noWait
              ? {
                  ...callOutcome(asked.value, context.style, nextCursorBase),
                  ...(asked.value.state === "pending" && noWait
                    ? { exit: EXIT.ok }
                    : {}),
                }
              : await waitFor(
                  context,
                  asked.value,
                  started + waitSeconds * 1000,
                  nextCursorBase,
                );
          return finalizeCallOutcome(context, resultOutcome, {
            output: opts.output,
            raw: opts.raw,
            json: globals.json === true,
            jq: globals.jq,
            nextCursorBase,
          });
        });
      },
    );
    setMeta(call, {
      unknownOptionHint: INPUT_HINT,
      examples: [
        "duang call web.search -f query='duang' -F limit=5",
        "duang call people.email.find --input @person.json --provider hunter,findymail",
        "duang call 'https://api.hunter.io/v2/email-finder?domain=reddit.com&full_name=Jane+Doe'",
        'duang call https://google.serper.dev/search -d \'{"q":"duang"}\'',
        "duang call 'https://api.example.com/v1/items' --jq .next_page | duang call --request -",
      ],
    });

    const calls = program
      .command("calls")
      .helpGroup("Core Commands:")
      .description("Inspect and list recent team calls");

    const callsGet = calls
      .command("get")
      .usage("[options] <call_id>")
      .argument("[call_id]")
      .description("Read a call by id (optionally wait if pending)")
      .option(
        "--wait [seconds]",
        "Wait for a pending call to finish (default: 60s)",
      )
      .option(
        "-o, --output <file>",
        "Write the response payload to a file and print a compact summary",
      )
      .option(
        "--raw",
        "Write only the response payload to stdout without status headers (for piping)",
      )
      .action(
        async (
          rawId: string | undefined,
          opts: {
            readonly wait?: string | boolean;
            readonly output?: string;
            readonly raw?: boolean;
          },
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            const globals = cmd.optsWithGlobals<{
              readonly json?: boolean;
              readonly jq?: string;
            }>();
            if (
              opts.raw === true &&
              (globals.json === true || globals.jq !== undefined)
            )
              throw new UsageError("--raw cannot be used with --json or --jq");
            if (opts.output === "")
              throw new UsageError("--output cannot be empty");
            let id = rawId;
            let rawWait = opts.wait;
            // Handle `duang calls get --wait call_123` where Commander binds the positional id
            // to the optional `--wait [seconds]` flag.
            if (
              id === undefined &&
              typeof rawWait === "string" &&
              CALL_ID_PATTERN.test(rawWait)
            ) {
              id = rawWait;
              rawWait = true;
            }
            if (id === undefined)
              throw new UsageError(
                "calls get requires a call id (e.g. `duang calls get call_abc123`).",
              );
            if (!CALL_ID_PATTERN.test(id))
              throw new UsageError("A call's id starts with call_");
            const wait =
              rawWait === true
                ? DEFAULT_WAIT_S
                : rawWait === false
                  ? undefined
                  : integer(rawWait, "wait", 0, 86_400);
            if (
              opts.output !== undefined &&
              context.io.checkWritable !== undefined
            ) {
              try {
                await context.io.checkWritable(opts.output);
              } catch (error) {
                const reason =
                  error instanceof Error ? error.message : String(error);
                throw new UsageError(
                  `Cannot write to --output "${opts.output}": ${reason}`,
                );
              }
            }
            const started = context.io.now();
            const asked = await asTeamApi<CallResult>(context, {
              method: "GET",
              path: `/v1/calls/${encodeURIComponent(id)}`,
              query: { include: "next_step" },
            });
            if (asked.kind === "outcome") return asked.outcome;
            if (asked.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (asked.kind === "unexpected") return unexpected(asked.status);
            if (asked.kind === "error")
              return apiRefusal(asked.status, asked.error);
            const resultOutcome =
              asked.value.state !== "pending" ||
              wait === undefined ||
              wait === 0
                ? {
                    ...callOutcome(asked.value, context.style),
                    exit:
                      asked.value.state === "pending"
                        ? EXIT.ok
                        : exitOfCall(
                            asked.value as unknown as Json & { state: string },
                          ),
                  }
                : await waitFor(context, asked.value, started + wait * 1000);
            return finalizeCallOutcome(context, resultOutcome, {
              output: opts.output,
              raw: opts.raw,
              json: globals.json === true,
              jq: globals.jq,
            });
          });
        },
      );
    setMeta(callsGet, {
      missingArgumentHint:
        "calls get requires a call id (e.g. `duang calls get call_abc123`).",
      examples: [
        "duang calls get call_abc123",
        "duang calls get call_abc123 --wait",
        "duang calls get call_abc123 --wait 30",
      ],
    });

    const callsList = calls
      .command("list")
      .description("List recent team calls, newest first")
      .option("--limit <n>", "Max calls per page (1-100)")
      .option("--cursor <cursor>", "Pagination cursor from `next`")
      .option(
        "--state <state>",
        `Filter by call state (${CALL_STATES.join(", ")})`,
      )
      .option("--capability <id>", "Filter by capability id")
      .option("--provider <name>", "Filter by provider name")
      .action(
        async (
          opts: {
            readonly limit?: string;
            readonly cursor?: string;
            readonly state?: string;
            readonly capability?: string;
            readonly provider?: string;
          },
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            const limit = integer(opts.limit, "limit", 1, 100);
            const rawState = opts.state?.trim().toLowerCase();
            if (
              rawState !== undefined &&
              !(CALL_STATES as readonly string[]).includes(rawState)
            ) {
              throw new UsageError(
                `Invalid --state "${opts.state}". Choose one of: ${CALL_STATES.join(", ")}.`,
              );
            }
            const capability = opts.capability?.trim().toLowerCase();
            if (
              capability !== undefined &&
              !CAPABILITY_ID_PATTERN.test(capability)
            ) {
              throw new UsageError(
                `Invalid --capability "${opts.capability}". Use a capability id such as web.search or crypto.candles.`,
              );
            }
            const provider =
              opts.provider === undefined
                ? undefined
                : validateProviderName(opts.provider);
            const asked = await asTeamApi<CallList>(context, {
              method: "GET",
              path: "/v1/calls",
              query: {
                limit,
                cursor: opts.cursor,
                state: rawState,
                capability,
                provider,
              },
            });
            if (asked.kind === "outcome") return asked.outcome;
            if (asked.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (asked.kind === "unexpected") return unexpected(asked.status);
            if (asked.kind === "error")
              return apiRefusal(asked.status, asked.error);
            const lines = callRows(
              asked.value.calls as unknown as readonly Json[],
              context.style,
            );
            if (asked.value.next !== null) {
              const moreParts = ["duang calls list"];
              if (rawState !== undefined) moreParts.push("--state", rawState);
              if (capability !== undefined)
                moreParts.push("--capability", shellWord(capability));
              if (provider !== undefined)
                moreParts.push("--provider", shellWord(provider));
              if (limit !== undefined) moreParts.push("--limit", String(limit));
              moreParts.push("--cursor", shellQuoted(asked.value.next));
              lines.push(
                `${context.style.dim("More:")} ${context.style.cyan(moreParts.join(" "))}`,
              );
            }
            return {
              exit: EXIT.ok,
              value: asked.value,
              text: lines.length === 0 ? "No calls yet." : lines.join("\n"),
            };
          });
        },
      );
    setMeta(callsList, {
      examples: [
        "duang calls list --limit 5",
        "duang calls list --state failed",
        "duang calls list --provider binance --capability crypto.candles",
      ],
    });

    const listAccounts = async (
      providerArg: string | undefined,
      context: Context,
    ): Promise<Outcome> => {
      const provider =
        providerArg === undefined
          ? undefined
          : validateProviderName(providerArg);
      const asked = await asTeamApi<AccountList>(context, {
        method: "GET",
        path: "/v1/accounts",
        ...(provider === undefined ? {} : { query: { provider } }),
      });
      if (asked.kind === "outcome") return asked.outcome;
      if (asked.kind === "unreachable")
        return unreachable(new NetworkFailure("The server cannot be reached"));
      if (asked.kind === "unexpected") return unexpected(asked.status);
      if (asked.kind === "error") return apiRefusal(asked.status, asked.error);
      const lines = accountRows(asked.value.accounts, "", true, context.style);
      return {
        exit: EXIT.ok,
        value: asked.value,
        text: lines.length === 0 ? "No accounts connected." : lines.join("\n"),
      };
    };

    const accounts = program
      .command("accounts")
      .helpGroup("Account Commands:")
      .description("List connected external team accounts")
      .option("--provider <name>", "Filter accounts by provider")
      .action(
        async (opts: { readonly provider?: string }, cmd: CommanderCommand) => {
          await execute(cmd, (context) => listAccounts(opts.provider, context));
        },
      );
    setMeta(accounts, {
      examples: ["duang accounts", "duang accounts --provider supabase"],
    });

    const accountsList = accounts
      .command("list")
      .description("List connected external team accounts")
      .option("--provider <name>", "Filter accounts by provider")
      .action(
        async (opts: { readonly provider?: string }, cmd: CommanderCommand) => {
          const provider =
            opts.provider ??
            cmd.optsWithGlobals<{
              readonly provider?: string;
            }>().provider;
          await execute(cmd, (context) => listAccounts(provider, context));
        },
      );
    setMeta(accountsList, {
      examples: [
        "duang accounts list",
        "duang accounts list --provider supabase",
      ],
    });

    const accountsConnect = accounts
      .command("connect <provider>")
      .description(
        "Open a link to connect (or repair) an external provider account",
      )
      .option("--no-browser", "Do not open the browser automatically")
      .option("--no-wait", "Print the connect link and exit without waiting")
      .option(
        "--repair <account_id>",
        "Re-authorize an existing account instead of adding a new one",
      )
      .action(
        async (
          rawProvider: string,
          opts: {
            readonly browser?: boolean;
            readonly wait?: boolean;
            readonly repair?: string;
          },
          cmd: CommanderCommand,
        ) => {
          await execute(cmd, async (context) => {
            const provider = validateProviderName(rawProvider);
            const repairId = opts.repair?.trim();
            if (opts.repair !== undefined && repairId === "")
              throw new UsageError("--repair cannot be empty");
            const before = await asTeamApi<AccountList>(context, {
              method: "GET",
              path: "/v1/accounts",
              query: { provider },
            });
            if (before.kind === "outcome") return before.outcome;
            if (before.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (before.kind === "unexpected") return unexpected(before.status);
            if (before.kind === "error")
              return apiRefusal(before.status, before.error);
            const existingActive = new Set(
              before.value.accounts
                .filter((acc) => acc.state === "active")
                .map((acc) => acc.id),
            );

            const opened = await asTeamApi<AccountConnectResponse>(context, {
              method: "POST",
              path: "/v1/accounts/connect",
              body: {
                provider,
                ...(repairId === undefined ? {} : { repairs: repairId }),
              },
            });
            if (opened.kind === "outcome") return opened.outcome;
            if (opened.kind === "unreachable")
              return unreachable(
                new NetworkFailure("The server cannot be reached"),
              );
            if (opened.kind === "unexpected") return unexpected(opened.status);
            if (opened.kind === "error") {
              if (opened.status === 404) {
                const close = object(opened.error)?.did_you_mean;
                const suggestions = Array.isArray(close)
                  ? close.filter(
                      (item): item is string => typeof item === "string",
                    )
                  : [];
                const hint =
                  suggestions.length > 0
                    ? ` Did you mean: ${suggestions.join(", ")}?`
                    : "";
                const message =
                  repairId !== undefined && suggestions.length === 0
                    ? `Account "${repairId}" was not found for ${provider}.`
                    : `No such provider "${provider}".${hint}`;
                return failure(
                  EXIT.failed,
                  "not_found",
                  message,
                  suggestions.length > 0 ? { did_you_mean: suggestions } : {},
                );
              }
              return apiRefusal(opened.status, opened.error);
            }

            const { url, expires_at: expiresAt } = opened.value;
            if (opts.browser !== false && context.human) {
              await context.io.open(url);
            }
            if (opts.wait === false || !context.human) {
              return {
                exit: EXIT.ok,
                value: opened.value,
                text: `Open to connect ${provider}: ${context.style.cyan(url)}\n${context.style.dim(`Expires at ${expiresAt}`)}`,
              };
            }

            if (context.human) {
              context.io.stderr.write(
                `Open to connect ${provider}: ${context.style.cyan(url)}\n`,
              );
            }
            const deadline = Date.parse(expiresAt);
            const spinner = startSpinner(
              context.io,
              context.human,
              context.style,
              `Waiting for ${provider} account connection… (Ctrl+C to stop)`,
            );
            const controller = new AbortController();
            const unsubSig = context.io.onSignal?.("SIGINT", () =>
              controller.abort(),
            );
            const unsubTerm = context.io.onSignal?.("SIGTERM", () =>
              controller.abort(),
            );
            try {
              while (!controller.signal.aborted) {
                const remaining = Number.isFinite(deadline)
                  ? deadline - context.io.now()
                  : 10 * 60 * 1000;
                if (remaining <= 0) break;
                await context.io.sleep(
                  Math.min(2000, remaining),
                  controller.signal,
                );
                if (controller.signal.aborted) break;
                const polled = await asTeamApi<AccountList>(context, {
                  method: "GET",
                  path: "/v1/accounts",
                  query: { provider },
                });
                if (polled.kind !== "ok") continue;
                const matched =
                  repairId !== undefined
                    ? polled.value.accounts.find(
                        (acc) => acc.id === repairId && acc.state === "active",
                      )
                    : polled.value.accounts.find(
                        (acc) =>
                          acc.state === "active" && !existingActive.has(acc.id),
                      );
                if (matched !== undefined) {
                  spinner?.stop();
                  return {
                    exit: EXIT.ok,
                    value: {
                      status: "connected",
                      provider,
                      account: matched,
                    },
                    text: `${context.style.green("Connected")} ${provider} (${matched.id}${matched.name ? `, ${matched.name}` : ""})`,
                  };
                }
              }
            } finally {
              spinner?.stop();
              unsubSig?.();
              unsubTerm?.();
            }
            if (controller.signal.aborted) {
              return failure(
                EXIT.interrupted,
                "interrupted",
                `Stopped waiting. Finish connecting at: ${url}`,
              );
            }
            return failure(
              EXIT.waiting,
              "expired",
              `The connect link for ${provider} expired before an account was connected. Run \`duang accounts connect ${provider}\` to open a new one.`,
            );
          });
        },
      );
    setMeta(accountsConnect, {
      missingArgumentHint:
        "accounts connect requires a provider name (e.g. `duang accounts connect linear`).",
      examples: [
        "duang accounts connect linear",
        "duang accounts connect github --no-wait",
        "duang accounts connect linear --repair conn_abc123",
      ],
    });
  },
};
