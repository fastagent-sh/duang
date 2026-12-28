import type {
  AuthDefinition,
  AuthField,
  AuthFieldInput,
  AuthFieldOption,
  HmacSignature,
  Injection,
  OAuthAccount,
  OAuthDefinition,
  Operation,
  ProviderAuth,
  ProviderOAuth,
  ProviderTokenExchange,
  TokenExchangeDefinition,
} from "../definition/definition";
import {
  CLOCK_PLACEHOLDERS,
  isHeaderName,
  isHeaderValue,
  REQUEST_PLACEHOLDERS,
} from "../definition/definition";
import { parseAddress } from "../definition/match";

const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
// An app is named in a deployment's settings, such as an environment variable, so the name is kept
// to what any of them can spell.
const APP_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const PLACEHOLDER = /\{([^{}]*)\}/g;
const CLOCK = new Set<string>(CLOCK_PLACEHOLDERS);
const RESERVED = new Set<string>([
  ...CLOCK_PLACEHOLDERS,
  ...REQUEST_PLACEHOLDERS,
]);
const HMACS = ["sha256", "sha384", "sha512"];
const SECRET_ENCODINGS = ["utf8", "base64", "base64url"];
const SIGNATURE_ENCODINGS = ["hex", "base64", "base64url", "base64url-padded"];
const SIGNED_MAX = 500;
// What may be written in a path that a secret is put into, besides the secret.
const PATH_LITERAL = /^[A-Za-z0-9._~/-]*$/;
// What a host prefix template reduces to once placeholders are replaced with a sample label.
const HOST_PREFIX_LITERAL =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
// What a connection's secret holds besides what its provider names: the access token and the
// refresh token that renews it.
const STORED_FIELDS = new Set(["key", "refresh"]);
const RESERVED_PARAMS = new Set([
  "client_id",
  "client_secret",
  "redirect_uri",
  "response_type",
  "scope",
  "state",
  "code_challenge",
  "code_challenge_method",
]);

/** Checks a provider's `auth` and returns it with its defaults filled in. */
export function checkProviderAuth(
  auth: AuthDefinition | undefined,
  hosts: readonly string[] = [],
): ProviderAuth | undefined {
  if (auth === undefined) return undefined;
  only(auth, ["fields", "inject", "tokenExchange", "oauth"], "auth");
  const rawFields = auth.fields ?? ["key"];
  const normalized = normalizeFields(rawFields);
  const fieldNames = normalized.map((field) => field.name);
  const tokenExchangeResult =
    auth.tokenExchange === undefined
      ? undefined
      : checkTokenExchange(auth.tokenExchange, fieldNames);
  const tokenExchange = tokenExchangeResult?.exchange;
  const oauth =
    auth.oauth === undefined
      ? undefined
      : checkOAuth(auth.oauth, fieldNames, tokenExchange);
  // The deployment's own fields and the exchanged access token are named in a template as the secret's are.
  const { hostFields, replaceHostFields } =
    auth.inject === undefined
      ? { hostFields: new Set<string>(), replaceHostFields: new Set<string>() }
      : checkInjections(auth.inject, [
          ...fieldNames,
          ...(tokenExchange === undefined ? [] : [tokenExchange.tokenField]),
          ...(oauth === undefined ? [] : ["key", ...oauth.appFields]),
        ]);
  for (const field of tokenExchangeResult?.hostFields ?? [])
    hostFields.add(field);
  const routeFields = new Set<string>();
  const urlBy = tokenExchange?.urlBy;
  if (urlBy !== undefined) {
    if (!fieldNames.includes(urlBy.field))
      throw new Error(
        `tokenExchange urlBy names ${urlBy.field}, which is not a declared field`,
      );
    routeFields.add(urlBy.field);
  }
  if (urlBy !== undefined) {
    const values =
      normalized
        .find((field) => field.name === urlBy.field)
        ?.options?.map((option) => option.value) ?? [];
    if (
      values.length === 0 ||
      values.length !== Object.keys(urlBy.urls).length ||
      values.some((value) => !Object.hasOwn(urlBy.urls, value))
    )
      throw new Error(
        `tokenExchange urlBy has one endpoint for each option of ${urlBy.field}`,
      );
    if (urlBy.urls[values[0] as string] !== tokenExchange?.url)
      throw new Error(
        "tokenExchange url is the endpoint of the first option of urlBy",
      );
  }
  const allowedHostnames = hostnamesOf(hosts);
  const fields: AuthField[] = normalized.map((field) => {
    const isReplaceHost = replaceHostFields.has(field.name);
    const isHost = hostFields.has(field.name);
    const isRoute = routeFields.has(field.name);
    if (isReplaceHost) {
      if (field.options === undefined || field.options.length === 0)
        throw new Error(
          `Replace-mode host field ${field.name} must declare options`,
        );
      for (const option of field.options) {
        if (!allowedHostnames.has(option.value.toLowerCase()))
          throw new Error(
            `Replace-mode host field option ${option.value} is not a registered provider host`,
          );
      }
    } else if (isHost && field.options !== undefined) {
      for (const option of field.options) {
        if (!DNS_LABEL.test(option.value))
          throw new Error(
            `Host field option ${option.value} must be a valid DNS label`,
          );
      }
    }
    return {
      name: field.name,
      // Host-only routing labels default to non-secret (visible input); all other fields default to secret.
      secret: field.secret ?? !(isHost || isRoute),
      ...(field.label === undefined ? {} : { label: field.label }),
      ...(field.placeholder === undefined
        ? {}
        : { placeholder: field.placeholder }),
      ...(field.options === undefined ? {} : { options: field.options }),
    };
  });
  return {
    fields,
    ...(auth.inject === undefined ? {} : { inject: auth.inject }),
    ...(tokenExchange === undefined ? {} : { tokenExchange }),
    ...(oauth === undefined ? {} : { oauth }),
  };
}

/** An operation may change how the secret goes in, but not what the secret is made of. */
export function checkOperationAuth(
  operation: Operation,
  provider: ProviderAuth | undefined,
  hosts: readonly string[] = [],
): void {
  if (
    operation.anonymous !== undefined &&
    typeof operation.anonymous !== "boolean"
  )
    throw new Error("anonymous is true or false");
  if (operation.auth !== undefined) {
    only(operation.auth, ["inject"], "operation auth");
    const { replaceHostFields } = checkInjections(operation.auth.inject, [
      ...(provider?.fields.map((field) => field.name) ?? ["key"]),
      ...(provider?.tokenExchange === undefined
        ? []
        : [provider.tokenExchange.tokenField]),
      ...(provider?.oauth?.appFields ?? []),
    ]);
    if (replaceHostFields.size > 0) {
      const allowedHostnames = hostnamesOf(hosts);
      for (const fieldName of replaceHostFields) {
        const field = provider?.fields.find((one) => one.name === fieldName);
        if (field?.options === undefined || field.options.length === 0)
          throw new Error(
            `Replace-mode host field ${fieldName} must declare options`,
          );
        for (const option of field.options) {
          if (!allowedHostnames.has(option.value.toLowerCase()))
            throw new Error(
              `Replace-mode host field option ${option.value} is not a registered provider host`,
            );
        }
      }
    }
  }
  for (const scope of operation.scopes ?? [])
    if (provider?.oauth?.scopes.includes(scope) !== true)
      throw new Error(
        `Scope ${scope} is not among the scopes the provider's OAuth asks for`,
      );
}

interface ParsedField {
  readonly name: string;
  readonly secret?: boolean;
  readonly label?: string;
  readonly placeholder?: string;
  readonly options?: readonly AuthFieldOption[];
}

function normalizeFields(fields: readonly AuthFieldInput[]): ParsedField[] {
  if (!Array.isArray(fields) || fields.length === 0)
    throw new Error("A secret has one or more distinct, simple field names");
  const parsed: ParsedField[] = [];
  const names = new Set<string>();
  for (const raw of fields) {
    let field: ParsedField;
    if (typeof raw === "string") {
      field = { name: raw };
    } else if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
      only(
        raw,
        ["name", "secret", "label", "placeholder", "options"],
        "auth field",
      );
      if (raw.secret !== undefined && typeof raw.secret !== "boolean")
        throw new Error("Auth field secret is true or false");
      if (
        raw.label !== undefined &&
        (typeof raw.label !== "string" || raw.label.trim() === "")
      )
        throw new Error("Auth field label is a nonempty string");
      if (raw.placeholder !== undefined && typeof raw.placeholder !== "string")
        throw new Error("Auth field placeholder is a string");
      let options: readonly AuthFieldOption[] | undefined;
      if (raw.options !== undefined) {
        if (!Array.isArray(raw.options) || raw.options.length === 0)
          throw new Error("Auth field options is a nonempty list");
        const seenValues = new Set<string>();
        options = raw.options.map((option: AuthFieldOption) => {
          if (
            option === null ||
            typeof option !== "object" ||
            Array.isArray(option)
          )
            throw new Error("Auth field option is an object");
          only(option, ["value", "label"], "auth field option");
          if (typeof option.value !== "string" || option.value === "")
            throw new Error("Auth field option value is a nonempty string");
          if (typeof option.label !== "string" || option.label.trim() === "")
            throw new Error("Auth field option label is a nonempty string");
          if (seenValues.has(option.value))
            throw new Error(`Duplicate auth field option ${option.value}`);
          seenValues.add(option.value);
          return { value: option.value, label: option.label };
        });
      }
      field = {
        name: raw.name,
        ...(raw.secret === undefined ? {} : { secret: raw.secret }),
        ...(raw.label === undefined ? {} : { label: raw.label }),
        ...(raw.placeholder === undefined
          ? {}
          : { placeholder: raw.placeholder }),
        ...(options === undefined ? {} : { options }),
      };
    } else {
      throw new Error("A secret has one or more distinct, simple field names");
    }
    if (typeof field.name !== "string" || !FIELD_NAME.test(field.name))
      throw new Error("A secret has one or more distinct, simple field names");
    if (names.has(field.name))
      throw new Error("A secret has one or more distinct, simple field names");
    if (RESERVED.has(field.name))
      throw new Error(
        `A secret field is not named for the request or the clock (${[...RESERVED].join(", ")})`,
      );
    names.add(field.name);
    parsed.push(field);
  }
  return parsed;
}

function checkInjections(
  injections: readonly Injection[],
  fields: readonly string[],
): {
  readonly hostFields: Set<string>;
  readonly replaceHostFields: Set<string>;
} {
  if (!Array.isArray(injections) || injections.length === 0)
    throw new Error("inject lists at least one injection");
  const seen = new Set<string>();
  const hostFields = new Set<string>();
  const replaceHostFields = new Set<string>();
  const secretFields = new Set<string>();
  let basic = false;
  let pathed = false;
  let hosted = false;
  // What is signed is the request as it is when the signature is made, so nothing may change it
  // afterwards: a signature is made after every injection that is not one.
  let signing = false;
  const unsigned = () => {
    if (signing)
      throw new Error("A signature is made after every other injection");
  };
  for (const injection of injections) {
    let slot: string;
    switch (injection.in) {
      case "header":
      case "query":
      case "body": {
        const signed = Object.hasOwn(injection, "sign");
        only(
          injection,
          signed ? ["in", "name", "sign"] : ["in", "name", "value"],
          "injection",
        );
        const { name } = injection;
        if (typeof name !== "string" || name === "")
          throw new Error("An injection has a name");
        if (injection.in === "header" && !isHeaderName(name))
          throw new Error("Forbidden or invalid header");
        if ("sign" in injection) {
          checkSignature(injection.sign, fields);
          secretFields.add(injection.sign.secret);
          collectTemplateFields(injection.sign.over, fields, secretFields);
          signing = true;
        } else {
          unsigned();
          checkTemplate(injection.value, fields, injection.in === "header");
          collectTemplateFields(injection.value, fields, secretFields);
        }
        slot = `${injection.in}:${injection.in === "header" ? name.toLowerCase() : name}`;
        break;
      }
      case "basic":
        only(injection, ["in", "username", "password"], "injection");
        unsigned();
        if (basic) throw new Error("Only one basic injection");
        basic = true;
        checkTemplate(injection.username, fields, false);
        checkTemplate(injection.password, fields, false);
        collectTemplateFields(injection.username, fields, secretFields);
        collectTemplateFields(injection.password, fields, secretFields);
        slot = "header:authorization";
        break;
      case "path":
        only(injection, ["in", "value"], "injection");
        unsigned();
        if (pathed) throw new Error("Only one path injection");
        pathed = true;
        checkPathTemplate(injection.value, fields);
        collectTemplateFields(injection.value, fields, secretFields);
        slot = "path";
        break;
      case "host": {
        only(injection, ["in", "value", "mode"], "injection");
        unsigned();
        if (hosted) throw new Error("Only one host injection");
        hosted = true;
        const mode = injection.mode ?? "prefix";
        if (mode !== "prefix" && mode !== "replace")
          throw new Error("A host injection mode is prefix or replace");
        if (mode === "replace") {
          const field = checkReplaceHostTemplate(injection.value, fields);
          hostFields.add(field);
          replaceHostFields.add(field);
        } else {
          checkHostTemplate(injection.value, fields);
          collectTemplateFields(injection.value, fields, hostFields);
        }
        slot = "host";
        break;
      }
      default:
        throw new Error(
          "An injection goes in a header, query, body, path, host or basic",
        );
    }
    if (seen.has(slot)) throw new Error(`Two injections write ${slot}`);
    seen.add(slot);
  }
  for (const field of hostFields) {
    if (secretFields.has(field))
      throw new Error(
        `Host injection field ${field} cannot also be used in another injection`,
      );
  }
  return { hostFields, replaceHostFields };
}

function checkSignature(sign: HmacSignature, fields: readonly string[]): void {
  only(
    sign,
    ["hmac", "secret", "secretEncoding", "over", "encoding"],
    "signature",
  );
  if (!HMACS.includes(sign.hmac))
    throw new Error(`A signature's hmac is one of ${HMACS.join(", ")}`);
  if (!fields.includes(sign.secret))
    throw new Error("A signature is made with a secret field");
  if (
    sign.secretEncoding !== undefined &&
    !SECRET_ENCODINGS.includes(sign.secretEncoding)
  )
    throw new Error(
      `A signature's secretEncoding is one of ${SECRET_ENCODINGS.join(", ")}`,
    );
  if (!SIGNATURE_ENCODINGS.includes(sign.encoding))
    throw new Error(
      `A signature's encoding is one of ${SIGNATURE_ENCODINGS.join(", ")}`,
    );
  const { over } = sign;
  if (typeof over !== "string" || over === "" || over.length > SIGNED_MAX)
    throw new Error(
      `What a signature is over is a template of up to ${SIGNED_MAX} characters`,
    );
  const literal = over.replace(PLACEHOLDER, (_, name: string) => {
    if (!RESERVED.has(name) && !fields.includes(name))
      throw new Error(
        `The signed template uses ${name}, which is neither part of the request nor a secret field`,
      );
    return "";
  });
  if (/[{}]/.test(literal)) throw new Error("A template has a stray brace");
}

/** A path prefix: `/` and a secret field or two, with nothing in it that could change the path. */
function checkPathTemplate(template: string, fields: readonly string[]): void {
  if (typeof template !== "string" || !template.startsWith("/"))
    throw new Error("A path injection starts with a slash");
  const literal = template.replace(PLACEHOLDER, (_, field: string) => {
    if (!fields.includes(field))
      throw new Error(
        `The template uses ${field}, which is not a secret field`,
      );
    return "x";
  });
  if (
    !PATH_LITERAL.test(literal) ||
    literal.endsWith("/") ||
    literal.includes("//") ||
    literal.split("/").some((part) => part === "." || part === "..")
  )
    throw new Error("A path injection is a path of plain segments");
}

/**
 * A subdomain prefix: one or more DNS labels containing at least one `{field}` placeholder and no
 * characters that could alter scheme, port, userinfo, or path.
 */
function checkHostTemplate(template: string, fields: readonly string[]): void {
  if (typeof template !== "string" || template === "")
    throw new Error("A host injection is a nonempty subdomain template");
  let placeholders = 0;
  const literal = template.replace(PLACEHOLDER, (_, field: string) => {
    if (!fields.includes(field))
      throw new Error(
        `The template uses ${field}, which is not a secret field`,
      );
    placeholders++;
    return "x";
  });
  if (placeholders === 0)
    throw new Error("A host injection uses at least one field placeholder");
  if (/[{}]/.test(literal) || !HOST_PREFIX_LITERAL.test(literal))
    throw new Error("A host injection is one or more plain DNS labels");
}

/** A single `{field}` placeholder whose option values are registered provider hostnames. */
function checkReplaceHostTemplate(
  template: string,
  fields: readonly string[],
): string {
  const match = /^\{([^{}]+)\}$/.exec(template);
  const field = match?.[1];
  if (field === undefined || !fields.includes(field))
    throw new Error(
      "A replace-mode host injection must be a single declared field placeholder",
    );
  return field;
}

function hostnamesOf(hosts: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (const host of hosts) {
    const parsed = new URL(host);
    if (parsed.port === "" && parsed.pathname === "/")
      set.add(parsed.hostname.toLowerCase());
  }
  return set;
}

function collectTemplateFields(
  template: string,
  fields: readonly string[],
  out: Set<string>,
): void {
  for (const match of template.matchAll(PLACEHOLDER)) {
    const field = match[1];
    if (field !== undefined && fields.includes(field)) out.add(field);
  }
}

/** Only `{field}` placeholders, only of declared fields; a stray brace is a mistake. */
function checkTemplate(
  template: string,
  fields: readonly string[],
  header: boolean,
): void {
  if (typeof template !== "string" || template === "")
    throw new Error("An injection value is a nonempty template");
  const literal = template.replace(PLACEHOLDER, (_, field: string) => {
    if (!fields.includes(field) && !CLOCK.has(field))
      throw new Error(
        `The template uses ${field}, which is neither a secret field nor the clock`,
      );
    return "";
  });
  if (/[{}]/.test(literal)) throw new Error("A template has a stray brace");
  if (header && !isHeaderValue(literal))
    throw new Error("A header template is not a valid header value");
}

function checkTokenExchange(
  exchange: TokenExchangeDefinition,
  fields: readonly string[],
): {
  readonly exchange: ProviderTokenExchange;
  readonly hostFields: Set<string>;
} {
  only(
    exchange,
    [
      "url",
      "hostPrefix",
      "urlBy",
      "method",
      "format",
      "query",
      "body",
      "basicAuth",
      "headers",
      "tokenField",
      "extract",
    ],
    "tokenExchange",
  );
  checkOAuthAddress(exchange.url);
  const hostFields = new Set<string>();
  if (exchange.hostPrefix !== undefined) {
    checkHostTemplate(exchange.hostPrefix, fields);
    collectTemplateFields(exchange.hostPrefix, fields, hostFields);
  }
  let urlBy: ProviderTokenExchange["urlBy"];
  if (exchange.urlBy !== undefined) {
    only(exchange.urlBy, ["field", "urls"], "tokenExchange urlBy");
    const { field, urls } = exchange.urlBy;
    if (typeof field !== "string" || !fields.includes(field))
      throw new Error("tokenExchange urlBy names a declared field");
    if (
      urls === null ||
      typeof urls !== "object" ||
      Array.isArray(urls) ||
      Object.keys(urls).length === 0
    )
      throw new Error("tokenExchange urlBy maps each value to an endpoint");
    for (const endpoint of Object.values(urls)) checkOAuthAddress(endpoint);
    urlBy = { field, urls: { ...urls } };
  }
  const method = exchange.method ?? "POST";
  if (method !== "POST" && method !== "GET")
    throw new Error("tokenExchange method is POST or GET");
  const format = exchange.format ?? "form";
  if (format !== "form" && format !== "json")
    throw new Error("tokenExchange format is form or json");
  const query: Record<string, string> = {};
  if (exchange.query !== undefined) {
    if (
      exchange.query === null ||
      typeof exchange.query !== "object" ||
      Array.isArray(exchange.query)
    )
      throw new Error("tokenExchange query maps parameter names to values");
    for (const [name, template] of Object.entries(exchange.query)) {
      if (name === "")
        throw new Error("tokenExchange query parameter name is nonempty");
      checkTemplate(template, fields, false);
      query[name] = template;
    }
  }
  const body: Record<string, string> = {};
  if (method === "GET") {
    if (exchange.body !== undefined)
      throw new Error("tokenExchange GET request cannot send a body");
    if (Object.keys(query).length === 0)
      throw new Error(
        "tokenExchange GET request requires one or more query parameters",
      );
  } else {
    if (
      exchange.body === null ||
      typeof exchange.body !== "object" ||
      Array.isArray(exchange.body) ||
      Object.keys(exchange.body).length === 0
    )
      throw new Error(
        "tokenExchange body maps one or more field names to values",
      );
    for (const [name, template] of Object.entries(exchange.body)) {
      if (name === "")
        throw new Error("tokenExchange body field name is nonempty");
      checkTemplate(template, fields, false);
      body[name] = template;
    }
  }
  let basicAuth: ProviderTokenExchange["basicAuth"];
  if (exchange.basicAuth !== undefined) {
    only(
      exchange.basicAuth,
      ["username", "password"],
      "tokenExchange basicAuth",
    );
    checkTemplate(exchange.basicAuth.username, fields, false);
    checkTemplate(exchange.basicAuth.password, fields, false);
    basicAuth = {
      username: exchange.basicAuth.username,
      password: exchange.basicAuth.password,
    };
  }
  const headers: Record<string, string> = {};
  if (exchange.headers !== undefined) {
    if (
      exchange.headers === null ||
      typeof exchange.headers !== "object" ||
      Array.isArray(exchange.headers)
    )
      throw new Error("tokenExchange headers maps header names to values");
    for (const [name, template] of Object.entries(exchange.headers)) {
      if (!isHeaderName(name))
        throw new Error(`Forbidden or invalid tokenExchange header ${name}`);
      if (basicAuth !== undefined && name.toLowerCase() === "authorization")
        throw new Error(
          "tokenExchange basicAuth cannot be combined with an Authorization header",
        );
      checkTemplate(template, fields, true);
      headers[name] = template;
    }
  }
  const tokenField = exchange.tokenField ?? "key";
  if (
    typeof tokenField !== "string" ||
    !FIELD_NAME.test(tokenField) ||
    RESERVED.has(tokenField) ||
    fields.includes(tokenField)
  )
    throw new Error(
      "tokenExchange tokenField must be a distinct simple field name",
    );
  if (typeof exchange.extract !== "function")
    throw new Error("tokenExchange extract reads the token from the response");
  return {
    exchange: {
      url: exchange.url,
      ...(exchange.hostPrefix === undefined
        ? {}
        : { hostPrefix: exchange.hostPrefix }),
      ...(urlBy === undefined ? {} : { urlBy }),
      method,
      format,
      query,
      body,
      ...(basicAuth === undefined ? {} : { basicAuth }),
      headers,
      tokenField,
      extract: exchange.extract,
    },
    hostFields,
  };
}

function checkOAuth(
  oauth: OAuthDefinition,
  fields: readonly string[],
  tokenExchange: ProviderTokenExchange | undefined,
): ProviderOAuth {
  only(
    oauth,
    [
      "app",
      "authorizeUrl",
      "tokenUrl",
      "refreshUrl",
      "scopes",
      "scopeSeparator",
      "authorizeParams",
      "appFields",
      "pkce",
      "clientAuth",
      "tokenFormat",
      "clientOwnership",
      "allowApiKey",
      "inject",
      "extractTokens",
      "account",
    ],
    "oauth",
  );
  if (typeof oauth.app !== "string" || !APP_NAME.test(oauth.app))
    throw new Error(
      "An OAuth app is named with lowercase letters, digits and hyphens",
    );
  if (
    tokenExchange === undefined &&
    (fields.length !== 1 || fields[0] !== "key")
  )
    throw new Error("With OAuth the secret is the single field key");
  for (const url of [oauth.authorizeUrl, oauth.tokenUrl])
    checkOAuthAddress(url);
  if (oauth.refreshUrl !== undefined) checkOAuthAddress(oauth.refreshUrl);
  const { scopes } = oauth;
  if (
    !Array.isArray(scopes) ||
    new Set(scopes).size !== scopes.length ||
    scopes.some(
      (scope) => typeof scope !== "string" || scope === "" || /\s/.test(scope),
    )
  )
    throw new Error("OAuth asks for distinct non-empty scopes");
  const scopeSeparator = oauth.scopeSeparator ?? " ";
  if (scopeSeparator !== " " && scopeSeparator !== ",")
    throw new Error('scopeSeparator is " " or ","');
  const params = oauth.authorizeParams ?? {};
  if (params === null || typeof params !== "object" || Array.isArray(params))
    throw new Error("authorizeParams maps names to values");
  for (const [name, value] of Object.entries(params))
    if (RESERVED_PARAMS.has(name) || name === "" || typeof value !== "string")
      throw new Error(`authorizeParams cannot set ${name}`);
  const appFields = oauth.appFields ?? [];
  if (
    !Array.isArray(appFields) ||
    new Set(appFields).size !== appFields.length ||
    appFields.some(
      (field) =>
        typeof field !== "string" ||
        !FIELD_NAME.test(field) ||
        RESERVED.has(field) ||
        STORED_FIELDS.has(field),
    )
  )
    throw new Error(
      `OAuth app fields are distinct, simple names that are not the secret's own (${[...STORED_FIELDS].join(", ")}) or the request's`,
    );
  if (oauth.pkce !== undefined && typeof oauth.pkce !== "boolean")
    throw new Error("pkce is true or false");
  if (
    oauth.clientAuth !== undefined &&
    oauth.clientAuth !== "body" &&
    oauth.clientAuth !== "basic"
  )
    throw new Error("clientAuth is body or basic");
  const tokenFormat = oauth.tokenFormat ?? "form";
  if (tokenFormat !== "form" && tokenFormat !== "json")
    throw new Error("tokenFormat is form or json");
  const clientOwnership = oauth.clientOwnership ?? "deployment";
  if (clientOwnership !== "deployment" && clientOwnership !== "team")
    throw new Error("clientOwnership is deployment or team");
  if (oauth.allowApiKey !== undefined && typeof oauth.allowApiKey !== "boolean")
    throw new Error("allowApiKey is true or false");
  if (oauth.inject !== undefined) {
    const checked = checkInjections(oauth.inject, ["key", ...appFields]);
    if (checked.hostFields.size > 0 || checked.replaceHostFields.size > 0)
      throw new Error("OAuth inject cannot inject host fields");
  }
  if (
    oauth.extractTokens !== undefined &&
    typeof oauth.extractTokens !== "function"
  )
    throw new Error("extractTokens is a function");
  const account = checkAccount(oauth.account);
  return {
    app: oauth.app,
    authorizeUrl: oauth.authorizeUrl,
    tokenUrl: oauth.tokenUrl,
    ...(oauth.refreshUrl === undefined ? {} : { refreshUrl: oauth.refreshUrl }),
    scopes: [...scopes],
    scopeSeparator,
    authorizeParams: params,
    appFields: [...appFields],
    pkce: oauth.pkce ?? true,
    clientAuth: oauth.clientAuth ?? "body",
    tokenFormat,
    clientOwnership,
    allowApiKey: oauth.allowApiKey ?? false,
    ...(oauth.inject === undefined ? {} : { inject: oauth.inject }),
    ...(oauth.extractTokens === undefined
      ? {}
      : { extractTokens: oauth.extractTokens }),
    account,
  };
}

function checkOAuthAddress(url: unknown): void {
  const parsed = typeof url === "string" ? parseAddress(url) : undefined;
  if (parsed === undefined || parsed.query !== "")
    throw new Error("An OAuth address is an https URL without a query");
}

// An OAuth connection is always someone's account, so a definition that cannot say whose would make
// connections nobody could tell apart, or repair with somebody else's.
function checkAccount(account: OAuthAccount): OAuthAccount {
  only(
    account,
    [
      "url",
      "method",
      "params",
      "headers",
      "body",
      "subject",
      "label",
      "avatar",
    ],
    "oauth account",
  );
  if (account.url !== undefined) checkOAuthAddress(account.url);
  if (account.method !== undefined) {
    if (account.url === undefined)
      throw new Error("oauth account method requires an account url");
    if (account.method !== "GET" && account.method !== "POST")
      throw new Error("oauth account method is GET or POST");
  }
  if (account.params !== undefined) {
    if (account.url === undefined)
      throw new Error("oauth account params require an account url");
    if (
      account.params === null ||
      typeof account.params !== "object" ||
      Array.isArray(account.params)
    )
      throw new Error("oauth account params maps names to values");
    for (const [name, value] of Object.entries(account.params)) {
      if (name === "" || typeof value !== "string")
        throw new Error(`oauth account params cannot set ${name}`);
    }
  }
  if (account.headers !== undefined) {
    if (account.url === undefined)
      throw new Error("oauth account headers require an account url");
    if (
      account.headers === null ||
      typeof account.headers !== "object" ||
      Array.isArray(account.headers)
    )
      throw new Error("oauth account headers maps names to values");
    for (const [name, value] of Object.entries(account.headers)) {
      if (
        !isHeaderName(name) ||
        name.toLowerCase() === "authorization" ||
        typeof value !== "string" ||
        !isHeaderValue(value)
      )
        throw new Error(`oauth account headers cannot set ${name}`);
    }
  }
  if (account.body !== undefined) {
    if (account.url === undefined || account.method !== "POST")
      throw new Error("oauth account body requires a POST account url");
  }
  for (const part of ["subject", "label"] as const) {
    if (typeof account[part] !== "function")
      throw new Error(`oauth account reads its ${part} from the account`);
  }
  if (account.avatar !== undefined && typeof account.avatar !== "function")
    throw new Error("oauth account avatar must be a function");
  return {
    ...(account.url === undefined ? {} : { url: account.url }),
    ...(account.method === undefined ? {} : { method: account.method }),
    ...(account.params === undefined ? {} : { params: { ...account.params } }),
    ...(account.headers === undefined
      ? {}
      : { headers: { ...account.headers } }),
    ...(account.body === undefined ? {} : { body: account.body }),
    subject: account.subject,
    label: account.label,
    ...(account.avatar === undefined ? {} : { avatar: account.avatar }),
  };
}

function only(value: object, allowed: readonly string[], what: string): void {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${what} is an object`);
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw new Error(`Unknown ${what} field ${key}`);
}
