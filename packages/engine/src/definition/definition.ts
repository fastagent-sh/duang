import { checkCapabilities } from "./capabilities";
import type { CapabilityId, ProviderId } from "./ids";
import { scopesOverlap } from "./match";

export type Json =
  | null
  | string
  | number
  | boolean
  | readonly Json[]
  | { readonly [key: string]: Json };
export type JsonSchema = boolean | { readonly [key: string]: Json };
export type InputSchema = {
  readonly type: "object";
  readonly properties: Readonly<Record<string, JsonSchema>>;
  readonly [keyword: string]: Json;
};
export type Effect = "read" | "write";
export type HttpMethod =
  | "GET"
  | "HEAD"
  | "OPTIONS"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE";
/** What a capability is asked with, or gives: fields by name. */
export type Fields = Readonly<Record<string, Json>>;
/**
 * An operation's input: the parameters of its request, where the provider puts them and under the
 * provider's names. Native calls on a team-paid connection may exceed the documented schema.
 * A header is under its lower-case name, and the
 * query has the operation's fixed parameters in it.
 */
export interface Input {
  readonly path: Fields;
  readonly query: Fields;
  readonly headers: Fields;
  readonly body?: Json;
}
/** The parts of a request an operation's input can have, which its schema names. */
export const INPUT_PARTS = ["path", "query", "headers", "body"] as const;
/**
 * What a definition's code may give back where JSON goes. A field or an item that is `undefined`
 * is left out, so code can write `{ q: input.q }` for a field the caller may not have given.
 */
export type JsonOut =
  | Json
  | undefined
  | readonly JsonOut[]
  | { readonly [key: string]: JsonOut };
/**
 * An operation's input as a definition's code gives it, such as a capability's mapping: a part it
 * leaves out is empty, and an `undefined` value is left out. Every value is checked before it is
 * sent: a path segment and a header are text or a number, and a query parameter is a scalar or a
 * list of them.
 */
export type InputOut = {
  /** A value for each `{name}` placeholder of the path, which is encoded as one segment. */
  readonly path?: Readonly<Record<string, JsonOut>>;
  readonly query?: Readonly<Record<string, JsonOut>>;
  readonly headers?: Readonly<Record<string, JsonOut>>;
  /** Sent as JSON. */
  readonly body?: JsonOut;
};
export interface RequestDefinition {
  readonly method: HttpMethod;
  /** The path under the base URL; `{name}` is a segment that the input's `path` fills in. */
  readonly path: string;
  readonly baseUrl?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * How `body` is serialized on the wire. Defaults to `"json"`. Set `"form"` for APIs (such as
   * Stripe) that expect `application/x-www-form-urlencoded` request bodies with bracket notation
   * for nested objects and arrays.
   */
  readonly bodyEncoding?: "json" | "form";
  /**
   * Query parameters every request of the operation carries with these values, that no input
   * changes. A native request to the operation's address must carry them too, so they also tell
   * apart operations that share one address and are chosen by a query parameter, such as
   * `engine=google_maps`.
   */
  readonly query?: Readonly<Record<string, string>>;
  /**
   * The operation is this field of a GraphQL endpoint: a POST whose JSON body is
   * `{ query, variables }`, and whose document holds one query or mutation with this one field at
   * its top. A mutation is a write. Operations of one endpoint share an address and are told apart
   * by their fields, and a native POST to the endpoint is the operation of the field and the
   * kind its document has, or an unlisted write when there is none.
   */
  readonly graphql?: { readonly field: string };
  /**
   * The operation is this method of a JSON-RPC endpoint: a POST whose JSON body is
   * `{ jsonrpc: "2.0", id, method, params }`. Operations of one endpoint share an address and are
   * told apart by their methods, and a native POST to the endpoint is the operation of the method
   * its body calls, or an unlisted write when there is none. An answer that holds an `error` is a failure whatever its
   * status says.
   */
  readonly jsonrpc?: { readonly method: string };
}
/** What a provider's response said, as the engine reads it. A body that is not JSON is its text. */
export interface ProviderResponse {
  readonly status: number;
  /** Header names are lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Json;
}

/** What a rule reads of a call: what the caller gave, and what the provider answered. */
export interface Answered {
  readonly input: Input;
  readonly response: ProviderResponse;
}

/**
 * What the provider bills a call by, in its own terms: whether it billed the call, and how much of
 * each quantity it bills by. There is no price here: what a quantity costs depends on the account
 * that pays for it, and putting a price on it is for whoever sells the call.
 */
export interface UsageDefinition {
  /** Whether the provider billed the call itself. By default, whether the status is 2xx. */
  readonly called?: (answered: Answered) => boolean;
  /** The quantities it bills by beyond the call, by name, such as results or pages. */
  readonly meters?: Readonly<Record<string, MeterDefinition>>;
}
export interface MeterDefinition {
  /** The most it can come to, from the input; `null` when the input does not bound it. */
  readonly estimate: (input: Input) => number | null;
  /** What it came to; `null` when it was not used. */
  readonly count: (answered: Answered) => number | null;
}
/**
 * Where a provider says, in its response, what it charged the account the call was made with.
 * That is the call's cost when the account is the team's own. Whatever account paid, the fields it
 * is said in are taken out of what the caller gets: a call's cost is told in one place, and when
 * someone else's account paid, what that account was charged is not the caller's to see.
 */
export interface CostDefinition {
  /** The amount; `null` when the provider did not say. */
  readonly amount: (answered: Answered) => number | null;
  /** What the amount is in: `usd`, or the provider's own unit as it names it, such as `credits`. */
  readonly unit: string;
  /**
   * The fields of the response body it is said in, each a path of member names joined by `.`,
   * where `[]` after a name goes on in each element of that array: `costDollars`, `meta.cost_usd`,
   * `tasks[].cost`. Only the member the path ends at is taken out; what is beside it stays.
   */
  readonly fields: readonly string[];
}
/**
 * How a secret goes into a request. A value is a template: `{name}` stands for a part of the
 * secret, so `Bearer {key}` is a bearer token, and `{now_ms}`, `{now_s}` and `{now_iso}` for the
 * moment the request is sent, so a request that must say when it was made can. `basic` is its own
 * form because the pair is encoded together.
 */
export type Injection =
  | {
      readonly in: "header" | "query" | "body";
      readonly name: string;
      readonly value: string;
    }
  | {
      readonly in: "basic";
      readonly username: string;
      readonly password: string;
    }
  /** The value is put before the request's path: `/{key}` makes `/<key>/api/x` of `/api/x`. */
  | { readonly in: "path"; readonly value: string }
  /**
   * Modifies the request's host using a connection routing field.
   * - `mode: "prefix"` (default): prepends one or more DNS labels before the request's host
   *   (`{shop}` makes `<shop>.myshopify.com` of `myshopify.com`).
   * - `mode: "replace"`: replaces the request's hostname with a value chosen from a required
   *   `options` allowlist of hostnames registered in `provider.hosts`.
   * Fields referenced here must not be reused in other injections because hostnames are public
   * routing identifiers, not response-redacted secrets.
   */
  | {
      readonly in: "host";
      readonly value: string;
      readonly mode?: "prefix" | "replace";
    }
  /** The value is a signature of the request, made with part of the secret. */
  | {
      readonly in: "header" | "query" | "body";
      readonly name: string;
      readonly sign: HmacSignature;
    };

/**
 * A signature that is a keyed hash of the request as it is about to be sent. Some providers ask
 * for one on every request, in place of a key that is the same each time: it proves that whoever
 * sent the request has the secret, and that the request was not changed on the way or sent again
 * later. It is made where the secret is held, and what a definition says of it is data.
 */
export interface HmacSignature {
  readonly hmac: "sha256" | "sha384" | "sha512";
  /** The part of the secret that is the key. */
  readonly secret: string;
  /** How that part is written, where it is not the text itself. Default `utf8`. */
  readonly secretEncoding?: "utf8" | "base64" | "base64url";
  /**
   * What is signed, as a template. `{method}`, `{path}` (without the query), `{query}` (without
   * the `?`), `{path_query}`, `{body}` (as it is sent, empty with none) and the clock
   * placeholders are the request's; any other `{name}` is a part of the secret.
   */
  readonly over: string;
  /** How the signature is written; `base64url-padded` keeps the `=` that `base64url` drops. */
  readonly encoding: "hex" | "base64" | "base64url" | "base64url-padded";
}
/** What a template may name beside the parts of a secret, to say when a request is sent. */
export const CLOCK_PLACEHOLDERS = ["now_ms", "now_s", "now_iso"] as const;
/** What a signed template may name of the request itself. */
export const REQUEST_PLACEHOLDERS = [
  "method",
  "path",
  "query",
  "path_query",
  "body",
] as const;
/**
 * Whose account an authorization is for. `subject` tells two accounts apart and never changes;
 * `label` is what a person recognises it by, such as an email address. Both read the account:
 * the claims of the `id_token` the token URL answered with, or, when `url` is given, what that
 * address answers when asked with the access token.
 */
export interface OAuthAccount {
  readonly url?: string;
  /** HTTP method used when fetching `url`. Default `"GET"`. */
  readonly method?: "GET" | "POST";
  /** Optional static query parameters appended to `url` when reading the account profile. */
  readonly params?: Readonly<Record<string, string>>;
  /** Optional static headers sent to `url` (e.g. `User-Agent`, `Notion-Version`). */
  readonly headers?: Readonly<Record<string, string>>;
  /** Optional JSON request body sent to `url` when `method` is `"POST"` (e.g. GraphQL viewer query). */
  readonly body?: Json;
  readonly subject: (account: Json) => Json | undefined;
  readonly label: (account: Json) => Json | undefined;
  /** Optional avatar URL (https) extracted from the account payload. */
  readonly avatar?: (account: Json) => Json | undefined;
}
export type OAuthTokenFormat = "form" | "json";
export type OAuthClientOwnership = "deployment" | "team";
export type OAuthScopeSeparator = " " | ",";

export type OAuthTokenExtractResult =
  | {
      readonly kind: "tokens";
      readonly accessToken: string;
      readonly refreshToken?: string;
      readonly expiresIn?: number;
      readonly refreshExpiresIn?: number;
      readonly scopes?: readonly string[];
      readonly idToken?: string;
    }
  | { readonly kind: "refused"; readonly error: string }
  | { readonly kind: "unavailable" };

export interface OAuthDefinition {
  /**
   * The app this provider is authorized through, by name. When `clientOwnership` is `"deployment"`
   * (default), its client id and secret belong to the deployment. When `"team"`, each team can
   * configure its own app credentials (or fall back to a deployment-wide app when one is provided).
   */
  readonly app: string;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  /** Optional dedicated URL for `refresh_token` grants when it differs from `tokenUrl` (e.g. Figma). */
  readonly refreshUrl?: string;
  /** What a connection asks for; an operation's `scopes` must be among them. */
  readonly scopes: readonly string[];
  /** Delimiter joining `scopes` in the authorize URL query string. Default `" "` (RFC 6749). */
  readonly scopeSeparator?: OAuthScopeSeparator;
  /** Extra parameters for the authorize URL, such as `access_type`. */
  readonly authorizeParams?: Readonly<Record<string, string>>;
  /**
   * What the deployment holds besides its client id and secret, by name, which every request of
   * the provider carries, such as the developer token that Google Ads asks for. Like the client
   * id and secret, their values are the deployment's and are not part of the definition. An
   * injection may use them as it uses the access token's `key`, and a deployment that lacks any
   * of them does not offer the provider.
   */
  readonly appFields?: readonly string[];
  /** Default true. */
  readonly pkce?: boolean;
  /** How the client proves itself at the token URL. Default `body`. */
  readonly clientAuth?: "body" | "basic";
  /** Token request body encoding. Default `"form"` (RFC 6749). */
  readonly tokenFormat?: OAuthTokenFormat;
  /** Who owns the OAuth client credentials. Default `"deployment"`. */
  readonly clientOwnership?: OAuthClientOwnership;
  /**
   * When true, teams can still connect this provider with a long-lived API key / PAT alongside
   * OAuth (and deployments without an OAuth app fall back seamlessly to API-key auth). Default
   * `false`.
   */
  readonly allowApiKey?: boolean;
  /**
   * Optional credential injections used specifically for OAuth connections when they differ from
   * `auth.inject` (for example Linear sends `Bearer {key}` for OAuth tokens and `{key}` for
   * personal API keys).
   */
  readonly inject?: readonly Injection[];
  /**
   * Optional custom parser for non-standard token endpoint JSON responses (such as envelope
   * responses or HTTP 200 error codes). When omitted, RFC 6749 top-level fields are read.
   */
  readonly extractTokens?: (
    body: Readonly<Record<string, Json>>,
    status: number,
  ) => OAuthTokenExtractResult;
  readonly account: OAuthAccount;
}

export interface ProviderOAuth {
  readonly app: string;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly refreshUrl?: string;
  readonly scopes: readonly string[];
  readonly scopeSeparator: OAuthScopeSeparator;
  readonly authorizeParams: Readonly<Record<string, string>>;
  readonly appFields: readonly string[];
  readonly pkce: boolean;
  readonly clientAuth: "body" | "basic";
  readonly tokenFormat: OAuthTokenFormat;
  readonly clientOwnership: OAuthClientOwnership;
  readonly allowApiKey: boolean;
  readonly inject?: readonly Injection[];
  readonly extractTokens?: (
    body: Readonly<Record<string, Json>>,
    status: number,
  ) => OAuthTokenExtractResult;
  readonly account: OAuthAccount;
}
export interface AuthFieldOption {
  readonly value: string;
  readonly label: string;
}

/** One field a team fills in when connecting a provider (secret or routing metadata). */
export interface AuthField {
  readonly name: string;
  readonly secret: boolean;
  readonly label?: string;
  readonly placeholder?: string;
  readonly options?: readonly AuthFieldOption[];
}

export type AuthFieldInput =
  | string
  | {
      readonly name: string;
      readonly secret?: boolean;
      readonly label?: string;
      readonly placeholder?: string;
      readonly options?: readonly AuthFieldOption[];
    };

export type TokenExchangeAnswer =
  | {
      readonly kind: "token";
      readonly token: string;
      /** Lifetime in seconds, when the authorization endpoint reports one. */
      readonly expiresIn?: number;
    }
  /** The stored credentials were rejected (revoked/invalid app secret, disabled app). */
  | { readonly kind: "refused" }
  /** The token endpoint returned an unexpected or transient error. */
  | { readonly kind: "unavailable" };

/** HTTP Basic authentication header template for a `tokenExchange` request. */
export interface TokenExchangeBasicAuth {
  readonly username: string;
  readonly password: string;
}

/**
 * Exchanges long-lived connection fields (such as an app ID and app secret, or OAuth2
 * client_credentials) for a short-lived access token that the vault caches and renews before expiry.
 */
export interface TokenExchangeDefinition {
  /** HTTPS token endpoint URL (without query parameters). */
  readonly url: string;
  /**
   * Optional subdomain prefix template prepended to `url`'s hostname using declared auth field(s)
   * (e.g. `"{shop}"` turns `https://myshopify.com/admin/oauth/access_token` into
   * `https://<shop>.myshopify.com/admin/oauth/access_token`). Each interpolated value must be a
   * valid RFC 1123 DNS label.
   */
  readonly hostPrefix?: string;
  /**
   * For a provider that keeps one token endpoint per data center: the endpoint is the one that
   * the connection's value of `field` names. `field` declares `options`, `urls` has exactly one
   * endpoint for each option's value, and `url` is the endpoint of the first option. A value
   * without an endpoint is refused, never sent to another.
   */
  readonly urlBy?: {
    readonly field: string;
    readonly urls: Readonly<Record<string, string>>;
  };
  /** HTTP method for the token request. Default `"POST"`. */
  readonly method?: "POST" | "GET";
  /** Request body encoding (used when `method` is `"POST"`). Default `"form"`. */
  readonly format?: "form" | "json";
  /**
   * Query parameters appended to the token request URL. Values may interpolate declared auth fields
   * using `{fieldName}` placeholders. Required when `method` is `"GET"`.
   */
  readonly query?: Readonly<Record<string, string>>;
  /**
   * Key-value pairs sent in the request body (when `method` is `"POST"`). Values may interpolate
   * declared auth fields using `{fieldName}` placeholders.
   */
  readonly body?: Readonly<Record<string, string>>;
  /**
   * Optional HTTP Basic authentication header (`Authorization: Basic ...`) whose `username` and
   * `password` templates may interpolate declared auth fields (e.g. OAuth2 `client_credentials`).
   */
  readonly basicAuth?: TokenExchangeBasicAuth;
  /** Optional extra headers sent to the token endpoint; values may interpolate `{fieldName}`. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * Secret field populated with the issued token so `inject` templates can reference it.
   * Default `"key"`.
   */
  readonly tokenField?: string;
  /** Parses the token endpoint's JSON response body and HTTP status. */
  readonly extract: (body: Json, status: number) => TokenExchangeAnswer;
}

export interface ProviderTokenExchange {
  readonly url: string;
  readonly hostPrefix?: string;
  readonly urlBy?: {
    readonly field: string;
    readonly urls: Readonly<Record<string, string>>;
  };
  readonly method: "POST" | "GET";
  readonly format: "form" | "json";
  readonly query: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, string>>;
  readonly basicAuth?: TokenExchangeBasicAuth;
  readonly headers: Readonly<Record<string, string>>;
  readonly tokenField: string;
  readonly extract: (body: Json, status: number) => TokenExchangeAnswer;
}

export interface AuthDefinition {
  /** The parts of one connection credential. A single API key is `key`, which is the default. */
  readonly fields?: readonly AuthFieldInput[];
  readonly inject?: readonly Injection[];
  /**
   * Exchanges stored connection fields (e.g. `appId` + `appSecret`) for a short-lived bearer token
   * cached and renewed automatically by the vault.
   */
  readonly tokenExchange?: TokenExchangeDefinition;
  /**
   * With OAuth, the access token plays the part of `key`, so one `inject` serves a connection
   * made either way. The client id and secret belong to the deployment, not the definition.
   */
  readonly oauth?: OAuthDefinition;
}
export interface ProviderAuth {
  readonly fields: readonly AuthField[];
  readonly inject?: readonly Injection[];
  readonly tokenExchange?: ProviderTokenExchange;
  readonly oauth?: ProviderOAuth;
}

/** What a provider's rejection of a call means, which decides who can fix it and whether to retry. */
export type FailureKind =
  | "provider_rejected"
  | "provider_unavailable"
  | "rate_limited"
  | "credential_refused"
  | "missing_scopes";
/**
 * What a response the HTTP status alone would take for a success, or misjudge, in fact is: a
 * failure of this kind, or `undefined` for one the status says right.
 */
export type FailureRule = (answered: Answered) => FailureKind | undefined;
export interface NoResultRule {
  /** The answer says there is nothing: a list that is there and empty. */
  readonly when: (answered: Answered) => boolean;
  /**
   * The answer does not hold what it would hold if it had a result or none, such as a 200 that
   * lacks the list altogether. That is the provider failing without saying so, not nothing found:
   * it is read as `provider_unavailable`, which the caller may retry, and not as a result that is
   * final. Tried after `when`.
   */
  readonly unreadable?: (answered: Answered) => boolean;
  /** The provider charges for a miss, and `inspect` says so. */
  readonly billed?: boolean;
}
/** What the caller is told to do next, from what a call gave. */
export interface NextStep {
  readonly message: string;
  readonly call?: {
    /** An operation's key, or a capability's name. */
    readonly operation: string;
    readonly input: InputOut | Readonly<Record<string, JsonOut>>;
  };
}
export type NextStepRule = (result: {
  readonly input: Input;
  readonly output: Json;
  readonly data: Json;
}) => NextStep | undefined;
export interface PaginationDefinition {
  /**
   * The input of the page after this one, as the parts of it that change: each part given takes
   * the place of this page's, whole, and the others stay. `null` when this is the last page.
   */
  readonly next: (answered: Answered) => InputOut | null;
}
/** A request to another operation of the same provider, for a task already submitted. */
export interface TaskCall<Given> {
  /** The operation's name within the provider. */
  readonly operation: string;
  readonly input: (given: Given) => InputOut;
}
/** A submitted task, as the rules that follow it read it. */
export interface Submitted {
  readonly input: Input;
  /** The task's id. */
  readonly task: string;
}
/** An operation the provider answers with a task instead of a result. */
export interface AsyncDefinition {
  /** The task's id in the submit response; `null` means the provider did not accept the task. */
  readonly task: (answered: Answered) => string | number | null | undefined;
  readonly poll: TaskCall<Submitted>;
  /** The provider's own status, which the three lists below sort. Anything else is still running. */
  readonly state: (
    polled: Submitted & { readonly response: ProviderResponse },
  ) => string | number | null | undefined;
  readonly succeeded: readonly string[];
  readonly failed: readonly string[];
  /** Failed, but the provider charged for the work done. */
  readonly billedFailure?: readonly string[];
  /** When the finished task's result has to be asked for; its response is then the result. */
  readonly result?: TaskCall<
    Submitted & { readonly response: ProviderResponse }
  >;
  /** Seconds between checks. */
  readonly interval: number;
}

/** A usage with its provider's defaults applied, so an operation can be metered on its own. */
export interface ResolvedUsage {
  readonly called?: (answered: Answered) => boolean;
  readonly meters: Readonly<Record<string, MeterDefinition>>;
}

/**
 * What an agent is told of an operation when it looks for one, and when it is about to use one.
 * None of it takes part in a call.
 */
export interface OperationMeta {
  /** What it does, in one line: the line a search for operations shows. */
  readonly summary: string;
  /** When to use it, when to use another, and what it cannot do. */
  readonly description: string;
  /** Cautions that each stand alone. */
  readonly notes?: readonly string[];
  /**
   * What of the provider's it acts on, in a few words a person reads, such as `Machines`: the
   * operations of a provider that has many are listed under it. A provider with few names none.
   */
  readonly group?: string;
}
/** What a person and an agent are told of a capability. */
export interface CapabilityMeta extends Omit<OperationMeta, "group"> {
  /** The topics it is under, the first being what it is most about. */
  readonly topics: readonly Topic[];
  /** What it is done to: the platform or kind of thing a person looks for it under, such as `bilibili`. */
  readonly subject: Subject;
  /** What it does, as a person would ask for it: a few words that start with a verb, such as "Find a work email". */
  readonly title: string;
}
/** The parts of a request, as data: what an example or a sample gives an operation. */
export interface InputData {
  readonly path?: Fields;
  readonly query?: Fields;
  readonly headers?: Fields;
  readonly body?: Json;
}
/** An input that was used and worked, for an agent to start from. */
export interface OperationExample {
  readonly input: InputData;
}
/** What a capability is asked with, for an agent to start from. */
export interface CapabilityExample {
  readonly input: Fields;
}
/**
 * What a capability is: one need an agent states in a phrase, whose answer does not depend on who
 * supplies it, which operations of different providers serve. The agent asks for the capability,
 * and the server picks an operation.
 */
export interface CapabilityDefinition {
  /** Lower-case words and numbers separated by dots, such as `people.email.find`. */
  readonly name: string;
  readonly meta: CapabilityMeta;
  /** The identity the capability is asked with; no field outside `properties` is accepted. */
  readonly input: InputSchema;
  /** What every operation that serves it gives back, in the same names. */
  readonly output: InputSchema;
  /**
   * One to three inputs. Each is answered by some operation that serves it, and each operation that
   * serves it answers one; an operation that answers an example takes what it is mapped to.
   */
  readonly examples: readonly CapabilityExample[];
}
/** A capability as loaded: plain data, the same as it was defined. */
export interface Capability extends Omit<CapabilityDefinition, "name"> {
  readonly name: CapabilityId;
}
/**
 * What a mapping gives for a question its operation does not answer, such as a chain the provider
 * does not have. A call asks the other providers instead; when none answers, the caller is told
 * each reason.
 */
export class Declined {
  constructor(
    /** The problem, in one line. */
    readonly problem: string,
    /** The field of the capability's input it is about, such as `chain`; none for the question as a whole. */
    readonly field?: string,
  ) {
    if (problem.trim() === "" || /[\r\n]/.test(problem))
      throw new Error("A reason to decline is one line");
  }
}
/** The mapping of an operation that does not answer this question: `decline("has Solana only", "chain")`. */
export const decline = (problem: string, field?: string): Declined =>
  new Declined(problem, field);
/**
 * How an operation serves a capability: the operation's input from the capability's, and the
 * capability's output from the provider's answer. A field that comes out `null` or `undefined` is
 * left out.
 */
export interface CapabilityMapping {
  /** The capability's name. */
  readonly name: string;
  /**
   * The operation's input, from what the capability was asked; or a decline, for a question the
   * operation does not answer. What it does answer, it answers whatever the values are: a value
   * it finds nothing for is a miss, not a decline.
   */
  readonly input: (asked: Fields) => InputOut | Declined;
  readonly output: (answered: {
    /** What the capability was asked. */
    readonly input: Fields;
    readonly response: ProviderResponse;
  }) => Readonly<Record<string, JsonOut>>;
}
export interface OperationDefinition {
  readonly name: string;
  readonly meta: OperationMeta;
  /** Named body fields whose contents are user data and cannot change the upper bound.
   * The full schema still applies. Never include options, selectors or sibling fields. */
  readonly costIndependentBodyFields?: readonly string[];
  /** The capability this operation serves, if any. Only an operation with a `noResult` rule can. */
  readonly capability?: CapabilityMapping;
  /** One to three inputs the operation accepts. */
  readonly examples?: readonly OperationExample[];
  readonly effect: Effect;
  /**
   * Without usage an operation is not metered, so nothing can be sold of it: only a team's own
   * connection can serve it.
   */
  readonly usage?: UsageDefinition;
  /** Where the provider says what it charged; overrides the provider's. */
  readonly cost?: CostDefinition;
  /** How this operation takes the secret, where it differs from the provider's. */
  readonly auth?: { readonly inject: readonly Injection[] };
  /** The operation works without a credential, and is free. Overrides the provider's. */
  readonly anonymous?: boolean;
  /** Tried before the provider's, the `noResult` rule and the status. */
  readonly failure?: FailureRule;
  readonly noResult?: NoResultRule;
  /** What the provider's response looks like; checked before a result is returned. */
  readonly output?: Exclude<JsonSchema, boolean>;
  readonly nextStep?: NextStepRule;
  readonly pagination?: PaginationDefinition;
  readonly async?: AsyncDefinition;
  /** OAuth scopes a connection must have granted to serve this operation. */
  readonly scopes?: readonly string[];
  /**
   * The parameters of its request, as an object schema whose properties are where they go:
   * `path`, `query`, `headers` (by lower-case name) and `body`, each under the provider's names. A
   * parameter it does not describe in the query, the headers or the body is sent as written. None
   * means the request takes no parameters.
   */
  readonly input?: InputSchema;
  readonly request: RequestDefinition;
}
/**
 * The headings a person would look under for what they want, named with the words they ask with
 * (`crypto`, not "finance"). Capabilities and catalog providers each name one or more, the first
 * being what they are most about; the management API lists the same names, and a test keeps the
 * two together.
 */
export const TOPICS = [
  "gtm",
  "seo",
  "web",
  "crypto",
  "prediction-markets",
  "stocks",
  "economy",
  "papers",
  "social",
  "cloud",
  "weather",
  "ecommerce",
  "code",
  "monitoring",
  "ads",
  "analytics",
  "payments",
  "messaging",
  "content",
  "productivity",
  "support",
] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * What capabilities are done to, as a person would name it: a platform (`tiktok`), one of its
 * products (`tiktok-shop`) or a kind of thing no platform owns (`companies`). Each capability has
 * one, and the console lists capabilities by them. Capabilities of one subject share a page, so a
 * subject is more than one capability's name: `bilibili` is four. The management API lists the same
 * names, and a test keeps the two together.
 */
export const SUBJECTS = [
  "ai-models",
  "ai-search",
  "alibaba-1688",
  "amazon",
  "app-store",
  "bilibili",
  "bluesky",
  "companies",
  "compliance",
  "creators",
  "crypto",
  "domains",
  "douyin",
  "ebay",
  "economy",
  "facebook",
  "github",
  "google-ads",
  "google-flights",
  "google-maps",
  "google-play",
  "google-search",
  "google-trends",
  "government",
  "hacker-news",
  "healthcare",
  "instagram",
  "jd",
  "jobs",
  "kuaishou",
  "legal",
  "linkedin",
  "linkedin-ads",
  "meta-ads",
  "packages",
  "papers",
  "patents",
  "people",
  "pinterest",
  "podcasts",
  "prediction-markets",
  "products",
  "reddit",
  "security",
  "seo",
  "spotify",
  "stocks",
  "taobao",
  "telegram",
  "threads",
  "tiktok",
  "tiktok-ads",
  "tiktok-shop",
  "tripadvisor",
  "trustpilot",
  "walmart",
  "weather",
  "web",
  "wechat",
  "weibo",
  "wikipedia",
  "x",
  "xiaohongshu",
  "yelp",
  "youtube",
  "zhihu",
] as const;
export type Subject = (typeof SUBJECTS)[number];

/**
 * What a provider is to a team. `data`: the world's data, which the team's key only pays for or
 * opens, so one provider can stand for another. `app`: the team's own thing, such as its site's
 * search performance or its deployments, which only the team's own account reaches and which
 * can be changed through it.
 */
export const PROVIDER_KINDS = ["data", "app"] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

/** What a person says to their agent, and what it comes to. */
export interface ProviderAsk {
  /** A sentence in their own words, which does not name the product that answers it. */
  readonly say: string;
  /** The operation of the provider that answers it, by its name: `find-email`. */
  readonly operation: string;
  /**
   * What the agent gets back, with the input it is given: a recorded answer of the provider, cut
   * short (`recorded_at` says when), or an example written in its shape (it has no date), which
   * the console says is an example.
   */
  readonly sample?: {
    readonly recorded_at?: string;
    readonly input: InputData;
    readonly body: Json;
  };
  /**
   * What an agent might say once it has the sample, written from the sample and nothing else.
   * The agent writes its own, so the console says this is an example.
   */
  readonly reply?: string;
}

/**
 * What a person or an agent is told of a provider: where a team connects an account to it, and
 * where it is looked at. None of it takes part in a call.
 */
export interface ProviderMeta {
  /** What the provider is called, which `name` (a lower-case identifier) cannot always be. */
  readonly title: string;
  /** What it is, in one line. */
  readonly summary?: string;
  /** The topics it is under, the first being what it is most about. A team's own provider has none. */
  readonly topics?: readonly Topic[];
  /** Whether it is data or an app. A provider that does not say is an app, as a team's own provider is. */
  readonly kind?: ProviderKind;
  /**
   * Its mark, as an image the definition carries: a `data:image/svg+xml;base64,` or
   * `data:image/png;base64,` address. It is not an address on the provider's site, because the
   * console loads nothing from another origin and a provider is not asked who looks at it.
   */
  readonly logo?: string;
  /** Its own website. */
  readonly homepage?: string;
  /** Its documentation of the API. */
  readonly documentation?: string;
  /**
   * What a person could say to their agent to use it: a few, each the way they would say it. The
   * console offers them to copy, and adds where to go for it.
   */
  readonly ask?: readonly ProviderAsk[];
  /**
   * What an agent cannot do with it, though a person might expect it to, such as reading a
   * secret's value: a sentence each.
   */
  readonly limits?: readonly string[];
  /** Where the provider gives out its secret, for a provider that takes one. For the person who connects it; it is not the way to connect it to a team. */
  readonly keySource?: {
    /** The page of the provider that gives it out. */
    readonly url: string;
    /** What to do there, one short instruction each. */
    readonly steps: readonly string[];
  };
}
export interface ProviderDefinition {
  readonly name: string;
  readonly meta?: ProviderMeta;
  /** The first registered base URL is the default. Overrides must name another registered base URL. */
  readonly hosts: readonly string[];
  readonly headers?: Readonly<Record<string, string>>;
  readonly auth?: AuthDefinition;
  /** Every operation works without a credential, unless it says otherwise. */
  readonly anonymous?: boolean;
  /** Tried after an operation's own, for every operation. */
  readonly failure?: FailureRule;
  /**
   * Defaults for every operation that needs a credential; an operation's own values win. One that
   * works without a credential is not billed, so it does not take them.
   */
  readonly usage?: UsageDefinition;
  /** The default for every operation that needs a credential, as `usage` is. */
  readonly cost?: CostDefinition;
  readonly operations: readonly OperationDefinition[];
}
export interface Operation
  extends Omit<OperationDefinition, "request" | "usage" | "input"> {
  /**
   * Its address (§4.2): host and path template, with what tells it apart from another operation
   * at the same address. Several operations, of different methods, can have one id.
   */
  readonly id: string;
  /** Its method and its id, which tell it from every other operation: `GET api.hunter.io/v2/email-finder`. */
  readonly key: string;
  readonly input: InputSchema;
  readonly provider: ProviderId;
  /** The operation's own rule, then the provider's. */
  readonly failure?: FailureRule;
  readonly usage?: ResolvedUsage;
  readonly request: RequestDefinition & {
    readonly baseUrl: string;
    readonly headers: Readonly<Record<string, string>>;
  };
}
export interface Provider {
  readonly name: ProviderId;
  readonly meta?: ProviderMeta;
  readonly hosts: readonly string[];
  readonly auth?: ProviderAuth;
  readonly anonymous?: boolean;
  readonly operations: readonly Operation[];
}

const EMPTY_OPERATIONS: readonly Operation[] = Object.freeze([]);

function scopeOrigin(baseUrl: string): string {
  const afterScheme = baseUrl.indexOf("://");
  const slash = afterScheme === -1 ? -1 : baseUrl.indexOf("/", afterScheme + 3);
  return slash === -1 ? baseUrl : baseUrl.slice(0, slash);
}

/**
 * A set of compiled providers, indexed for lookup. `load` only checks what spans providers and
 * trusts each provider to come from `compileProvider`, so it is cheap enough to build per team:
 * the catalog plus that team's custom providers.
 */
export class Catalog {
  readonly #providers: readonly Provider[];
  readonly #providersByName: ReadonlyMap<string, Provider>;
  readonly #capabilitiesList: readonly Capability[];
  readonly #capabilities: ReadonlyMap<string, Capability>;
  readonly #operations: ReadonlyMap<string, Operation>;
  readonly #serving: ReadonlyMap<string, readonly Operation[]>;
  private constructor(
    providers: readonly Provider[],
    capabilities: readonly Capability[],
    operations: ReadonlyMap<string, Operation>,
    providersByName: ReadonlyMap<string, Provider>,
    serving: ReadonlyMap<string, readonly Operation[]>,
  ) {
    this.#providers = providers;
    this.#providersByName = providersByName;
    this.#capabilitiesList = capabilities;
    this.#capabilities = new Map(
      capabilities.map((capability) => [capability.name, capability] as const),
    );
    this.#operations = operations;
    this.#serving = serving;
  }
  static load(
    providers: readonly Provider[],
    capabilities: readonly Capability[] = [],
  ): Catalog {
    // Compiled definitions hold code, so they are frozen where they are, not copied.
    const owned = providers;
    const ownedCapabilities = capabilities;
    const providersByName = new Map<string, Provider>();
    const operations = new Map<string, Operation>();
    const serving = new Map<string, Operation[]>();
    const scopesByOrigin = new Map<
      string,
      { provider: string; baseUrl: string }[]
    >();
    for (const provider of owned) {
      if (providersByName.has(provider.name))
        throw new Error("Duplicate provider");
      providersByName.set(provider.name, provider);
      const hosts =
        provider.hosts.length > 4 ? new Set(provider.hosts) : undefined;
      for (const baseUrl of provider.hosts) {
        const origin = scopeOrigin(baseUrl);
        let group = scopesByOrigin.get(origin);
        if (group === undefined) {
          group = [];
          scopesByOrigin.set(origin, group);
        } else {
          for (let i = 0; i < group.length; i++) {
            const scope = group[i] as { provider: string; baseUrl: string };
            if (
              scope.provider !== provider.name &&
              scopesOverlap(scope.baseUrl, baseUrl)
            ) {
              throw new Error("Provider address scopes overlap");
            }
          }
        }
        group.push({ provider: provider.name, baseUrl });
      }
      for (const operation of provider.operations) {
        if (
          operation.provider !== provider.name ||
          operation.key !== `${operation.request.method} ${operation.id}` ||
          (hosts !== undefined
            ? !hosts.has(operation.request.baseUrl)
            : !provider.hosts.includes(operation.request.baseUrl)) ||
          operations.has(operation.key)
        ) {
          throw new Error("Inconsistent compiled provider");
        }
        operations.set(operation.key, operation);
        const capName = operation.capability?.name;
        if (capName !== undefined) {
          let list = serving.get(capName);
          if (list === undefined) {
            list = [];
            serving.set(capName, list);
          }
          list.push(operation);
        }
      }
    }
    checkCapabilities(owned, ownedCapabilities);
    for (const list of serving.values()) Object.freeze(list);
    return new Catalog(
      deepFreeze(owned),
      deepFreeze(ownedCapabilities),
      operations,
      providersByName,
      serving,
    );
  }
  get providers(): readonly Provider[] {
    return this.#providers;
  }
  get capabilities(): readonly Capability[] {
    return this.#capabilitiesList;
  }
  /** The provider of a name. */
  provider(name: string): Provider | undefined {
    return this.#providersByName.get(name);
  }
  /** The operation of a key: its method and its id. */
  operation(key: string): Operation | undefined {
    return this.#operations.get(key);
  }
  capability(name: string): Capability | undefined {
    return this.#capabilities.get(name);
  }
  /** The operations that serve a capability, in the order of the providers. */
  serving(capability: string): readonly Operation[] {
    return this.#serving.get(capability) ?? EMPTY_OPERATIONS;
  }
}

const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "te",
  "trailer",
  "connection",
  "keep-alive",
  "proxy-connection",
  "upgrade",
  "forwarded",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "via",
  "proxy-authorization",
  "x-http-method-override",
  "x-method-override",
  "x-http-method",
  "x-original-url",
  "x-rewrite-url",
]);
export function isHeaderName(name: string): boolean {
  return (
    /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) &&
    !FORBIDDEN_HEADERS.has(name.toLowerCase())
  );
}
export function isHeaderValue(value: string): boolean {
  // Headers are HTTP byte strings, not arbitrary Unicode text.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127 || code > 255) return false;
  }
  return true;
}
function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object" || Object.isFrozen(value))
    return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) deepFreeze(value[i]);
  } else {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++)
      deepFreeze((value as Record<string, unknown>)[keys[i] as string]);
  }
  Object.freeze(value);
  return value;
}

/**
 * What a definition's code threw, or gave that is not what the engine takes. It says the
 * provider answered in a way the definition does not expect, or the definition is wrong; never
 * what the caller sent.
 */
export class DefinitionError extends Error {
  constructor(message: string, options?: { readonly cause?: unknown }) {
    super(message, options);
    this.name = "DefinitionError";
  }
}

/** Runs a definition's code, so that whatever it throws is a `DefinitionError`. */
export function runDefinition<T>(what: string, code: () => T): T {
  try {
    return code();
  } catch (error) {
    if (error instanceof DefinitionError) throw error;
    throw new DefinitionError(`${what} failed`, { cause: error });
  }
}

/**
 * The operations as a group of their provider's, under the name a person reads: what they act on.
 */
export function inGroup(
  group: string,
  operations: readonly OperationDefinition[],
): OperationDefinition[] {
  return operations.map((operation) => ({
    ...operation,
    meta: { ...operation.meta, group },
  }));
}

/**
 * The value at a path into JSON, or `undefined` where there is none: a name reads an object's
 * field, and a number an array's item. For definitions to read a provider's answer, whatever
 * its shape.
 */
export function at(
  value: Json | undefined,
  ...path: readonly (string | number)[]
): Json | undefined {
  let current: Json | undefined = value;
  for (const step of path) {
    if (current === null || typeof current !== "object") return undefined;
    if (Array.isArray(current)) {
      if (typeof step !== "number") return undefined;
      current = (current as readonly Json[])[step];
    } else {
      const record = current as { readonly [key: string]: Json };
      if (typeof step !== "string" || !Object.hasOwn(record, step))
        return undefined;
      current = record[step];
    }
  }
  return current;
}

/** The items of an array, or none for anything else. */
export function items(value: Json | undefined): readonly Json[] {
  return Array.isArray(value) ? (value as readonly Json[]) : [];
}

/** Whether a value has something in it: not missing, `null`, `""`, `[]` or `{}`. */
export function filled(value: Json | undefined): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (typeof value !== "object") return true;
  return Array.isArray(value)
    ? value.length > 0
    : Object.keys(value as object).length > 0;
}
