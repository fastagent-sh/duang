// Writes the operations of providers/linear from Linear's published GraphQL schema.
//
//   bun providers/linear/generate.ts && bunx biome check --write providers/linear
//
// The schema is the SDL that Linear publishes with its SDK, so this needs no token and sends none.
// Every query and mutation becomes
// an operation, named for its field in kebab case, except those that take or give a credential
// (see REFUSED and what `refusal` finds) and those that are not a team's to call. Each operation
// is a field; its input is the body of a request, a document of the field with its arguments as
// variables, and its example a document of it.
//
// What is generated, and why it is limited:
// - The selection is the type's own scalar fields, the children a person navigates by (NESTED),
//   and, for what a mutation answers with, what it made or changed. A field that is free-form
//   JSON is left out: it can hold anything.
// - A field that holds a credential is left out of the answer, and one in the input is not
//   accepted. An operation that cannot work without one is not generated at all. A call's
//   request and response are stored, and a credential is not kept there.
// - The examples are the arguments the schema requires, filled with made-up values. Nothing here
//   has been checked against an account.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Stands for the pagination of a connection, which the written file makes a call of code.
const PAGES = "@@connectionPages:";
const HERE = import.meta.dirname;

interface TypeRef {
  readonly kind: string;
  readonly name: string | null;
  readonly ofType: TypeRef | null;
}
interface InputValue {
  readonly name: string;
  readonly description: string | null;
  readonly defaultValue: string | null;
  readonly type: TypeRef;
}
interface Field {
  readonly name: string;
  readonly description: string | null;
  readonly isDeprecated: boolean;
  readonly args: readonly InputValue[];
  readonly type: TypeRef;
}
interface SchemaType {
  readonly kind: string;
  readonly name: string;
  readonly description: string | null;
  readonly fields: readonly Field[] | null;
  readonly inputFields: readonly InputValue[] | null;
  readonly enumValues: readonly { readonly name: string }[] | null;
  readonly possibleTypes: readonly { readonly name: string }[] | null;
}
type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };
type Schema = { [key: string]: Json };

// Linear limits what an anonymous reader may ask of its introspection (a query's cost, and 1,200
// requests an hour), and the whole schema costs more than that, so the schema is read from the SDL
// that Linear publishes with its SDK.
const SCHEMA_URL =
  "https://raw.githubusercontent.com/linear/linear/master/packages/sdk/src/schema.graphql";

const TOKEN =
  /"""[\s\S]*?"""|"(?:[^"\\\n]|\\.)*"|#[^\n]*|\.\.\.|[!$&():=@[\]{|}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[_A-Za-z][_0-9A-Za-z]*/g;

/** The SDL's tokens, without comments, and with a description as one token of its text. */
function tokens(sdl: string): string[] {
  return (sdl.match(TOKEN) ?? []).filter((token) => !token.startsWith("#"));
}
const isString = (token: string | undefined) => token?.startsWith('"') === true;
function textOf(token: string): string {
  return (
    token.startsWith('"""') ? token.slice(3, -3) : (JSON.parse(token) as string)
  ).trim();
}

function parseSchema(sdl: string): {
  queryType: { name: string };
  mutationType: { name: string };
  types: SchemaType[];
} {
  const all = tokens(sdl);
  let at = 0;
  const peek = () => all[at];
  const next = () => {
    const token = all[at++];
    if (token === undefined) throw new Error("The schema ends too soon");
    return token;
  };
  const expect = (token: string) => {
    const found = next();
    if (found !== token) throw new Error(`Expected ${token}, found ${found}`);
  };
  const description = () => (isString(peek()) ? textOf(next()) : null);
  /** A value, skipped: only whether there is one matters. */
  const skipValue = () => {
    const token = next();
    if (token === "[" || token === "{") {
      const close = token === "[" ? "]" : "}";
      while (peek() !== close) skipValue();
      next();
    } else if (token === "$") next();
    else if (peek() === ":") {
      // An object field's name, then its value.
      next();
      skipValue();
    }
  };
  const directives = (): boolean => {
    let deprecated = false;
    while (peek() === "@") {
      next();
      if (next() === "deprecated") deprecated = true;
      if (peek() === "(") {
        let depth = 0;
        do {
          const token = next();
          if (token === "(") depth++;
          if (token === ")") depth--;
        } while (depth > 0);
      }
    }
    return deprecated;
  };
  const typeRef = (): TypeRef => {
    let ref: TypeRef;
    if (peek() === "[") {
      next();
      ref = { kind: "LIST", name: null, ofType: typeRef() };
      expect("]");
    } else ref = { kind: "NAMED", name: next(), ofType: null };
    if (peek() === "!") {
      next();
      ref = { kind: "NON_NULL", name: null, ofType: ref };
    }
    return ref;
  };
  const inputValue = (): InputValue => {
    const about = description();
    const name = next();
    expect(":");
    const type = typeRef();
    let defaultValue: string | null = null;
    if (peek() === "=") {
      next();
      skipValue();
      defaultValue = "default";
    }
    directives();
    return { name, description: about, defaultValue, type };
  };
  const types: SchemaType[] = [];
  const roots: Record<string, string> = {};
  const empty = {
    description: null,
    fields: null,
    inputFields: null,
    enumValues: null,
    possibleTypes: null,
  };
  while (at < all.length) {
    const about = description();
    const keyword = next();
    if (keyword === "schema") {
      expect("{");
      while (peek() !== "}") {
        const operation = next();
        expect(":");
        roots[operation] = next();
      }
      next();
    } else if (keyword === "directive") {
      expect("@");
      next();
      if (peek() === "(") while (next() !== ")") {}
      if (peek() === "repeatable") next();
      expect("on");
      if (peek() === "|") next();
      next();
      while (peek() === "|") {
        next();
        next();
      }
    } else if (keyword === "scalar") {
      const name = next();
      directives();
      types.push({ ...empty, kind: "SCALAR", name, description: about });
    } else if (keyword === "type" || keyword === "interface") {
      const name = next();
      if (peek() === "implements") {
        next();
        if (peek() === "&") next();
        next();
        while (peek() === "&") {
          next();
          next();
        }
      }
      directives();
      const fields: Field[] = [];
      if (peek() === "{") {
        next();
        while (peek() !== "}") {
          const fieldAbout = description();
          const fieldName = next();
          const args: InputValue[] = [];
          if (peek() === "(") {
            next();
            while (peek() !== ")") args.push(inputValue());
            next();
          }
          expect(":");
          const type = typeRef();
          const isDeprecated = directives();
          fields.push({
            name: fieldName,
            description: fieldAbout,
            isDeprecated,
            args,
            type,
          });
        }
        next();
      }
      types.push({
        ...empty,
        kind: keyword === "type" ? "OBJECT" : "INTERFACE",
        name,
        description: about,
        fields,
      });
    } else if (keyword === "input") {
      const name = next();
      directives();
      expect("{");
      const inputFields: InputValue[] = [];
      while (peek() !== "}") inputFields.push(inputValue());
      next();
      types.push({
        ...empty,
        kind: "INPUT_OBJECT",
        name,
        description: about,
        inputFields,
      });
    } else if (keyword === "enum") {
      const name = next();
      directives();
      expect("{");
      const enumValues: { name: string }[] = [];
      while (peek() !== "}") {
        description();
        enumValues.push({ name: next() });
        directives();
      }
      next();
      types.push({
        ...empty,
        kind: "ENUM",
        name,
        description: about,
        enumValues,
      });
    } else if (keyword === "union") {
      const name = next();
      directives();
      expect("=");
      if (peek() === "|") next();
      const possibleTypes = [{ name: next() }];
      while (peek() === "|") {
        next();
        possibleTypes.push({ name: next() });
      }
      types.push({
        ...empty,
        kind: "UNION",
        name,
        description: about,
        possibleTypes,
      });
    } else throw new Error(`Unexpected ${keyword}`);
  }
  // What a name stands for is read from the types, once all are known; the built-in scalars are
  // not written in the SDL.
  const kinds = new Map(types.map((type) => [type.name, type.kind]));
  for (const builtin of ["ID", "String", "Int", "Float", "Boolean"])
    if (!kinds.has(builtin)) {
      kinds.set(builtin, "SCALAR");
      types.push({ ...empty, kind: "SCALAR", name: builtin });
    }
  const resolve = (ref: TypeRef): void => {
    if (ref.kind === "NAMED")
      (ref as { kind: string }).kind =
        kinds.get(ref.name as string) ?? "SCALAR";
    if (ref.ofType !== null) resolve(ref.ofType);
  };
  for (const type of types) {
    for (const field of type.fields ?? []) {
      resolve(field.type);
      for (const arg of field.args) resolve(arg.type);
    }
    for (const field of type.inputFields ?? []) resolve(field.type);
  }
  return {
    queryType: { name: roots.query ?? "Query" },
    mutationType: { name: roots.mutation ?? "Mutation" },
    types,
  };
}

const document = await (await fetch(SCHEMA_URL)).text();
const schema = parseSchema(document);

// What a team's key is not for, or cannot be given.
const REFUSED: readonly (readonly [RegExp, string])[] = [
  [
    /^(emailUserAccountAuthChallenge|emailTokenUserAccountAuth|samlTokenUserAccountAuth|googleUserAccountAuth|logout|logoutSession|logoutAllSessions|logoutOtherSessions|userRevokeSession|userRevokeAllSessions|authenticationSessions|userSessions|ssoUrlFromEmail|oauthApplicationCodingSessionTrustedSource|emailUnsubscribe)$/,
    "a person's own sign-in and sessions",
  ],
  [/token|secret/i, "a token or a secret is a credential"],
  [
    /ByAccessKey$/,
    "it is called with a release pipeline's access key, which is a credential",
  ],
  [
    /email/i,
    "a search for a person's email would find it before people.email.find",
  ],
  [
    /^(trackAnonymousEvent|contactCreate|pushSubscription|userFlagUpdate|userSettingsFlagsReset|pushSubscriptionTest|applicationInfo|_dummy)/,
    "Linear's own tooling",
  ],
];
const REFUSED_NAMES: Readonly<Record<string, string>> = {
  fileUpload:
    "answers with an upload address and the signed headers that go with it, which are a credential",
  importFileUpload:
    "answers with an upload address and the signed headers that go with it, which are a credential",
  organizationDelete: "deletes the whole workspace, and cannot be undone",
  organizationDeleteChallenge:
    "asks for the code that deletes the whole workspace",
  organizationCancelDelete: "belongs to deleting the whole workspace",
  oauthApplications:
    "the applications of the workspace, each with its client secret",
  oauthApplication: "an application of the workspace, with its client secret",
  oauthApplicationCreate: "makes an application and answers with its secrets",
  oauthApplicationUpdate: "changes an application, which holds its secrets",
  emailIntakeAddressRotate: "makes the address that takes in mail anew",
  userDiscordConnect: "connects a person's own Discord account",
};

const CREDENTIAL_NAME =
  /token|password|secret|credential|apikey|privatekey|accesskey/i;
// An argument of this name is the code of an OAuth exchange, which is a credential.
const CREDENTIAL_ARG = /^code$/i;
// An input of this name carries variable values, whatever its type says.
const VALUES_NAME = /^$/;
const NOT_CREDENTIALS = new Set<string>();
// Free-form values, which can hold anything. They are not shown in an answer; one in an input is
// taken, where a caller gives it.
const FREE_FORM = new Set<string>();
const NOT_IN_ANSWERS = new Set(["JSON", "JSONObject"]);
const CREDENTIAL_TYPES = new Set([
  "AuthResolverResponse",
  "AuthenticationSessionResponse",
  "EmailUserAccountAuthChallengeResponse",
  "OAuthApplication",
  "OAuthApplicationCreatePayload",
  "OAuthApplicationRotateSecretPayload",
  "OAuthApplicationRotateWebhookSecretPayload",
  "WebhookRotateSecretPayload",
  "UploadFile",
  "UploadPayload",
  "ImageUploadFromUrlPayload",
  "AccessKey",
]);
// The children a person navigates by, so a call finds the ids it needs next. Each is the
// type's own fields, not theirs.
const NESTED: Readonly<Record<string, readonly string[]>> = {
  Issue: ["state", "assignee", "team", "project", "cycle"],
  Project: ["lead", "status"],
  ProjectMilestone: ["project"],
  Cycle: ["team"],
  Comment: ["user", "issue"],
  Document: ["project", "creator"],
  WorkflowState: ["team"],
  IssueLabel: ["team"],
};

// Where an operation is written, by its field's name; the first that matches.
const GROUPS: readonly (readonly [string, RegExp])[] = [
  [
    "issues",
    /^(issue|comment|attachment|reaction|workflowState|gitAutomation|searchIssues|semanticSearch|searchDocuments|inboxNotification|entityExternalLink)/,
  ],
  [
    "projects",
    /^(project|customView|document|searchProjects|roadmap|cycle|template|emoji|favorite|createProjectUpdateReminder)/,
  ],
  ["initiatives", /^(initiative|createInitiativeUpdateReminder)/],
  ["customers", /^(customer|createCsvExport)/],
  ["releases", /^(release|latestRelease|recentRelease)/],
  [
    "agents",
    /^(agent|externalUser|triageResponsibilit|timeSchedule|slaConfiguration)/,
  ],
  [
    "integrations",
    /^(integration|airbyte|webhook|refreshGoogleSheets|jira|notification|archivedIntegrations|verifyGitHub)/,
  ],
  [
    "workspace",
    /^(organization|team|user|viewer|availableUsers|administrableTeams|resendOrganization|fileUpload|audit|quota|rateLimit|usageAlert|issueLabel|viewPreferences|dependency|emailIntake|oauth)/,
  ],
];
const FALLBACK_GROUP = "other";

const types = new Map(schema.types.map((type) => [type.name, type]));

const named = (ref: TypeRef): TypeRef =>
  ref.ofType === null ? ref : named(ref.ofType);
const nonNull = (ref: TypeRef) => ref.kind === "NON_NULL";
const typeText = (ref: TypeRef): string =>
  ref.kind === "NON_NULL"
    ? `${typeText(ref.ofType as TypeRef)}!`
    : ref.kind === "LIST"
      ? `[${typeText(ref.ofType as TypeRef)}]`
      : (ref.name as string);
const typeOf = (ref: TypeRef): SchemaType => {
  const found = types.get(named(ref).name as string);
  if (found === undefined) throw new Error(`No type ${named(ref).name}`);
  return found;
};
const requiredArg = (arg: InputValue) =>
  nonNull(arg.type) && arg.defaultValue === null;

/** Collapses whitespace and cuts at a word, with an ellipsis, so it fits `max` characters. */
function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : cut.length).replace(/[\s,;:(]+$/, "")}…`;
}
function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.split(/(?<=[.!?])\s/)[0] ?? flat;
}
function kebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
}
function words(name: string): string {
  const spaced = kebab(name).replaceAll("-", " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

interface Built {
  readonly props: Schema;
  readonly required: string[];
  readonly defs: Schema;
  readonly dropped: Set<string>;
  readonly blocked: string[];
}

const SCALARS: Readonly<Record<string, Schema>> = {
  String: { type: "string" },
  ID: { type: "string" },
  Int: { type: "integer" },
  BigInt: { type: "integer" },
  Float: { type: "number" },
  Boolean: { type: "boolean" },
  DateTime: { type: "string", description: "An ISO 8601 date and time." },
  TimelessDate: { type: "string", description: "A date, as YYYY-MM-DD." },
  TimelessDateOrDuration: {
    type: "string",
    description: "A date as YYYY-MM-DD, or an ISO 8601 duration.",
  },
  DateTimeOrDuration: {
    type: "string",
    description: "An ISO 8601 date and time, or an ISO 8601 duration.",
  },
  Duration: { type: "string", description: "An ISO 8601 duration." },
  UUID: { type: "string" },
  JSONObject: { type: "object" },
};

function schemaOf(ref: TypeRef, built: Built): Schema {
  if (ref.kind === "NON_NULL") return schemaOf(ref.ofType as TypeRef, built);
  if (ref.kind === "LIST")
    return { type: "array", items: schemaOf(ref.ofType as TypeRef, built) };
  const type = typeOf(ref);
  switch (type.kind) {
    case "SCALAR":
      return SCALARS[type.name] ?? {};
    case "ENUM":
      return {
        type: "string",
        enum: (type.enumValues ?? []).map((value) => value.name),
      };
    case "INPUT_OBJECT": {
      // A filter names a field for each thing it can be filtered by, and each of those takes a
      // filter of its own, so one filter would carry a hundred. It is an object whose fields are
      // said in its description.
      if (/Filter$/.test(type.name))
        return {
          type: "object",
          description:
            `${shorten(type.description ?? "", 200)} Fields: ${(type.inputFields ?? []).map((field) => field.name).join(", ")}. A field takes a comparator such as { eq: "x" }, { in: ["x"] } or { null: true }, or the filter of what it relates to; \`and\` and \`or\` take lists of filters.`.trim(),
        };
      if (!Object.hasOwn(built.defs, type.name)) {
        built.defs[type.name] = {};
        const properties: Schema = {};
        const required: string[] = [];
        for (const field of type.inputFields ?? []) {
          if (refusedField(type.name, field)) {
            if (requiredArg(field))
              built.blocked.push(`${type.name}.${field.name}`);
            else built.dropped.add(field.name);
            continue;
          }
          properties[field.name] = describe(schemaOf(field.type, built), field);
          if (requiredArg(field)) required.push(field.name);
        }
        built.defs[type.name] = {
          type: "object",
          ...(type.description === null
            ? {}
            : { description: shorten(type.description, 300) }),
          properties,
          ...(required.length === 0 ? {} : { required }),
          additionalProperties: false,
        };
      }
      return { $ref: `#/$defs/${type.name}` };
    }
    default:
      throw new Error(`An input of ${type.kind}`);
  }
}
function describe(schema: Schema, source: InputValue): Schema {
  if (source.description === null || source.description.trim() === "")
    return schema;
  return { ...schema, description: shorten(source.description, 300) };
}
/** An input that is a credential, or free-form and able to hold one. */
function refusedField(owner: string, field: InputValue): boolean {
  if (NOT_CREDENTIALS.has(`${owner}.${field.name}`)) return false;
  return (
    CREDENTIAL_NAME.test(field.name) ||
    CREDENTIAL_ARG.test(field.name) ||
    VALUES_NAME.test(field.name) ||
    FREE_FORM.has(named(field.type).name ?? "")
  );
}

const isConnection = (type: SchemaType) =>
  type.kind === "OBJECT" &&
  (type.fields ?? []).some((field) => field.name === "edges") &&
  (type.fields ?? []).some((field) => field.name === "pageInfo");
function nodeOf(connection: SchemaType): SchemaType {
  const edges = (connection.fields ?? []).find((f) => f.name === "edges");
  const node = (typeOf((edges as Field).type).fields ?? []).find(
    (f) => f.name === "node",
  );
  return typeOf((node as Field).type);
}

interface Selection {
  readonly dropped: Set<string>;
  readonly nested: string[];
}
/** The type's scalar fields, and the children NESTED names for it, as a GraphQL selection. */
function select(type: SchemaType, selection: Selection): string {
  const parts: string[] = [];
  for (const field of type.fields ?? []) {
    if (field.isDeprecated || field.args.some(requiredArg)) continue;
    const target = typeOf(field.type);
    const refused =
      !NOT_CREDENTIALS.has(`${type.name}.${field.name}`) &&
      (CREDENTIAL_NAME.test(field.name) ||
        CREDENTIAL_TYPES.has(target.name) ||
        (target.kind === "SCALAR" && NOT_IN_ANSWERS.has(target.name)));
    if (refused) {
      selection.dropped.add(field.name);
      continue;
    }
    if (target.kind === "SCALAR" || target.kind === "ENUM") {
      parts.push(field.name);
    }
  }
  for (const name of NESTED[type.name] ?? []) {
    const field = (type.fields ?? []).find(
      (candidate) => candidate.name === name,
    );
    if (field === undefined) throw new Error(`${type.name} has no ${name}`);
    const target = typeOf(field.type);
    const child = isConnection(target) ? nodeOf(target) : target;
    const inner = leaves(child, selection);
    if (inner === "") continue;
    parts.push(
      isConnection(target)
        ? `${name} { edges { node { ${inner} } } }`
        : `${name} { ${inner} }`,
    );
    selection.nested.push(name);
  }
  // What a mutation answers with: the thing it made or changed, as far as its own fields.
  if (type.name.endsWith("Payload")) {
    for (const field of type.fields ?? []) {
      if (field.isDeprecated || field.args.some(requiredArg)) continue;
      const target = typeOf(field.type);
      if (target.kind !== "OBJECT" || isConnection(target)) continue;
      if (CREDENTIAL_TYPES.has(target.name) || CREDENTIAL_NAME.test(field.name))
        continue;
      const inner = leaves(target, selection);
      if (inner === "") continue;
      parts.push(`${field.name} { ${inner} }`);
      selection.nested.push(field.name);
    }
  }
  // A type that only holds others shows what it holds.
  if (parts.length === 0) {
    for (const field of type.fields ?? []) {
      if (field.isDeprecated || field.args.some(requiredArg)) continue;
      const target = typeOf(field.type);
      if (target.kind !== "OBJECT" || CREDENTIAL_TYPES.has(target.name))
        continue;
      if (CREDENTIAL_NAME.test(field.name)) continue;
      const child = isConnection(target) ? nodeOf(target) : target;
      const inner = leaves(child, selection);
      if (inner === "") continue;
      parts.push(
        isConnection(target)
          ? `${field.name} { edges { node { ${inner} } } }`
          : `${field.name} { ${inner} }`,
      );
      selection.nested.push(field.name);
    }
  }
  return parts.join(" ");
}
function leaves(type: SchemaType, selection: Selection): string {
  return (type.fields ?? [])
    .filter((field) => {
      if (field.isDeprecated || field.args.some(requiredArg)) return false;
      const target = typeOf(field.type);
      if (target.kind !== "SCALAR" && target.kind !== "ENUM") return false;
      if (NOT_CREDENTIALS.has(`${type.name}.${field.name}`)) return true;
      if (
        CREDENTIAL_NAME.test(field.name) ||
        (target.kind === "SCALAR" && NOT_IN_ANSWERS.has(target.name))
      ) {
        selection.dropped.add(field.name);
        return false;
      }
      return true;
    })
    .map((field) => field.name)
    .join(" ");
}

const SAMPLE_NAMES: readonly (readonly [RegExp, string])[] = [
  [/^owner$/, "internal"],
  [/email/i, "dev@example.com"],
  [/(^|[a-z])url$/i, "https://example.com"],
  [/repo/i, "acme/web"],
  [/branch/i, "main"],
  [/domain/i, "app.example.com"],
  [/region/i, "us"],
  [/name$/i, "my-app"],
  [/^(filter|query)$/i, "error"],
  [/(^|[a-z])(id|ids)$/i, ""],
];
function uuid(seed: string): string {
  let h = 2166136261;
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  const parts: string[] = [];
  for (let i = 0; i < 4; i++) {
    for (const ch of `${seed}${i}`)
      h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    parts.push(hex(h));
  }
  const all = parts.join("");
  return `${all.slice(0, 8)}-${all.slice(8, 12)}-4${all.slice(13, 16)}-8${all.slice(17, 20)}-${all.slice(20, 32)}`;
}
function sample(
  ref: TypeRef,
  name: string,
  built: Built,
  seen: string[],
): Json {
  if (ref.kind === "NON_NULL")
    return sample(ref.ofType as TypeRef, name, built, seen);
  if (ref.kind === "LIST")
    return [sample(ref.ofType as TypeRef, name, built, seen)];
  const type = typeOf(ref);
  switch (type.kind) {
    case "ENUM":
      return type.enumValues?.[0]?.name ?? "";
    case "INPUT_OBJECT": {
      if (seen.includes(type.name)) return {};
      const value: { [key: string]: Json } = {};
      for (const field of type.inputFields ?? []) {
        if (!requiredArg(field) || refusedField(type.name, field)) continue;
        value[field.name] = sample(field.type, field.name, built, [
          ...seen,
          type.name,
        ]);
      }
      return value;
    }
    default:
      switch (type.name) {
        case "Int":
        case "BigInt":
        case "Float":
          return 1;
        case "Boolean":
          return true;
        case "DateTime":
          return "2026-01-01T00:00:00Z";
        case "TimelessDate":
          return "2026-01-01";
        case "UUID":
          return uuid(name);
        case "String":
        case "ID": {
          const match = SAMPLE_NAMES.find(([pattern]) => pattern.test(name));
          return match === undefined || match[1] === ""
            ? match === undefined
              ? "example"
              : uuid(name)
            : match[1];
        }
        default:
          return {};
      }
  }
}

interface Operation {
  readonly group: string;
  readonly name: string;
  readonly definition: Schema;
}
const refusals: { field: string; root: string; reason: string }[] = [];
const operations: Operation[] = [];
const seenNames = new Set<string>();

function refusal(field: Field): string | undefined {
  const given = REFUSED_NAMES[field.name];
  if (given !== undefined) return given;
  for (const [pattern, reason] of REFUSED)
    if (pattern.test(field.name)) return reason;
  return undefined;
}

for (const [root, rootName] of [
  ["query", schema.queryType.name],
  ["mutation", schema.mutationType.name],
] as const) {
  const rootType = types.get(rootName);
  for (const field of rootType?.fields ?? []) {
    const refuse = (reason: string) =>
      refusals.push({ field: field.name, root, reason });
    const reason = refusal(field);
    if (reason !== undefined) {
      refuse(reason);
      continue;
    }
    if (field.isDeprecated) {
      refuse("deprecated");
      continue;
    }
    const built: Built = {
      props: {},
      required: [],
      defs: {},
      dropped: new Set(),
      blocked: [],
    };
    const kept: InputValue[] = [];
    for (const arg of field.args) {
      if (refusedField(rootName, arg)) {
        if (requiredArg(arg)) built.blocked.push(arg.name);
        else built.dropped.add(arg.name);
        continue;
      }
      built.props[arg.name] = describe(schemaOf(arg.type, built), arg);
      if (requiredArg(arg)) built.required.push(arg.name);
      kept.push(arg);
    }
    if (built.blocked.length > 0) {
      refuse(
        `needs ${built.blocked.join(", ")}, a credential or free-form configuration`,
      );
      continue;
    }
    const target = typeOf(field.type);
    if (
      CREDENTIAL_TYPES.has(target.name) ||
      (target.kind === "SCALAR" && NOT_IN_ANSWERS.has(target.name))
    ) {
      refuse(
        `answers with ${target.name}, a credential or free-form configuration`,
      );
      continue;
    }
    if (target.kind === "UNION" || target.kind === "INTERFACE") {
      refuse(
        `answers with ${target.name}, which is more than one kind of thing`,
      );
      continue;
    }
    const selection: Selection = { dropped: new Set(), nested: [] };
    let body = "";
    let answer = "";
    let connection: SchemaType | undefined;
    if (target.kind === "OBJECT") {
      if (isConnection(target)) {
        connection = target;
        const node = nodeOf(target);
        body = `edges { cursor node { ${select(node, selection)} } } pageInfo { hasNextPage endCursor }`;
        answer = `a page of \`${node.name}\``;
      } else {
        body = select(target, selection);
        answer = `\`${target.name}\``;
      }
      if (body === "") {
        refuse(`answers with ${target.name}, which has no fields to show`);
        continue;
      }
      if (selection.nested.length > 0)
        answer += `, with its ${selection.nested.map((name) => `\`${name}\``).join(" and ")}`;
    }
    // A query and a mutation can share a field name; the mutation is then the one named for it.
    const plain = kebab(field.name);
    const name =
      root === "mutation" && seenNames.has(plain) ? `${plain}-mutation` : plain;
    if (seenNames.has(name)) throw new Error(`Two operations are ${name}`);
    seenNames.add(name);

    const header =
      kept.length === 0
        ? ""
        : `(${kept.map((arg) => `$${arg.name}: ${typeText(arg.type)}`).join(", ")})`;
    const call =
      kept.length === 0
        ? ""
        : `(${kept.map((arg) => `${arg.name}: $${arg.name}`).join(", ")})`;
    const query = `${root} ${field.name}${header} { ${field.name}${call}${body === "" ? "" : ` { ${body} }`} }`;

    const description = (field.description ?? "").trim();
    const flat = description.replace(/\s+/g, " ");
    const details = [
      flat === ""
        ? `${words(field.name)}.`
        : shorten(flat, 600).replace(/[.…]?$/, (end) =>
            end === "…" ? end : ".",
          ),
      `Linear's ${root} \`${field.name}\`${answer === "" ? "" : `, which answers with ${answer}`}.`,
    ];
    if (connection !== undefined)
      details.push(
        "Gives one page; `first` sets its size (Linear refuses a query that costs more than 10,000, so ask for 50 or fewer), and the `next_page` of the answer is the request for the page after it.",
      );
    const notes: string[] = [];
    if (root === "mutation" && /(Delete|Remove|Destroy)/.test(field.name))
      notes.push("Destroys what it names; check the ids before sending it.");
    const left = [...built.dropped];
    if (left.length > 0)
      notes.push(
        `Does not take ${left.map((n) => `\`${n}\``).join(", ")}: a call's request is stored, and a credential, or free-form configuration that can hold one, is not kept there. Set it in Linear's own settings.`,
      );
    const hidden = [...selection.dropped];
    if (hidden.length > 0)
      notes.push(
        `Leaves ${hidden.map((n) => `\`${n}\``).join(", ")} out of the answer: ${hidden.length === 1 ? "it holds" : "they hold"} a credential or free-form configuration, which a stored response must not keep.`,
      );

    const hasAfter = kept.some((arg) => arg.name === "after");
    const definition: Schema = {
      name,
      meta: {
        summary: shorten(
          firstSentence(description) === ""
            ? words(field.name)
            : firstSentence(description),
          140,
        ),
        description: details.join(" "),
        ...(notes.length === 0 ? {} : { notes }),
      },
      examples: [
        {
          input: {
            body: {
              query,
              ...(built.required.length === 0
                ? {}
                : {
                    variables: Object.fromEntries(
                      built.required.map((argName) => {
                        const arg = kept.find(
                          (a) => a.name === argName,
                        ) as InputValue;
                        return [argName, sample(arg.type, argName, built, [])];
                      }),
                    ),
                  }),
            },
          },
        },
      ],
      effect: root === "query" ? "read" : "write",
      // The body of a GraphQL request: a document of this field, with its arguments as variables.
      input: {
        type: "object",
        properties: {
          body: {
            type: "object",
            properties: {
              query: { type: "string" },
              variables: {
                type: "object",
                properties: built.props,
                ...(built.required.length === 0
                  ? {}
                  : { required: built.required }),
              },
            },
            required:
              built.required.length === 0 ? ["query"] : ["query", "variables"],
          },
        },
        required: ["body"],
        additionalProperties: false,
        ...(Object.keys(built.defs).length === 0 ? {} : { $defs: built.defs }),
      },
      output: {
        type: "object",
        properties: {
          data: { type: "object", required: [field.name] },
        },
        required: ["data"],
      },
      // Code, which JSON cannot hold: written out as a call of `connectionPages` (pages.ts).
      ...(connection !== undefined && hasAfter
        ? { pagination: `${PAGES}${field.name}` }
        : {}),
      request: {
        method: "POST",
        path: "/graphql",
        graphql: { field: field.name },
      },
    };
    const group =
      GROUPS.find(([, pattern]) => pattern.test(field.name))?.[0] ??
      FALLBACK_GROUP;
    operations.push({ group, name, definition });
  }
}

const groups = new Map<string, Operation[]>();
for (const operation of operations) {
  const list = groups.get(operation.group) ?? [];
  list.push(operation);
  groups.set(operation.group, list);
}
mkdirSync(resolve(HERE), { recursive: true });
for (const [group, list] of groups) {
  list.sort((a, b) => a.name.localeCompare(b.name));
  const identifier = `${group}Operations`;
  const written = JSON.stringify(
    list.map((operation) => operation.definition),
  ).replace(
    new RegExp(`"${PAGES}(\\w+)"`, "g"),
    (_, name: string) => `connectionPages(${JSON.stringify(name)})`,
  );
  writeFileSync(
    resolve(HERE, `${group}.ts`),
    `// Generated by generate.ts from Linear's GraphQL schema. Do not edit: run the generator.
import type { OperationDefinition } from "@duang-ai/engine/definition";
${written.includes("connectionPages(") ? 'import { connectionPages } from "./pages";\n' : ""}
export const ${identifier}: readonly OperationDefinition[] = ${written};
`,
  );
}
console.log(
  [...groups].map(([group, list]) => `${group}: ${list.length}`).join("\n"),
);
console.log(`generated ${operations.length}, refused ${refusals.length}`);
const byReason = new Map<string, string[]>();
for (const { field, root, reason } of refusals) {
  const list = byReason.get(reason) ?? [];
  list.push(`${root}:${field}`);
  byReason.set(reason, list);
}
for (const [reason, list] of byReason)
  console.log(`\n${reason} (${list.length})\n  ${list.join(" ")}`);
