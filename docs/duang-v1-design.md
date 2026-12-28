# duang v1 core design

This document defines the target product behavior and external constraints for the self-hostable duang core. It is not an implementation-status report: code defines shipped behavior, and tests, types and the API schema must carry guarantees as they are implemented. It supersedes the core portions of the earlier `duang-draft` product and API designs.

The companion [duang-cloud design](https://github.com/fastagent-sh/duang-cloud/blob/main/docs/duang-cloud-v1-design.md) owns hosted procurement, money movement and global operations. It is private; access is not required to build, use or deploy the core. Shared API and authorization semantics are defined here, not redefined by the hosted service.

## 1. Problem and scope

Agent-heavy teams need external data from many suppliers, plus access to their own accounts and private APIs. Their agents run locally, remotely, in browser assistants, and in generated programs. Separate subscriptions and scattered credentials make access expensive to set up, difficult to revoke and hard to audit. Agents also need to distinguish suppliers whose inputs, quality and prices differ.

| Goal                                     | v1 boundary                                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Unify external access                    | Provider catalog, team connections, custom providers, team API keys, clients and call records.                                 |
| Support supplier-independent results     | Capabilities, validated provider mappings and explicit routing preferences. A self-hosted team can route with its own keys.    |
| Keep team credentials under team control | Self-hosting must not require sending provider credentials to duang-cloud. Hosted procurement is an optional integration.      |
| Identify and revoke agent access         | Named credentials, device authorization and MCP OAuth. Fine-grained per-person, per-agent and per-resource permissions are P2. |
| Share working context                    | Not v1. Call records retain caller identity, target, time and result references without introducing a context product.         |

Initial use cases are GTM research and SEO. Owners manage membership; members use calls, keys, connections and custom providers. Supplier contributors submit definitions for review. A hosted team's wallet and purchasing experience are outside this document.

## 3. Use cases and principles

| Data category                                               | Normalization and routing                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Same source, multiple resale channels, such as Google SERP  | Normalize fully; choose a suitable healthy channel and allow declared fallback.                                    |
| Different sources answering one need, such as email finding | Normalize accepted identities and core output; keep raw data available; optionally try another supplier on a miss. |
| Supplier-specific metrics, such as Moz DA                   | Keep the supplier's operation and meaning; no cross-supplier normalization.                                        |
| Generative models                                           | Share invocation and asynchronous lifecycle; route only between channels for the same model.                       |
| Team-owned accounts, such as GSC and GA                     | Fixed supplier, team connection; no procurement charge.                                                            |
| Private team APIs                                           | Team-scoped custom provider; no capability routing or procurement charge.                                          |

- A target is a capability with its input, or a request to a provider's API as the provider documents it, without its authentication. Both use the same call entry, and neither decides whose account serves it.
- Stable facts (L1) and changeable guidance (L2) are separate, in one response object.
- Human action ends the call with a link and instructions for a new call; no execution progress resumes after funding or consent. Non-interactive commands do not wait for a person.
- Put controls in the request body, not custom L1 headers. Identify the supplier and credential source in every completed receipt.
- Use standard protocols where possible: JSON Schema, RFC 9457, device authorization, OAuth, MCP and Standard Webhooks.
- Derive usage from the original response before output mapping. The engine cannot see plaintext provider credentials.
- No v1 presets, end-user subjects, delegated spending tokens, batching or contextual memory. Add caching only after call data justifies it.

## 4. Concepts and naming

| Concept                | Meaning                                                                                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capability             | Defined by duang: one need an agent states in a phrase, such as `people.email.find`, with one input and output. A call to it is served by an operation that implements it, which duang chooses.     |
| Operation              | What duang knows of one request to a provider's real API, as the provider defines it: its address and method, its parameters and response, and the rules duang adds. It can implement a capability. |
| Provider               | A service with registered hosts, where the team connects an account. Address scopes cannot belong to different providers.                                                                           |
| Topic                  | A label: a heading a person would use for what they want, such as `seo` or `crypto`. Capabilities and providers each name one or more.                                                              |
| Group                  | A label: what part of one provider an operation acts on, such as Fly's `Machines`.                                                                                                                  |
| Connection             | Team-owned API key or OAuth authorization, with account identity and state; one default per provider.                                                                                               |
| Custom provider        | Team-private address and injection definition; uses only team connections.                                                                                                                          |
| Call                   | Execution lifecycle and durable receipt, including attempts and, for a capability, an optional asynchronous wait.                                                                                   |
| File                   | Team-scoped path served through expiring upload/download URLs.                                                                                                                                      |
| Procurement credential | A deployment-supplied supplier identity, accessed only through the optional hosted boundary.                                                                                                        |

| Surface                | Convention                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| HTTP, MCP and CLI JSON | `snake_case`, for duang's own fields. A provider's parameters keep the provider's names and case.                                          |
| TypeScript definitions | `camelCase`, mapped to wire fields.                                                                                                        |
| Provider IDs           | Lowercase `kebab-case`, chosen by duang, such as `google-search-console`.                                                                  |
| Capability IDs         | Lowercase names of at least two dotted parts, such as `people.email.find`.                                                                 |
| Operation IDs          | The operation's address: host and path as the provider documents them, without the scheme, such as `api.hunter.io/v2/email-finder` (§4.2). |
| Topic IDs              | `kebab-case`, from a closed set in code.                                                                                                   |

An ID's shape says what it is, and lookup is exact and case-sensitive, not a chain of alternative interpretations: an ID with `/` is an operation, one with a `.` and no `/` is a capability, and one with neither is a provider. An operation ID contains no whitespace or control characters. Where several operations share one address, the parameters that tell them apart are part of the ID as the provider writes them, such as `serpapi.com/search.json?engine=google_maps&type=place`; a fixed parameter that tells nothing apart is not. An action at a shared endpoint, such as a GraphQL field, is named after `:`. Team custom-provider names cannot collide with catalog names. A wrong ID is answered with the IDs it is closest to, never resolved to one of them. Discovery and inspection take IDs; a call names a capability, or sends a request (§5.1).

### 4.1 Capabilities, operations and providers

```
defined by duang                           the providers' real APIs
Capability  people.email.find  ◀── implements ──  Operation  GET api.hunter.io/v2/email-finder
  one input and output                             Operation  POST app.findymail.com/api/search/name
  duang chooses which operation serves a call         as each provider defines it
                                                           │ belongs to (by host)
                                                           ▼
                                           Provider  hunter       where the team connects an account
```

An agent needs three things, and each answers one question:

| Concept    | Answers                             | Defined by   | An agent                                                                                                      |
| ---------- | ----------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------- |
| Capability | What result do I want?              | duang        | Calls it with its input; duang chooses the operation, moves to another on a miss, and gives one result shape. |
| Operation  | How do I call this provider's API?  | The provider | Reads it, then sends the provider's request through duang; duang applies what it knows of the operation.      |
| Provider   | Which service, and is it connected? | The provider | Reads its operations, connects an account, or sends a request to any of its addresses.                        |

A capability is implemented by one or more operations, which can belong to different providers. An operation belongs to the provider whose host it is on, and implements at most one capability; many implement none, such as creating a Fly app or reading an exchange's order book. A provider's API is more than its operations: a request to any of its addresses goes through duang the same way, and an operation is what duang knows of one of them.

- A capability is one need an agent states in a phrase, whose answers from different sources can stand in for each other: `keywords.volume`, not "SEO data" and not one supplier's endpoint. Every capability is callable; there is none that can only be discovered. A result whose meaning belongs to one supplier, such as Moz DA, stays that supplier's operation.
- A capability that providers implement only reads, since moving to another provider after a write would do it twice. A capability duang serves itself, such as `files.put` (§14.2), may write.
- A capability may be defined before any provider serves it, and is offered only while at least one operation does.
- A data need is a capability, even while only one provider serves it: its input and output are written for the need, so a second provider changes nothing for the agent. Account operations, such as placing an order or restarting a machine, and one supplier's own metrics are not: a person names the app, and the agent finds them through the provider or by search. So the map lists capabilities and providers, and no third kind; whether common needs go unfound there is for evaluations to show.
- Topics and groups are labels on what discovery returns and filters it can take, not concepts an agent learns. Topics are a closed set named with the words people use when they ask (`crypto`, not "finance"); the set itself is in code, and the server says with each what it is called and what is under it, since a name alone does not say. An operation is under its provider's topics. A topic with nothing in it is not shown. The set changes as evaluations and calls show how people ask. A team's own providers are listed under a heading of their own.

### 4.2 An operation is the provider's own

Agents know long-standing APIs from their documentation, and a provider's documentation applies to its operations unchanged: an operation is identified, parameterized and answered as the provider defines it. duang adds only what the provider does not give: words that help an agent choose it, examples, which answers are failures or misses, metering, the next page, its group and topics, and the capability it implements.

An operation's ID is its address, and its method is beside the ID: one address can have several methods, each an operation, as the provider's documentation lists them. Hosts are part of the address because one provider often serves the same path on several hosts, as Binance's USD-M and COIN-M futures do.

| API style                                        | Its address (the ID)                                                                                      | Its method     | A request matches it by                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------ |
| REST                                             | Host and path template: `www.googleapis.com/webmasters/v3/sites/{siteUrl}/sitemaps/{feedpath}`            | As documented  | Method and path template                                                 |
| An action named by parameters, such as `engine=` | Host, path and the parameters that tell it apart: `serpapi.com/search.json?engine=google_maps&type=place` | As documented  | Method, path and those parameters                                        |
| GraphQL                                          | Endpoint and the field: `backboard.railway.com/graphql/v2:Query.templateSearch`                           | POST           | The document's one top-level field; a document with several matches none |
| JSON-RPC                                         | Endpoint and the method: `rpc.example.com/:eth_getBalance`                                                | POST           | The body's `method`                                                      |
| A batch body, such as a list of tasks            | Host and path                                                                                             | As documented  | Method and path                                                          |
| Asynchronous: submit, status, result             | Each one's own                                                                                            | Each one's own | Each one's own                                                           |
| Server-sent events, files, form or XML bodies    | Host and path                                                                                             | As documented  | Method and path                                                          |

Its parameters are described where the provider puts them, in the path, query, headers or body, under the provider's names and case (`instId`, `series_id`, `siteUrl`), with nested and positional structure as the provider has it. Its answer is the provider's response. An action at a shared endpoint is written after `:`, as Google writes a method on a resource (`index:inspect`), and not after `#`: an ID put in a URL without encoding loses what follows `#` without a sign, while a lost `&` leaves an ID that is not found and is answered with the closest ones. An ID is only ever looked up whole, so a REST path that has a `:` of its own is not read as one. Signing changes how a request is authenticated, not the operation. WebSockets and webhooks are not request and answer, and are not operations.

- **Pagination is the provider's.** A caller sets the provider's own page parameters. For an operation that pages, duang also gives the next page's request, ready to send.
- **An asynchronous API is its operations.** A request to the submitting operation returns what the provider answered to the submission, such as a task ID; the agent then requests the status and result operations as the provider documents them. duang waits for a result only for a capability (§9.2).

## 5. Agent and HTTP surfaces

| Action   | MCP        | CLI                                                                               | HTTP                  |
| -------- | ---------- | --------------------------------------------------------------------------------- | --------------------- |
| Discover | `discover` | `duang discover [--topic] [--provider] [--group]`                                 | `GET /v1/discover`    |
| Inspect  | `inspect`  | `duang inspect <id>`                                                              | `GET /v1/inspect?id=` |
| Call     | `call`     | `duang call <capability> --input …`, or `duang call [-X METHOD] <url> [--data …]` | `POST /v1/calls`      |
| Get call | `get_call` | `duang calls get <call_id>`                                                       | `GET /v1/calls/{id}`  |

Each action is one endpoint on every surface: the MCP tools and CLI commands are made from the same OpenAPI operations. Over HTTP an ID is URL-encoded in `id`, as any query value is, such as `GET /v1/inspect?id=serpapi.com%2Fsearch.json%3Fengine%3Dgoogle_maps%26type%3Dplace`; MCP and the CLI take it as it is. `discover` lists, `inspect` describes one provider, capability or operation, `call` runs and `get_call` reads a call again. §12 defines what discovery returns. The transparent proxy (§14.1) sends the same requests as plain HTTP.

How a call is written never decides whose account serves it or whether it is sold: every call, whether to a capability, a request or the proxy, goes through the same credential selection (§6) and the deployment's configuration (§8.3).

Writes use `call` too: whether a call writes is its capability's `effect`, or its matched operation's, which `discover` and `inspect` show, or for a request that matches none its method. A write without an `idempotency_key` is `invalid_input`, since a write sent twice is done twice. duang does not approve writes: every operation is described the same way, by its `effect` and its description, and the agent judges when a person should confirm before it acts.

`GET /v1/calls` and `duang calls list` serve call history. Members, credentials, connections and other setup belong in management surfaces, not additional MCP tools. Custom-provider registration is available through the console and CLI. Balance and top-up are hosted additions.

### 5.1 Invocation

A call has exactly one target: `capability` with `input`, or `request`.

```json
{
  "capability": "people.email.find",
  "input": { "full_name": "Jane Doe", "domain": "reddit.com" },
  "routing": {
    "providers": ["findymail", "hunter"],
    "fallback": true
  },
  "max_cost_usd": "0.05",
  "idempotency_key": "leads-1107:row-17",
  "metadata": { "session": "research-001" }
}
```

```json
{
  "request": {
    "method": "PUT",
    "url": "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/sitemaps/https%3A%2F%2Fexample.com%2Fsitemap.xml"
  },
  "idempotency_key": "submit-sitemap-oct"
}
```

```json
{
  "request": {
    "method": "POST",
    "url": "https://backboard.railway.com/graphql/v2",
    "body": {
      "query": "query { templateSearch(query: \"postgres\", first: 5) { edges { node { name code } } } }"
    }
  }
}
```

A request is the provider's request as its documentation writes it, without its authentication: duang selects the connection, puts the credential where the provider takes it, and signs the request when the provider requires a signature. Which parts are authentication is the provider definition's `auth`; a request that carries a credential or a signature itself is `invalid_input`, naming the field.

| Field             | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capability`      | A capability ID, with `input` as its schema says.                                                                                                                                                                                                                                                                                                                                                                                               |
| `request`         | `method` (default `GET`), a complete `url` on a registered host, optional `query` merged with the URL's, optional `headers`, and `body` (JSON or text) or `body_base64` for binary.                                                                                                                                                                                                                                                             |
| `routing`         | Capability calls only. `providers` fixes exact candidate order; `fallback` defaults to true. `allow_ignored_filters` lists capability filters explicitly allowed to be relaxed, default none. Routing elsewhere is `invalid_input`.                                                                                                                                                                                                             |
| `cursor`          | Capability calls only. The `next_cursor` of a result, for the page after it: the call carries the `capability` and `input` of the one that gave it, and is asked of the operation that gave it, whatever `routing` says. A cursor of another question, or one no call gave, is `invalid_input` at `/cursor`, and nothing is sent. A result has `next_cursor` only when the operation that answered pages: a string, or `null` on the last page. |
| `account`         | Request calls only: the team account id to use for that provider when multiple accounts are connected with no manual default. An account that is not this team's, or not the provider's, is `invalid_input`.                                                                                                                                                                                                                                    |
| `max_cost_usd`    | The most a call may hold before it is sent, from what its input allows (it is not the most it can be charged: a call that used more than it held is charged what it used), default $1 and team-configurable; accepts a decimal string or number. No wallet debit occurs in the standalone core.                                                                                                                                                 |
| `idempotency_key` | Recognize repeats for 24 hours; do not execute or charge again. Different input under the same key is `invalid_input`; an in-flight duplicate is `idempotency_conflict`.                                                                                                                                                                                                                                                                        |
| `include`         | `data` includes raw supplier data on capability results; `next_step` requests L2 guidance for HTTP.                                                                                                                                                                                                                                                                                                                                             |
| `metadata`        | Up to five string pairs; keys match `[a-z0-9_]{1,32}`, values have at most 128 characters. Retain, echo, filter and export; never use for control. `session` groups work.                                                                                                                                                                                                                                                                       |

A request's result for an operation that pages carries `next_page`, the request for the following page, which the caller sends as a new call with its own cost ceiling and idempotency key. Retry a page with that page's key; use a new key for another page. The ceiling is per page, not for the whole iteration.

### 5.2 Requests to a provider's API

Match registered catalog and team-provider base URLs by the longest valid prefix; an unmatched address is `unknown_provider`. Headers cannot carry routing controls such as `Host` and `X-Forwarded-*`.

A request is then matched to an operation as §4.2 says for its style. When it matches one, duang knows what it does: the parameters the operation describes are validated against its schema, with field errors as JSON Pointer paths into the request such as `/request/query/instId`, while a parameter it does not describe is sent as written, since the provider and not duang's description is the authority on its API; its effect is the operation's, and its answer is classified, metered and paged by the operation's rules. When it matches none, it is sent as written: GET, HEAD and OPTIONS are reads and other methods writes, and a response is `succeeded` whatever it says (§9). Either way the provider's status, safe headers and body are in the result.

## 6. Connections and credential selection

Every call selects credentials the same way, whether it names a capability, sends a request or comes through the proxy. For each attempt, in this order:

1. The explicitly requested team account (`account` on request calls).
2. The provider's manually chosen default team account, or the sole live team account when only one exists. When multiple live accounts exist with no manual default, selection stops with `invalid_input` and `alternatives` listing the available account ids.
3. A verified, free anonymous route.
4. The deployment's own supplier account, when the deployment's configuration offers it for this target (§8.3). An upstream idempotency key sent with such an account is namespaced by team.
5. Otherwise `needs_user_action` with `kind: "connect_account"`.

A named or default account that is expired, revoked, deleted or missing scopes stops selection. Never switch to another account or a paid credential merely because the chosen identity cannot serve the request. The receipt identifies the actual credential source.

All members can create, rename, choose defaults and delete connections; record the actor. Adding a connection never auto-sets a default: a sole live account is used automatically, while multiple accounts require an explicit `account` or a manually set default. Connections are shared with the entire team, including personal accounts connected by a member; the consent page must say so. v1 accepts that sharing model. Resources such as GSC `site_url` remain inputs, not separately modeled access lists. If the selected account cannot access a resource, return the supplier refusal and applicable connection alternatives rather than choosing another identity.

Missing connections and reauthorization both return a browser link. Reauthorization includes `connection`; lack of a connection does not. `inspect` can return the same action proactively. The person following the link must authenticate as a team member. OAuth and key entry happen in the browser, never in agent chat. Reuse a pending connection link for the same team/provider. The link keeps what the latest call sent to it asked for, a capability or a method and an address without its query, and the page says it, so that the person can tell what their agent was doing. After consent, call with the original input and a new idempotency key; the old key replays the ended call, never resumes it. A replay's link may have run out; the MCP tool's text says so and does not give the link to a client to open, and says to call again under a new key. No connect-polling tool is needed.

## 7. Custom providers

Team members register a name, base URL, credential fields and injection format (header, query, Basic or body). Secrets are saved as connections, not provider definitions. Address scopes cannot overlap catalog providers or another custom provider in the same team. Only that team sees the provider; it has no anonymous or procurement route and never serves a capability.

P0 supports registration and requests to the provider's addresses. A member can also give a team's provider the operations of an OpenAPI 3.0 or 3.1 document, from the console: each path and method of the document is an operation at its address (§4.2), with its parameters where the document puts them; GET/HEAD are reads and other methods writes, unless the member marks a POST operation as read. An operation that cannot be sent as the document describes is skipped with the reason. What is kept is data, and the one function that checks a request against it is the engine's, so a team supplies no code. Custom operations are synchronous, classify by HTTP status, do not declare output schemas, and return supplier data without capability normalization. An operation's first OpenAPI tag is its group. P1 adds manual operation definitions and import from the CLI.

```sh
duang providers add acme-api --base-url https://api.acme.internal --auth 'header:Authorization=Bearer {key}'
duang providers import acme-api --openapi ./openapi.yaml
duang call 'https://api.acme.internal/orders?status=open&limit=50'
```

Check address policy before registration probes; then test reachability and credentials and reject invalid providers. Hosted deployments prohibit private addresses; self-hosting permits only administrator-configured private ranges. Members cannot expand policy. Recheck actual destinations on every call.

## 8. Catalog and execution definitions

### 8.1 Provider and operation definitions

| Provider field | Purpose                                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `meta` | The provider's ID, display name, summary, description, homepage, documentation and one or more topics from the closed set.                                                               |
| `hosts`        | Non-overlapping registered address scopes and base URLs.                                                                                                                                 |
| `auth`         | Credential shape and injection, including a signature of the request that the credential service makes; optional OAuth configuration. Deployment secrets are not part of the definition. |
| `usage`        | Default metering: whether a call was billed and the quantities it is billed by. No prices.                                                                                               |
| `cost`         | Default for where the supplier reports what it charged; see §8.3.                                                                                                                        |
| Defaults       | Timeouts, headers and notes inherited unless an operation overrides them.                                                                                                                |

| Operation field                                  | Purpose                                                                                                                                                                                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                           | A key for the definition's own use. The operation's ID is its address (§4.2), so a provider that moves an operation makes a new one, and a release ID lock prevents an address from changing silently.                                         |
| `meta.summary`, `meta.description`, `meta.notes` | Discovery summary, complete agent-facing purpose/limits and individual cautions.                                                                                                                                                               |
| `meta.group`                                     | What part of the provider it acts on; required on every operation of a provider whose operations exceed the discovery budget (§12).                                                                                                            |
| `effect`                                         | `read` or `write`.                                                                                                                                                                                                                             |
| `request`, `input`                               | Method, base URL and path template, any parameter or body field that names the action, a GraphQL field; and a schema of the parameters by where the provider puts them, under the provider's names.                                            |
| `output`                                         | Optional schema, checked before returning mapped output.                                                                                                                                                                                       |
| `usage`                                          | Operation-specific meters: a bound from the input and a count from the response for each.                                                                                                                                                      |
| `cost`                                           | Where the supplier reports what it charged, when it differs from the provider's default.                                                                                                                                                       |
| `capability`                                     | The capability it implements, with two mappings: the operation's request from the capability's input, and the capability's output from the supplier's answer.                                                                                  |
| `no_result`                                      | Supplier miss semantics (`when`: the answer says there is nothing; optional `unreadable`: a success status that lacks what it would hold, read as `provider_unavailable`, not as a miss); mandatory for an operation that serves a capability. |
| `next_steps`                                     | Conditional reminder and optional follow-up call.                                                                                                                                                                                              |
| `pagination`                                     | Read the supplier's next-page information from the answer and give the next page's request.                                                                                                                                                    |
| `async`                                          | For an operation that submits work: its status and result operations, terminal states and billable failure states. Used when a capability call waits on it (§9.2); a request to it returns the submission's answer.                            |
| `test`                                           | Cheap test request and a recorded fixture.                                                                                                                                                                                                     |

Capability mappings must be easy for an agent to author, but human-reviewed before release. Descriptions explain when to use an operation and when to use another. Generated operations take their group from the source's tags or sections; which capability a generated operation serves may be proposed by a model offline from the list of capabilities, and is reviewed like any mapping. Nothing in discovery calls a model at runtime.

### 8.2 Code and compilation

Operations are TypeScript in this repository, built and deployed with the server. What is fixed is data: names, words, schemas, examples, method, path and fixed query. What depends on the input or the answer is code: how a capability's input becomes an operation's request, what a failure or a miss looks like, the next page, the capability mappings, metering and whose account an OAuth connection is. Code is pure: it gets the validated input or the received response and returns a value; it never sees a credential and performs no I/O. The engine checks what code gives before using it (a path segment, header, query value or body that cannot be sent is `invalid_input`; one the code could not have meant fails the definition), and compiling runs each operation's examples through its code. No definition is loaded as data at runtime, so there is no runtime `eval` or `new Function`. Team-authored custom providers have no operations and supply no code. Execution is:

1. Validate the capability's input and map it to the operation's request, or match a request to its operation and validate it.
2. Have a credential-free request.
3. Ask the credential service to inject and send.
4. Decode JSON or preserve text.
5. Compute usage from the original response.
6. Map and validate output.

The same definitions support local developer credentials, offline CI fixture replay and online credential-service execution. Record fixtures without credentials or request headers, trim them, and replay without network access. Live supplier tests require explicit credentials and otherwise skip. Compare public OpenAPI changes regularly; provide one reference supplier and authoring instructions. Imported definitions retain upstream copyright, license and source commit.

### 8.3 Metering, not wallet accounting

A definition meters a call in the supplier's own quantities: whether the supplier billed the call, and how much of each named meter (results, pages, or a quantity the supplier reports) it used. It carries no price, because what a quantity costs depends on the account that pays for it. Before dispatch the core bounds each meter from the input; an unbounded meter is exposed, not guessed. After the response, and before output mapping, it counts each meter from the original response, including on non-2xx. A request that matches no operation has no meters; only what the supplier reports it charged (`cost`) is known of it.

A definition can also say where the supplier reports what it charged (`cost`: an amount, the supplier's unit such as `usd` or `credits`, and the response fields it is said in). When the team's own account paid, that is the call's cost, told as the supplier told it. Whatever account paid, those fields are taken out of what the caller gets, so a call's cost is told in one place and what a deployment's account was charged is never shown to the team it served.

The core also classifies each attempt: succeeded, a miss (and whether the operation discloses that the supplier bills it), a failure caused by the caller, the supplier or duang, or an unknown outcome. These are facts about the supplier's API, which only the definition can read.

Money is the deployment's, and so is the choice of what its own supplier accounts serve, which is configuration and not how a call is written. Through hooks the core tells the deployment what it knows of an attempt: the capability, the matched operation or none, its effect, the bounds of its meters, and afterwards the usage, outcome and what the supplier reported it charged; and it asks whether the deployment's account serves the attempt, how much to reserve and how much to charge. A deployment's account used for a request that matches no operation acts in an account the deployment owns, as written by the caller, so a deployment should offer its accounts only for what it priced, which is the default; one that offers more decides how to bound and price it. The core never computes a price. It enforces what the shared contract promises callers: an attempt is charged what it used, even when that is more than it reserved, and what is reserved for all attempts together never exceeds `max_cost_usd`, a failure caused by the supplier or duang is never charged, a miss is charged only when disclosed, and an unknown outcome stays unsettled without resubmission. It does not own a prepaid wallet, Stripe integration or a money ledger. Team connections and anonymous calls are not charged by the deployment.

### 8.4 Capability definitions and routing

A capability defines its name, title, summary, description and topics; its effect, which is `read` unless duang serves it itself (§4.1); accepted identity combinations (for example name plus domain, or LinkedIn URL), derivations, core output fields, miss semantics and optional next-step rules; and one to three example inputs, each answered by some operation serving it, and each operation answering one. An operation serves it through its `capability` mappings; a mapping declines a question its operation does not answer, such as a chain the provider does not have, and a call asks the others. Each reason is reported when none answers.

At load time, use each operation's test request and fixture to verify capability-to-operation request and supplier-to-capability output mappings. Invalid mappings cannot route, though requests to the operation remain possible. A capability no valid mapping serves is not offered.

Require validated mappings supporting requested capability filters. Skip unsupported candidates; if none fit, return `invalid_input`. Relax only filters explicitly named in `routing.allow_ignored_filters`; actual omissions appear in `served_by.ignored_filters`.

An explicit `routing.providers` fixes exact order: skip unavailable candidates but never rerank by connection, health score or price. Without it, prefer team connections, input fit, health and expected cost per hit; skip `outage`. Fallback respects caller controls and recovery semantics, ends at success/exhaustion/the total ceiling and records each attempt. Invalid or ambiguous team credentials stop rather than falling through to procurement. Unknown dispatched outcomes are not safe refusals to retry. A request that never left, because the connection was refused or the provider's name did not resolve, is not one: it is `provider_unavailable`, the next provider is asked and the attempt counts against the provider's health.

If continuing requires funds or repaired consent, end with charges, attempts and the reason; do not save resumable progress. After human action use a new call/key, optionally selecting untried suppliers to avoid repeated charged lookups.

Start with `people.email.find`, `people.email.verify` and `google.serp.organic`, then use the same process for the remaining P0 capabilities:

- GTM: `people.email.find`, `people.email.verify`, `people.phone.find`, `people.enrich`, `people.search`, `companies.enrich`, `companies.search`.
- SEO: `google.serp.organic`, `google.serp.maps`, `google.keywords.volume`, `google.keywords.ideas`.

GSC and GA are team-account operations; unique metrics remain supplier operations, and the rest of a supplier's API is available as its operations or natively. Adding a capability means defining it, adding provider mappings, passing replay checks, comparing real inputs and supplier performance, and human review. Procurement availability additionally depends on cloud supplier agreements, not on whether the core can invoke it with a team connection.

## 9. Result contract (L1)

The external `state` discriminator is a closed union. It must be represented in OpenAPI and generated types, rather than making every response field optional.

| State               | Required facts                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `succeeded`         | A capability's output, or the provider's answer to a request: as the matched operation's rules read it, or for a request that matches none, any response; `served_by`, `cost` and content or explicit expiry. |
| `no_result`         | A capability call, or a request whose operation says what a miss is: `served_by`, `cost`. A disclosed supplier miss may have a cost.                                                                          |
| `pending`           | A capability call only: `poll_after_s`, `expires_at`; reserved funds when applicable.                                                                                                                         |
| `needs_user_action` | `user_action`; the call has ended. Preserve charges/attempts incurred before human action became necessary.                                                                                                   |
| `failed`            | Structured `error`.                                                                                                                                                                                           |

| Field                     | Meaning                                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `call_id`                 | `call_`-prefixed identifier.                                                                                                                                                                            |
| `capability` or `request` | Echo the target; URLs exclude credential-bearing query strings.                                                                                                                                         |
| `output`                  | Normalized capability result.                                                                                                                                                                           |
| `data`                    | The provider's answer for a request; opt-in raw data for capabilities.                                                                                                                                  |
| `served_by`               | Supplier, the matched operation's ID and method, and `connection`, `duang` or `anonymous` identity. Connection use includes its ID and account identity; ignored filters are disclosed.                 |
| `attempts`                | Default on routed capability results only: each supplier, outcome, charge and, with a team connection, what the supplier said it charged.                                                               |
| `cost`                    | `charged_usd` (what the deployment charged); `reserved_usd` only while pending; `balance_usd` only where a wallet exists; `provider_charges`, what suppliers said they charged the team's own accounts. |
| `http`                    | Supplier status and safe headers, for requests. Strip hop-by-hop headers and `Set-Cookie`.                                                                                                              |
| `metadata`                | Echo caller metadata.                                                                                                                                                                                   |
| `truncated`               | Reserved: returned/total items and a complete-result download URL valid for 24 hours, once results need cutting (§12).                                                                                  |

The result of a request whose operation pages also has `next_page`: the next page's request, or `null` when pagination ends. It is not called `next`, which in a list is a cursor. It is a request like any other, sent as a new call. Capability calls do not page.

External USD amounts are decimal strings with at most six fractional digits; internal amounts are integer micro-USD. Every completed receipt shows supplier provenance. Result content is retained separately from the durable receipt; expiration must be explicit rather than implying the original call had no result.

```json
{
  "state": "succeeded",
  "call_id": "call_example",
  "request": {
    "method": "GET",
    "url": "https://api.hunter.io/v2/email-finder?domain=reddit.com&full_name=Jane%20Doe"
  },
  "http": { "status": 200, "headers": { "content-type": "application/json" } },
  "data": { "data": { "email": "jane.doe@example.com", "score": 97 } },
  "served_by": {
    "provider": "hunter",
    "operation": "api.hunter.io/v2/email-finder",
    "method": "GET",
    "credential": "connection",
    "connection": "connection-id",
    "account": "ops@acme.example"
  },
  "cost": { "charged_usd": "0" }
}
```

This is a wire shape, not serialization of internal objects. A request's result always keeps the provider's status, safe headers and body in `http`/`data`, including non-2xx and business errors inside HTTP 200. For a request that matches an operation, its rules decide the `state`: a refusal it recognizes is `failed` with `provider_rejected`, a miss is `no_result`, and the provider's answer is still in `data`. For a request that matches none, `state: "succeeded"` means a response was obtained, not business success, and no business-failure or miss rule applies. Only duang refusal/transport issues become duang errors or human action; billing is independent.

### 9.1 Errors and human action

Errors include `code`, `recovery`, `scope` and, where relevant, charge disclosure, retry delay, field diagnostics, alternatives, spelling suggestions and redacted supplier status/response. Recovery is one of `fix_input`, `retry`, `switch_provider`, `ask_human`, `check_outcome`; scope is `request`, `provider` or `duang`.

| Code                                                     | Recovery                     | POST call HTTP                                                                                      |
| -------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `invalid_input`                                          | `fix_input`                  | 422; malformed JSON is 400.                                                                         |
| `unknown_operation`, `unknown_provider`                  | `fix_input`                  | 404.                                                                                                |
| `provider_rejected`, `cost_limit_exceeded`, `not_priced` | `fix_input`                  | 422.                                                                                                |
| `provider_unavailable`                                   | `switch_provider` or `retry` | 503.                                                                                                |
| `all_providers_failed`                                   | `retry`                      | 503.                                                                                                |
| `rate_limited`                                           | `retry`                      | 429, with retry delay.                                                                              |
| `idempotency_conflict`                                   | `retry`                      | 409.                                                                                                |
| `internal_error`                                         | `retry`                      | 500.                                                                                                |
| `not_permitted`                                          | `ask_human`                  | 403.                                                                                                |
| `outcome_unknown`                                        | `check_outcome`              | 504; the call stays as it ended: its idempotency identity gives it back and does not send it again. |
| `call_expired`                                           | `retry`                      | A result in `get_call`, not a POST response.                                                        |

For a request, `provider_rejected` asks the caller to fix it, not hide it by switching suppliers. Unknown outcomes may already have executed and require recovery, not blind resubmission. Nothing duang can read later says whether one did, so the MCP answer tells the model to make a call that only reads again as a new call, and for one that writes to look at what the provider has now before it is made again under a new idempotency key.

A `user_action` contains `kind`, `url`, `expires_at`, plus `provider`, optional `connection` and, when the team has connected an account that cannot be used, `reason` (`credential_refused`, `authorization_revoked`, `missing_scopes`, `expired` or `deleted`) for provider consent, so that whoever is asked can be told why they are asked again:

| Kind              | Meaning                                                                 | HTTP |
| ----------------- | ----------------------------------------------------------------------- | ---- |
| `connect_account` | Missing, expired, revoked or insufficiently scoped provider connection. | 403. |
| `top_up`          | Optional hosted wallet cannot fund the estimate.                        | 402. |

A missing or revoked duang credential is not a `user_action`: every endpoint answers 401, and a server that does not know who is asking has no link to give. MCP's 401 carries the `WWW-Authenticate` challenge that starts a client's sign-in. The CLI, which can start one, answers `sign_in` with instructions itself (§13.3).

Share pending provider-connection links for the same team/provider, not device-login grants between clients. Pre-dispatch human action has no charge; after executed attempts report existing charges. Start a new call with original input and a new idempotency key; the old key replays the ended result. Guidance cannot promise resume and must warn of repeated lookups. Core remains useful without a hosted wallet.

### 9.2 Asynchronous calls and recovery

A provider's asynchronous API is its operations (§4.2): a request to the submitting operation returns the provider's answer to the submission, and the agent requests the status and result operations as the provider documents them. duang waits only for a capability call served by such an operation, which its definition's `async` describes: the caller then polls duang, not the provider's protocol. `pending` supplies the next poll time and a maximum deadline; query at most once per interval even when multiple clients read the call.

Wait at most 24 hours from submission. Unobserved completion expires as `call_expired` without caller charge; expiry does not prove non-execution and never resubmits automatically. Retain content for 24 hours from observed completion and saved result, and the credential-free receipt long-term. Hosted procurement may require background polling to settle funds even when the caller leaves. Polling is not another paid call.

Durable call/idempotency state and per-attempt facts must support process failure, unknown dispatch results and safe recovery without duplicate supplier submissions. Money reconciliation belongs to the hosted adapter. Calls, supplier submission IDs and results belong to the team. Verify ownership before shared-credential polls/downloads across operation, native and proxy paths; unknown ownership fails closed. Native team-credential async scope remains explicit in §21.

## 10. Guidance (L2)

`next_step` supplies at most one action for a pause, failure or matching operation/capability reminder. It can contain `message`, an optional next call (a `capability` with `input`, or a `request`, as `call` takes them), and a CLI-only `command` generated from it. Facts such as `output.verified` remain in L1; reminders such as verifying an email before sending belong to definition rules and L2. A call that needs a person and one whose outcome is unknown always have one: the first says why an account cannot be used when it is known and gives the link, or says that the link has expired when the call is read, or repeated under its key, after it ran out; the second says what a caller can do when nothing duang reads later can settle it. Asking for guidance is not part of what is asked, so a call repeated under its idempotency key is the same call with or without it.

A request that matches no operation receives no business-rule guidance, only guidance for duang refusal/transport issues. Guidance is otherwise a pure rendering of L1 plus definitions. It does not query storage, and clients must not parse its wording as a contract. CLI and MCP include it by default; HTTP/SDK require `include: ["next_step"]`. Tool output schemas mark it optional and non-contractual; SDKs do not generate detailed guidance types.

## 11. Entry-point conventions

OpenAPI is the intended shared source for wire types, MCP schemas and CLI parameters. Do not create independent protocol definitions in each client. The call discriminator is `state`; numeric `status` is reserved for HTTP Problem Details.

### 11.1 HTTP

Use `Authorization: Bearer <duang key>`; team identity comes from the key. `DUANG_API_URL` selects hosted or self-hosted origin. Call POST codes follow §9; a capability call left waiting is 202 with `Location` and `Retry-After`. A request that obtained a provider response returns HTTP 200 L1 with the supplier's `http.status`, unless its matched operation's rules make it `failed`, which follows §9.1; the transparent proxy uses supplier status directly. Reading an existing authorized call is 200 even if its stored outcome failed; missing/unauthorized records do not become successful reads. Pending reads include retry timing and support `wait_s` up to 60 seconds.

Lists use opaque `cursor` and `limit`, returning `next`. Call failures target `application/problem+json` (RFC 9457), with `type: https://duang.example/errors/<code>`, `title`, numeric HTTP `status` and `detail`. `state`, `call_id`, `error` and other L1 facts are extensions. Callers branch on `state`, never Problem Details `status`; a provider's response is never rewritten as a duang problem. L1 uses standard headers rather than custom controls. This target call envelope does not silently change Better Auth's own responses or the management API's error format.

### 11.2 CLI

| Mode                | stdout (exit 0 only)                          | stderr (non-zero exit + diagnostics)                             |
| ------------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `--json`            | One L1 JSON object with optional `next_step`. | One error JSON object on non-zero exit; `--verbose` diagnostics. |
| Default             | Readable summary and next step.               | Readable error on non-zero exit; progress at a terminal.         |
| `--jq <expression>` | Selected value only on exit 0.                | Complete result JSON on non-zero exit.                           |

What is written is text unless JSON is asked for with `--json` or `--jq`, at a terminal or not: `duang discover | grep hacker` reads what a person reads. Whether stdout is a terminal decides only whether a command waits for a person and shows progress, and whether text has colors. A program or agent that reads what a command writes passes `--json` (or `--jq`).

On non-zero exit, `stdout` is always empty so piped consumers (`duang ... --json | jq`) never parse an error payload as data. The server is `--api-url`, then `DUANG_API_URL`, then the server the machine last signed in to while its device key is kept (an agent's shell keeps no environment from one command to the next), then `https://api.duang.ai`. A key given in `DUANG_API_KEY` is never sent to the server last signed in to: without a server named, it goes to `https://api.duang.ai`. `duang login --check <ticket>` checks at the server the ticket was made for. An explicit empty `--api-url ""` or invalid value fails without falling back. Non-TTY commands do not prompt or read stdin implicitly; `--input -` and `--input @file` opt in. A request is written as curl writes one: the URL as the argument, with `-X/--method` (default GET), `-H/--header`, `-d/--data`, and optional `--account <id>`; a capability is its ID as the argument, with `--input`. An argument starting with `https://` is a request. Built-in `--jq` does not require a system jq installation. `duang accounts list [--provider <name>]` lists connected team accounts (`GET /v1/accounts`).

Calls wait at most 60 seconds by default (`--wait`); `--no-wait` (or `--wait 0`) returns immediately. `duang calls get <id> --wait [seconds]` continues waiting (default 60s). Interrupting a wait (`SIGINT`/`SIGTERM`) reports the `call_id` to `stderr` and exits with `130`. `--save <file>` writes complete content and is required for binary results when supported. `duang manifest` returns the machine-readable command/flag/type/exit-code/example tree.

| Data-command outcome                             | Exit |
| ------------------------------------------------ | ---- |
| Success, no result, or `--no-wait` pending       | 0.   |
| Command usage error                              | 2.   |
| `fix_input`                                      | 3.   |
| Human action or `ask_human`                      | 4.   |
| Retry/switch supplier                            | 5.   |
| Waiting timed out while the call remains pending | 6.   |
| Interrupted while waiting (`SIGINT`/`SIGTERM`)   | 130. |
| Other errors, including an unknown outcome       | 1.   |

Shell scripts should stop on pauses or waiting timeouts instead of treating missing data as success. JSON `state` and recovery are more specific than exit codes. Device sign-in command semantics are defined separately in §13.3.

### 11.3 MCP and SDK

MCP exposes `discover`, `inspect`, `call`, `get_call`, with input/output schemas. Return the same JSON in `structuredContent` and serialized `content`; only `failed` sets `isError: true`. Every tool but `call` has `readOnlyHint`; `call` can write, and has `openWorldHint`. Use URL-mode elicitation for provider consent where supported, otherwise `user_action`; use MCP Tasks where supported, otherwise `get_call`. MCP authorization is in §13.4.

`call` takes `capability` with `input`, or `request` with an optional `account`. Its input schema is one flat object, because clients handle a top-level `oneOf` unevenly, and the server requires exactly one target. Its description says that a request is the provider's request as documented, without its authentication. The `discover` tool says that calling it without arguments shows everything the team can use.

TypeScript and Python SDKs are P1, generated from OpenAPI with a discriminated result union. Fixable input and human action have distinct exceptions. Retry temporary errors twice using the same automatically generated idempotency key; unknown-outcome handling must preserve the no-blind-resubmission rule. `call()` returns a handle; `wait(timeout)` raises a waiting-timeout exception with that handle. Pagination iterators require explicit opt-in; each page is a separate cost-limited call and native pagination is never automatic. Provide decimal-string amounts in TypeScript, Decimal in Python and an explicit integer-micro-USD accessor.

## 12. Discovery and health

Discovery answers two questions for an agent: what this team can get here, and which one to call. The agent's model chooses; the server lays the catalog (§4.1) out a level at a time for it to read, and neither searches nor calls a model. A search would decide for the agent what is relevant, and any way of matching words misses some of what it should find.

The catalog has four levels, and `discover` gives one of them by what it is asked: `topic`, `provider`, `group` with its `provider`, or nothing. A capability and an operation have nothing below them, and `inspect` describes them.

| Request             | Level                                                                                                                                                                                                        | Level below it                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Nothing             | The topics (title, summary), and the team's own providers, which are under none.                                                                                                                             | Each topic's capabilities (ID, title, `state`) and providers (name, title, `kind`, `state`). |
| `topic`             | What it is (title, summary), its capabilities (ID, title, summary, `state`, the providers serving it) and its providers (name, title, summary, `kind`, `state`, optional `account_count`).                   | None: each provider says how many groups or operations it has.                               |
| `provider`          | What the provider is: summary, topics, `kind`, `state`, limits, hosts and documentation, its connected `accounts` and key source, and health; and its groups, or its operations when it does not group them. | Each group's operations.                                                                     |
| `provider`, `group` | The group's operations.                                                                                                                                                                                      | None.                                                                                        |

Each operation it lists is its ID (the address) and method, with its summary and its effect; `inspect` gives the rest.

What can be called says whether it can be called now, on every level that lists it, since what to choose depends on it: a provider's `kind` (`data` or `app`) and `state` (`connected`, `stopped`, `free`, `deployment`, `not_connected`), and a capability's `state` (`ready`, `needs_attention`, `not_set_up`). They are what the console shows a person, from the same computation. A capability nothing could serve is not listed at all; one that a team must first connect an account for is listed as `not_set_up`.

The levels are the catalog's: whether a provider is listed by group is whether it groups its operations, not how many it has. What depends on size is only whether the level below comes along. Each answer gives the level asked for whole, and the level below it too when all of that fits within one budget; otherwise none of it, and each item says how many it has below it (`capability_count`, `provider_count`, `group_count`, `operation_count`), so that an answer has one shape or the other and an agent need not tell which items came with what is below them. The root and a topic are the exceptions. The root also says which team asks (`team`: `id`, `name`, and `balance_usd` where the deployment keeps a balance), because a person acting for a team through a client otherwise cannot tell which one it is. The root gives what is under each topic by what a choice among them is made by, its name, title and `state`, and leaves each one's summary to its topic: the summaries of the whole catalog are well beyond the budget, while the names and titles fit it, and a topic's name alone says nothing an agent can choose by. A topic's providers never come with their groups or operations, since an agent looking at a topic looks for a capability, and the operations of every provider under it, which fit the budget often, were most of what it read (about 29 KB of 31 KB for `web`). The budget is one constant, what MCP clients pass to the model whole by default at the smallest of them: about 10k tokens, since Codex cuts a tool's output there and Claude Code warns above it. It follows the clients, not the model's context. A level must itself fit: a provider whose operations exceed the budget gives every operation a group (§8.1), and each topic and each provider's groups fit, which the catalog's tests check. A list of operations, the one level that grows without bound, is paged with `limit` (default 50, at most 200, within the budget) and `next`.

`inspect` describes one capability or operation.

| Object     | Content                                                                                                                                                                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capability | Input and output schemas, one to three examples, notes, and the operations serving it with price, expected cost per hit, success samples, health and p50; asynchronous work also shows p95.                                                                                                                                       |
| Operation  | Its address and each of its methods, with the parameters by where they go, the response schema, one to three real example requests (without authentication) and answers, notes, effect, group, the capability it implements, for a submitting operation its status and result operations, connected `accounts`, price and health. |

Each operation serving a capability, and each method of an operation, says its `access`: whose account a call is made with and whether it can be made now (`free`, `deployment_account`, `team_account`, `choose_account`, `connect_first`, `reconnect_first`), since a `price` of `null` says only that nothing is charged here. A price says `charged_by`: `call` when a billed call is charged what is shown, `use` when the call is charged what the provider counted of it, at most what is shown, which is the hold (a page read by its tokens is held for a very long page).

Call results are not cut yet. When results above what clients pass on whole become a problem, they will be cut with a complete-result download URL (`truncated`, §9).

Within a capability, rank by usable inputs, observed health/hit rate with sample size, then price. A charged miss makes expected cost per hit more useful than unit price. Production integrations discover at development time rather than adding runtime discovery to every call.

Operation/provider health is `healthy`, `degraded` or `outage`, derived from the instance's own attempts of the last hour; periodic probes are optional later. A provider is `healthy` until it is seen to fail: little or no traffic is no evidence against it, and neither call counts nor rates are shown, so discovery never discloses a deployment's traffic. Only the provider's own failures count (no answer, an error of its own, its limits on the deployment's account); a refused input, a team's own account, a request that matches no operation and duang's own errors do not, so no team can make a provider look down to others. A team's own providers are not measured, since their names are unique only within a team. Latency (p50/p95) is not shown yet. Once routing uses health, it skips `outage` with a cooldown after which calls are let through again, and prefers `healthy` only when the caller has not fixed supplier order. The core uses instance-local observations; an optional external source can supplement them without making cloud statistics mandatory. Hosted aggregation and default global ordering belong to duang-cloud.

## 13. Identity, teams and authorization

### 13.1 Ownership and permissions

Owners manage members and can do everything members can. Members invoke operations, manage team keys/connections, register providers and view call history. Wallet management is a hosted owner capability, not a standalone core requirement.

Team API keys have names, revocation and creation/revocation audit. Plaintext is shown only at issuance. Format: `duang_` for normal keys or `duang_test_` for P1 fixtures, then 32 base62 random characters and six base62 CRC32 checksum characters. The checksum catches copying mistakes without a database query and supports secret scanning; it is not authentication by itself.

Manually created team keys, connections and custom providers are team assets; their creator is audit identity, not ownership. CLI device keys and MCP authorizations additionally bind the approving user and selected team. They provide full invocation access without v1 per-operation or per-device scope restrictions, but no browser management or owner privileges.

Removing a member revokes their browser sessions and, for the team they leave, their device keys, MCP authorizations/access/refresh tokens and unredeemed approvals. Preserve manually created team keys and other team assets, and preserve authorizations for other teams. Call records identify the key or MCP grant and retain the issuing user/device binding where applicable. The full permission model remains P2: base permissions, member/credential intersection, supplier/account grants, connection access lists, credential-use scopes, proxy/management permissions, presets and per-key limits. Team-owned service accounts are also P2, not a v1 identity.

### 13.2 Better Auth and core-owned behavior

Use Better Auth in-process with the instance database: social login and `emailOTP` for people; `organization` with owner/member roles; team-owned `api-key`; device authorization and MCP/OAuth support for clients. Do not replace team-key verification with a paid external identity lookup on every call.

The core owns checksum generation, audit events, credential-origin bindings, team consent, issuance and revocation. Better Auth's standalone device session is not itself the CLI team credential. Verify plugin APIs against the pinned release, rather than assuming current documentation matches it.

Browser consent binds the initiating client, approving user and team. Device/client labels are untrusted display text. Credential issuance, revocation and member removal share a transaction/locking boundary so removal cannot race redemption into leaving usable access. Recheck membership at issuance and on every user-bound request. The console distinguishes device keys and MCP grants from manual team keys. Users can revoke their own authorizations, owners can revoke for their team, and existing team-key management permissions still apply to device keys. Do not infer revocation policy from the creator audit field.

### 13.3 CLI sign-in and device credentials

Use one device flow for local terminals, SSH, containers and remote agents. Opening a local browser is a convenience, not a separate loopback-callback protocol. Google/GitHub OAuth authenticates the person within the browser flow; it does not deliver a CLI credential.

| Command                                           | Behavior                                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `duang login` in a TTY                            | Start authorization, try the browser, show link/code and poll until authorized, denied or expired.                                                                       |
| Non-TTY `duang login`, or `duang login --request` | Immediately return the ticket (one JSON object with `--json`); no prompts, polling or browser launch.                                                                    |
| `duang login --request --open`                    | Same non-blocking request with an explicit browser-launch attempt on the CLI host. Always return link/code and report launch failure without losing the pending request. |
| `duang login --check <ticket>`                    | Check once at the permitted interval; redeem and securely save the device key before success.                                                                            |
| `duang logout`                                    | Revoke the local device key, then remove it. If revocation fails, report failure and retain the record for retry. Do not revoke or modify environment-provided keys.     |

The request returns `status: "pending"`, an opaque local `ticket`, `verification_uri`, optional `verification_uri_complete`, `user_code`, `expires_at` and `interval` seconds. Store the secret `device_code` privately; a ticket is a local reference bound to that code and exact API origin, not a remotely redeemable API credential. Never put device codes or issued credentials in browser URLs, stdout, logs or agent messages.

1. Open duang's verification page. Sign in with Google, GitHub or email if needed; an existing session skips sign-in, not consent.
2. Show the user code and device label. Ask the person to verify the request is theirs; a complete link can prefill the code but never auto-approve.
3. Let them choose a team and explicitly approve or deny full invocation access. Neither the active browser team nor a CLI hint is consent. With no team, offer creation and return to consent.
4. Bind approval to this request, user and team. Switching teams requires another authorization.
5. On redemption recheck membership and issue one named device key bound to user/team/grant. Never return the person's session or sign-in supplier tokens to the CLI.

| Check status | Action                                                                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`    | No credential; return the next permitted check time so an agent can do other work.                                                              |
| `authorized` | Key durably saved; return team ID/name and key ID, never the secret. A repeated local check returns saved metadata without issuing another key. |
| `denied`     | Consent denied or approved team access withdrawn before redemption; stop, and require new consent to restart.                                   |
| `expired`    | Stop; start another request only if the user still wants access.                                                                                |

Map `authorization_pending`, `access_denied`, `expired_token` to those states. `slow_down` adds at least five seconds to the polling interval; network failures back off without becoming approval/denial. The server controls expiry/minimum interval, rate-limits code entry and refuses expired/consumed grants. Persist polling limits across separate check processes.

Request creation, pending checks and saved authorization exit 0 as login-state operations; denial/expiry exit 4, network failures 5, storage failures 1. Do not report `authorized` until the credential is saved. Issuance and grant consumption are atomic; a consumed grant cannot issue another key. If the response or local secret is lost, report failure, revoke the unclaimed key through the console and authorize again; the server cannot reveal the original plaintext.

Use the OS credential store where available or user-only storage (directories `0700`, files `0600`, equivalent ACLs elsewhere); refuse insecure storage. Bind credentials/tickets to the API origin and never forward them to another `DUANG_API_URL` or across a redirect. `DUANG_API_KEY` takes precedence over stored credentials; an invalid explicit key fails without falling back. Data commands never start browser authorization implicitly; missing/revoked access returns `sign_in` with environment-key or device-login instructions.

### 13.4 MCP authorization

MCP uses authorization code flow with PKCE, not CLI device tickets. Its client opens the authorization page; the person signs in, selects a team and explicitly approves full invocation access. An existing session does not auto-approve a client. A sole team may be preselected but still needs confirmation.

Bind tokens to client, user, team and authorization. Switching teams needs new consent. The MCP client stores/refreshes tokens; never put tokens in tool output or chat. Redirect validation, PKCE, resource/audience checks and metadata follow the MCP/OAuth integration, not an arbitrary agent-supplied `callbackURL`.

Every request checks active authorization and continuing team membership even if the token remains cryptographically valid. Revocation invalidates access and refresh for subsequent requests; refresh cannot revive it. Already-dispatched calls are not undone. Grants for other teams remain independent.

### 13.5 Provider consent is separate

| Authorization       | Holder and purpose                                                               |
| ------------------- | -------------------------------------------------------------------------------- |
| Browser sign-in     | Person's duang session; sign-in supplier tokens remain encrypted in Better Auth. |
| CLI/MCP consent     | Client's duang access for one team, stored by the CLI/MCP client.                |
| Provider connection | Team's supplier key/token held only by the credential service.                   |

An authenticated agent lacking GSC access receives `connect_account`, not another CLI login. A team member completes provider consent, then the agent retries with its existing duang credential. Google sign-in does not implicitly authorize GSC; team sharing and connection/default rules remain those of §6.

## 14. Transparent proxy and files

### 14.1 Transparent proxy (P1)

`ANY /v1/proxy/{host}/{path}` takes the same request a `call` sends (§5.1), as plain HTTP: its address is the operation's (§4.2), it is matched to operations and served by the same credential selection (§6) and deployment configuration (§8.3), and it returns the supplier's status, safe headers and body directly, with a `Duang-Call-Id` receipt. An SDK points its base URL at `/v1/proxy/{host}` and works unchanged. It has no routing, normalization or L2 guidance.

The duang key occupies the supplier's documented credential location (header/query/Basic/body), not an additional control field. Check test-key prefixes before normal prefixes, validate checksums, then replace with actual credentials. Do not accept a caller-supplied supplier key. Unsupported `connection`, per-call cost override and idempotency controls are absent; use the team default and team cost ceiling. The duang key in that location, and a signature an SDK computed, are replaced: the SDK cannot be told to leave them out, unlike a `call` request (§5.1). A write is not refused for lacking a duang idempotency key, and a provider's own idempotency header, such as Stripe's `Idempotency-Key`, passes through to it.

Duang-originated errors use RFC 9457 with duang's error namespace. Supplier 3xx are not followed and remain supplier responses. Remove hop-by-hop headers, redact echoed secrets, and check destinations at dispatch. Both surfaces share call records, identifying proxy calls with `surface: "proxy"`. The proxy does not normalize business outcomes or pagination. Check team call/result ownership and redact credentials in URLs, headers and bodies before gateway/application/monitoring/call-record logging.

### 14.2 Files (P1)

| Capability     | Effect | Input / result                                                                                            |
| -------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `files.put`    | write  | Path, byte size, optional content type; return upload URL/expiry. Upload directly, not through call JSON. |
| `files.get`    | read   | Path and TTL (`1h`, `1d`, `7d`, `30d`, default `1h`); return download URL/expiry.                         |
| `files.list`   | read   | Prefix/cursor; return paths, sizes, types and modified times.                                             |
| `files.move`   | write  | From/to paths.                                                                                            |
| `files.delete` | write  | Path.                                                                                                     |

Paths are unique within a team; all team members/keys share access. Do not automatically delete files. URLs contain no duang key, expire and can be used by anyone holding them; use short TTLs when sending to suppliers. These are capabilities that duang serves itself, with no provider behind them. CLI conveniences (`files put/get/ls/rm`) invoke these capabilities, then transfer content. Hosted quota/pricing is defined by cloud; self-hosting does not require a hosted storage subscription.

## 15. Security and privacy constraints

Provider plaintext is confined to the credential service. Use envelope encryption and tenant-specific data keys; keep KMS replaceable (cloud KMS, Vault or local key) for self-hosting. The credential service injects/sends, does not execute user code and does not expose stored secrets to agents, members or owners. Execution hooks have no secret access.

A deployment's own supplier account that serves a request matching no operation acts, as the caller wrote it, in an account the deployment owns: it could read that account's data or change its settings. The default configuration offers deployment accounts only for what the deployment priced (§8.3).

duang does not approve writes (§5). An agent that runs unattended has no person to confirm with, and content an agent reads, from a web page or a supplier's answer, can carry instructions meant to make it write. The agent's own judgment is the defense against both; deployments and teams should know it.

Validate policy before registration probes and on every dispatch, including DNS rebinding/private-address resolution. Hosted deployments prohibit private destinations; self-hosting permits only administrator-approved ranges. Redirects cannot leak credentials. Redact echoed secrets in supplier responses and errors, including known encoded forms; never retain credentials in requests, receipts, audit or logs. Files and signed URLs retain the access constraints in §14.

Team-credential cache results, if implemented, remain scoped to the connection. An optional deployment cache may share procurement results only when supplier licensing allows it; global cache policy lives in cloud. `served_by` preserves data-source provenance, including for GDPR Article 14 workflows. Hosting-specific abuse detection and resale permissions do not weaken core isolation.

## 16. Optional hosted integration and distribution boundary

The self-hostable server is source available under FSL-1.1-ALv2, additionally Apache 2.0 on each version's second anniversary; FSL is not an OSI-approved open-source license. Clients, engine, provider/capability definitions and skills are MIT. Preserve imported notices. Do not make self-hosting depend on a private repository.

The dependency direction is duang-cloud to published duang packages, never the reverse. Core extension boundaries carry credential selection, bounded estimates, usage/settlement evidence and optional health inputs. The hosted adapter supplies procurement identities and wallet side effects; it must use the same call, target, recovery and client protocols rather than creating a parallel public API. Exact adapter signatures belong in code when implemented.

Without procurement configured, the core serves team connections and free routes and requests a connection when neither works. Optional P1 upstream procurement can call duang-cloud's `POST /v1/calls` with a cloud team key; do not send team provider secrets upstream. Optional global statistics supplement local observations. Clients select the origin through `DUANG_API_URL`; a self-hosted deployment gets catalog changes with the server it deploys.

## 17. Feedback, testing environment and delivery

P1 test keys replay operation fixtures, without procurement or charges. Agreed inputs trigger pause, rate-limit and other states so integrations can test recovery. Use a separate test-key configuration.

Provider/schema issues are reported in the public repository with operation ID, call ID, expected and observed behavior, not raw private inputs, outputs or credentials. An agent asks before filing under the person's account; without `gh`, provide a prefilled link. Also measure discovery misses, failures and no-result outcomes automatically.

Distribution includes `/llms.txt`, a skill limited to onboarding (target at most 40 lines), a one-command CLI install, MCP with OAuth, Claude Code integration and `.well-known/skills`. Rules belong in contracts and results rather than a long skill. Public capability examples can compare observed suppliers; hosted publication and commercial pricing are cloud concerns.

## 18. Delivery sequence

| Phase | Core scope                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0    | Definition/compiler/engine, offline replay and stable IDs; capability mappings and initial GTM/SEO coverage; read-only HTTP then CLI/skill then MCP; L1/L2 and error/exit mappings; connections/defaults and custom native providers; identity/team/key/device/MCP consent; durable records, idempotency, async/recovery; local health, team call/result isolation and pagination; security baseline, signing and hosted extension boundary. |
| P1    | Writes through `call`, files, transparent proxy, manual custom operations and CLI OpenAPI import, fixture environment, justified caching, signed webhooks (`call.completed`, `connection.*` and hosted balance events), TS/Python SDKs, code generation, optional probes and upstream procurement, secret-scanning integration.                                                                                                              |
| P2    | Base permissions, member/credential intersection, connection/supplier/account grants, proxy/management permissions, team-owned service accounts, presets, per-key limits and batch calls. Hosted spend enforcement remains a cloud concern.                                                                                                                                                                                                  |
| P3    | A separately designed shared-context layer.                                                                                                                                                                                                                                                                                                                                                                                                  |

Before expansion, build roughly 30 agent evaluation cases. Implement HTTP first, CLI/skill next for coding-agent teams, then MCP for browser assistants. Prove the initial capability/mapping process before adding the rest; do not reduce catalog goals to a permanent prototype. Evaluate Monid-derived definitions independently; supply one reference authoring path, not placeholder packages.

## 19. Validation

| Area                 | Evidence                                                                                                                                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent usability      | Claude Code and Codex, MCP and CLI; all data categories, native calls, pauses, failures and async; compare baseline tools. Measure completion, calls, tokens, avoidable spend and stuck/repeated attempts.                                                            |
| Programmer usability | Generate SDKs with two generators; agents write backend/script integrations using only docs. Require a discriminated `state` union and no dependence on guidance wording.                                                                                             |
| Discovery            | Offline and in CI: every level and every `inspect` answer within the budget. With agents: the right capability or operation reached by going through the levels, for what people ask in providers' examples and past misses, and in other languages, such as Chinese. |
| Catalog authoring    | Capability/provider coverage, time to add a capability, rejected mapping fixtures and human review.                                                                                                                                                                   |
| Identity             | Existing/new browser session, explicit consent, team selection/no-team path, deny/expiry, local/remote CLI, lost delivery/storage errors, revocation/member-removal races and credential non-disclosure.                                                              |
| Core execution       | Replay real fixtures, prove unsafe dispatch/secret exposure is rejected, test idempotency/concurrent reads, process failure and async recovery under the target Worker runtime.                                                                                       |

Types, tests, schema and mechanically enforceable boundaries become the implementation guarantees. Hosted financial reconciliation and commercial metrics are validated in the companion design.

## 20. Rejected alternatives

| Alternative                                                                                            | Reason                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fallback parsing of target IDs                                                                         | Ambiguous target and charging behavior; an ID's shape says whether it is a capability, an operation or a provider, and lookup is exact.                                  |
| Dot-only supplier/operation IDs                                                                        | No clear boundary; an ID's `/` is what says it is an operation, and a capability's dots what say it is one.                                                              |
| HTTP-location-grouped input for capabilities                                                           | A capability's input is duang's, made for the need; an operation's parameters are where the provider puts them, since an agent writes its request.                       |
| Native requests disguised as `<provider>/request`                                                      | Invents operations and requires supplier lookup before using a documented URL.                                                                                           |
| `tool` target field or endpoint/platform-account vocabulary                                            | Collides with MCP and HTTP terms; use operation and connection.                                                                                                          |
| One MCP tool per operation                                                                             | Team-dependent, potentially huge tool lists; keep one discover/inspect/call path. Specialized generated tools may be additive later.                                     |
| Code Mode / executing agent programs server-side                                                       | Adds untrusted execution near credentials; native requests cover long-tail needs.                                                                                        |
| Custom request-control headers                                                                         | Invisible to tool schemas and independently reimplemented in clients.                                                                                                    |
| A separate public/private `scope` field on operations                                                  | Derivable from available connections, anonymous eligibility and procurement pricing.                                                                                     |
| Mandatory explicit connection, or only use a default when exactly one exists                           | Breaks scripts when a second connection is added; use a stable default.                                                                                                  |
| Connection identity embedded in operation ID                                                           | Team-dependent IDs cannot be reused.                                                                                                                                     |
| Owner-only connection creation                                                                         | No current requirement; all members can connect.                                                                                                                         |
| Fine-grained subjects/access lists, scoped tokens, presets, spend sub-tokens or batching in P0         | Deferred to P2; record caller keys now without inventing a full permission product.                                                                                      |
| End-user subjects/hard budgets                                                                         | Application developers can attribute calls with IDs, cost and metadata.                                                                                                  |
| Ignore team credentials or require a connector for every URL                                           | Excludes team accounts and delays long-tail native access.                                                                                                               |
| Team-submitted hook code                                                                               | Executes untrusted code; only data and built-ins for custom providers.                                                                                                   |
| External hosted identity on every key check                                                            | Extra latency, availability dependency and cost; local identity also enables transactional revocation.                                                                   |
| Separate MCP/CLI proxy tool                                                                            | Native requests reuse `call`, and writes do too.                                                                                                                         |
| Custom providers restricted forever to native requests                                                 | Their operations also need discovery, validation and effect annotations.                                                                                                 |
| Guidance in L1 types or only stderr                                                                    | Text changes break callers; merged/lost stderr breaks JSON or loses recovery.                                                                                            |
| Data-command pause/wait timeout exits 0                                                                | Scripts continue without results. Login-state commands are a separate contract.                                                                                          |
| Human-action HTTP 200                                                                                  | Standard HTTP error handling cannot detect the pause.                                                                                                                    |
| One exit per recovery, or shell-reserved high exits                                                    | Unnecessary distinction for scripts; keep JSON recovery and a small exit map.                                                                                            |
| Floating-point money, external micro-units or all-optional results                                     | Poor reconciliation/usability and weak generated types.                                                                                                                  |
| Normalize all frequent operations                                                                      | Source inputs and meanings differ; normalize only shared-source/capability cases.                                                                                        |
| Hidden supplier choice                                                                                 | Preference, provenance and audit require visibility.                                                                                                                     |
| Separate connect/account/feedback tools                                                                | Connection links/retry, inspect/receipts and GitHub already cover them.                                                                                                  |
| `call_read` plus `call_write`                                                                          | Whether a call writes is its operation's `effect`, shown by `discover` and `inspect`.                                                                                    |
| `search`, `describe`, or objectless `get`                                                              | Ambiguous with web search/discover/inspect; use workflow-specific names.                                                                                                 |
| First-class `session_id`, `dry_run`, quoted state, multiple next actions                               | Metadata, inspect prices, cost ceilings and one next step cover the current need.                                                                                        |
| L1 warnings/caveats/suggestions or guidance keys `agent`/`next`/`hint`/`advice`                        | Facts stay structured; use non-contractual `next_step`, while `next` is the list cursor.                                                                                 |
| Reserved funds on success, get-call pagination or opt-in attempts                                      | Reserved funds only while pending; use full-result links; capability attempts are included by default.                                                                   |
| Separate `reconnect_account`                                                                           | Use `connect_account` with a connection reference.                                                                                                                       |
| AGPL server, permissive server or only open connector definitions                                      | Respect enterprise self-hosting needs while protecting the hosted service; FSL server plus MIT clients/definitions.                                                      |
| Custom Apache-plus-restrictions license or delaying publication until P0                               | Use a standard source-available license and permit self-hosting/contribution from the start.                                                                             |
| `job`, capability "contract", `catalog/`, `packages/contract`                                          | Avoid collisions and duplicated mappings; use capabilities, their mappings, separate providers/capabilities and API schema.                                              |
| `task` for a capability                                                                                | MCP Tasks is asynchronous work in the same tool results; MCP `capabilities` is only negotiated at connection and never reaches a model.                                  |
| Async `task` response object / `task_expired`                                                          | MCP owns the word for asynchronous work; use poll/expiry fields and `call_expired`.                                                                                      |
| Capabilities that can only be discovered, not called                                                   | An agent would have to learn which IDs are callable; every capability is callable, and a meaning one supplier owns stays its operation.                                  |
| Mechanical approval of writes: separate read/write tools, elicitation or team switches                 | Operations describe themselves one way, and the agent judges when to ask a person; see §15 for what that leaves.                                                         |
| A search in `discover`                                                                                 | Matching words decides for the agent what is relevant and misses what it should find; the agent reads the levels and chooses, a level costing one call.                  |
| Ranking discovery with a model in the server                                                           | Latency, a dependency and queries sent to a third party; the agent's own model chooses from the map. Revisit if evaluations need it.                                     |
| Facet tags on operations instead of capabilities                                                       | Words and mappings would repeat on every operation; a capability says them once for all its suppliers.                                                                   |
| Aliases or translations on capabilities                                                                | Agents rephrase and translate.                                                                                                                                           |
| Taxonomy topic names such as `finance`, `research`, `devops`, or provider `category`/`kind` for agents | Topics use the words people ask with; several providers mix public data and account operations, so per-operation credential need says what a provider-level kind cannot. |
| Discovery as REST resources (`/v1/operations`, `/v1/providers`)                                        | One endpoint per action keeps HTTP, MCP and CLI one-to-one.                                                                                                              |
| `duang/` in front of capability IDs                                                                    | Made duang look like a provider; a capability is duang's own, and its ID's shape says so.                                                                                |
| Renaming providers' operations and parameters                                                          | Agents know long-standing APIs from their documentation; an operation keeps the provider's names, and friendly names belong to capabilities.                             |
| One concept for capabilities and operations                                                            | Hides that a capability is duang's abstraction and an operation the provider's real API that implements it.                                                              |
| Waiting inside a provider's asynchronous operation                                                     | An agent knows the provider's own submit, status and result operations; duang waits only for capability calls.                                                           |
| Operation calls in a duang format, an ID with flattened input                                          | A request to the provider's API already says it, as the provider documents it; two ways to say one request would make the agent translate.                               |
| An opaque duang page cursor                                                                            | The next page is the next request, which the agent sends like any other, and the provider's page parameters stay its own.                                                |
| `#` before an action at a shared endpoint                                                              | An ID put in a URL without encoding would lose what follows `#` silently and inspect the endpoint instead; `:` is kept.                                                  |
| `<provider>/<path>` operation IDs                                                                      | One provider serves the same path on several hosts, such as Binance's USD-M and COIN-M futures; the host is part of the address.                                         |
| The method in an operation's ID                                                                        | HTTP puts the method beside the address, and a request already carries it.                                                                                               |
| A request that carries the provider's credentials or signature                                         | Credentials live in duang, which adds and signs; a request that carries them is refused, naming the field, rather than having them removed.                              |
| Whose account serves a call, or whether it is sold, decided by how the call is written                 | Calling and paying are separate: every call goes through the same credential selection and the deployment's configuration.                                               |
| Definition `miss`/`advice` or provider `proxy` field                                                   | Align with outcomes: `no_result`, `next_steps`, `native_requests`.                                                                                                       |
| `duang_live_`, `dk_`, `sk-` key prefixes                                                               | Normal keys need no live marker; distinct `duang_` supports recognition and scanning.                                                                                    |

Hosted-only decisions about supplier resale, commercial pricing and global data are owned by duang-cloud, not copied here.

## 21. Open questions and preserved contract differences

Keep remaining questions explicit rather than resolving them incidentally:

- Specify native team-credential asynchronous submission behavior alongside deployment-credential tracking, preserving received-response semantics and team ownership checks.
- Binary responses are a target feature; safe-response handling currently accepts a narrower media set. Decide binary transport/download behavior and whether results enter file storage without weakening response safety.
- Confirm device/MCP integration against the pinned Better Auth release, including the server-side exchange to a device key; plugin installation alone does not establish team consent.
- Tune the health thresholds (`packages/server/src/discovery/health.ts`) with observed data; defer latency budgets until measured requirements exist.
- Evaluate whether a connection service such as Nango helps provider OAuth, independently of person sign-in.
- Verify which MCP result representation reaches each model in evaluations.
- Topics are a judgment until calls show how people ask; revise them from evaluations and call records. Decide when the map itself needs another level, beyond what the budget folds.
- Improve the summaries of generated operations, which agents choose by.
- Compare, in evaluations, capability IDs as dotted names (`people.email.find`) with verb phrases (`find-work-email`).
- Revisit Agent Auth, fine-grained external-resource permissions and SSO/SCIM distribution only when their P2/customer requirements exist.

Supplier agreements, cache resale licensing, hosted storage pricing and global-statistics access pricing are cloud questions. Record future implementation work in issues, not a second implementation inventory here.

## 22. References

- treg repository (`superdesigndev/treg`, 2026-10-29): integration, skill and architecture materials; Monid (`monid-ai/monid`, 2026-10-22): connector definitions, compiler/engine, fixtures and licensing.
- Anthropic, Writing effective tools for agents; Tool Use Examples; Code execution with MCP. Block, Playbook for Designing MCP Servers. Cloudflare, Code Mode.
- MCP 2025-11-25 and 2026-07-28 (the server answers clients of both): tools, annotations, URL-mode elicitation and Tasks; CLI Agent Spec, clig.dev, Netlify CLI issues #7971/#8086, Dosu CLI login guidance, Vercel device flow, Joel Hooks CLI design.
- [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628), [Better Auth device authorization](https://better-auth.com/docs/plugins/device-authorization), organization, API key, OAuth-provider and MCP documentation. Match documentation to pinned versions.
- RFC 9457, Idempotency-Key draft, Standard Webhooks, shell exit conventions (`gh`, Terraform, sysexits).
- OpenRouter routing/preferences; Merge/Apideck common/raw/native models; Clay waterfall; Demirer, Fradkin and Tadelis, The Emerging Market for Intelligence (2025).
- GDPR Article 14 / EDPB transparency guidance; financial representation examples from Stripe, Google Ads, PayPal, AWS Cost Explorer and OpenAI.
- [FSL](https://fsl.software), source-available/self-hosting licensing practice, and upstream MIT notices.
