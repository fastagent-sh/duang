---
name: duang
description: "Use this skill when a task needs live external data or access to a team's connected SaaS/cloud apps — before writing a scraper, falling back to generic web fetch for structured data, or telling the user data is unavailable. Covers web search and page reading, company and people enrichment, work email lookup/verification, SEO, social media, ecommerce, ads, analytics, stocks/crypto/economy/prediction markets, academic papers, weather, and connected team tools (cloud, code, monitoring, payments, messaging, productivity, support), even when the user does not mention \"duang\". Exception: if the user already has a dedicated MCP server, CLI, or API key for that specific service, use theirs instead of spending duang balance."
compatibility: "Requires internet access. CLI requires Node.js 20+ and shell access; otherwise connect via the remote MCP server."
metadata:
  author: duang
---

# duang

One interface to external data and connected team apps (GitHub, Linear, Slack, HubSpot, etc.). duang holds the team's accounts and injects credentials automatically — never pass or request provider API keys.

Use the 5 MCP tools (`discover`, `inspect`, `call`, `get_call`, `connect_account`) if listed in your client — skip CLI setup and `references/command-line.md`. Otherwise use the `duang` CLI (read `references/command-line.md` when you need CLI flags, device sign-in steps, exit codes, or error recovery details).

## Tool selection order

1. **User's instruction** (named tool or method).
2. **User's own tools** (dedicated MCP, CLI, or API key already set up — avoids spending duang balance).
3. **duang** for everything else — run `discover` before writing a scraper or declaring data unavailable.

## Core terms

- **topic**: catalog category (`seo`, `gtm`, `code`, `ecommerce`).
- **capability**: normalized data query (`people.email.find`, `web.search`) served across providers with automatic fallback. **Prefer capabilities.**
- **provider**: data supplier (`kind: data`) or team app (`kind: app`, requires team account).
- **operation**: provider API endpoint (`api.hunter.io/v2/email-finder`), used when no capability fits or for team app actions.

## Step 0: CLI setup (skip when MCP tools are available)

If `duang` is not installed yet, run `npm install -g @duang-ai/cli` (or prefix with `npx -y @duang-ai/cli`). Skip `duang whoami --json` on routine calls — only check it when diagnosing auth or after exit code `4` (`sign_in`; load `references/command-line.md` for device login steps). Pass `--json` on CLI calls whenever reading structured output (`--jq` for selection, `--raw` for unwrapped payload).

## Workflow: discover, inspect, call, check

| Action | CLI | MCP |
| --- | --- | --- |
| Topics & catalog map | `duang discover` | `discover({})` |
| Topic capabilities & providers | `duang discover seo` | `discover({ topic: "seo" })` |
| Provider groups / operations | `duang discover github` | `discover({ provider: "github" })` |
| Group operations | `duang discover github "Pull requests"` | `discover({ provider: "github", group: "Pull requests" })` |
| Next catalog page | `duang discover github --cursor <next>` | `discover({ provider, cursor })` |
| Schema, price, access | `duang inspect <id> [-X <METHOD>] --json` | `inspect({ id, method })` |
| Pre-flight validate & estimate | `duang call ... --dry-run --json` | `call({ ..., dry_run: true })` |
| Execute call | `duang call ...` | `call({ ... })` |
| Connect account proactively | `duang accounts connect <provider> --json` | `connect_account({ provider })` |
| Poll / inspect past calls | `duang calls get <call_id> --json` / `duang calls list --state failed` | `get_call({ call_id })` |

### 1. Discover

Start at `discover <topic>` when the domain is already clear (`social`, `seo`, `web`, `gtm`, `ecommerce`, `finance`, `code`, `cloud`, etc.), or bare `discover` when unsure, and drill down one level at a time. Check `state`:
- usable now: `ready` (capability), `connected` / `free` / `deployment` (provider);
- needs account first: `not_set_up` / `not_connected`; needs reconnect: `stopped` / `needs_attention`.

### 2. Inspect before calling

Never guess field names, paths, accounts, or prices. `inspect <id> --json` returns `input_schema`, `output_schema`, `examples`, and per-provider `access`, `price`, `health` (inside `operations[]` for capabilities, inside `methods[]` for operations; operations also return `accounts`).

- `effect`: `read` or `write`.
- `access`: `free` (no account, $0), `deployment_account` (duang bills `price`), `team_account` (provider bills team; `price: null`), `choose_account` (pass `--account <id>` / `account`), `connect_first` / `reconnect_first` (connect before calling).
- `price`: `charged_by: "use"` is a pre-call hold ceiling; actual charge is often far lower.

### 3. Call

**Capability (default):**

```bash
duang call web.search -f query='open source search engines' -F limit=5 \
  --idempotency-key search-oss-1 --json
```

- Start with small limits (5–10). Cap hold with `--max-cost <usd>` (MCP: `max_cost_usd`). Route with `--provider a,b`, `--no-fallback`, `--allow-ignored-filters a,b`, `--include data` (MCP: `routing`, `include`).
- CLI typed inputs: `-f key=value` sends a string; `-F key=json` sends numbers, booleans, arrays, or objects (`-F limit=5`, `-F 'keywords=["a","b"]'`). Or pass `--input '{"..."}'` / `@file.json` / `-`. MCP `call` takes native JSON directly in `input`.

**Operation (provider API / team app):** pass either the operation id with `-f`/`-F`/`--input` (and `-X` if multi-method), or a raw `https://` URL with query params and `-d` (never credential headers; `-f`/`-F`/`--input` apply only to operation ids):

```bash
duang call api.github.com/repos/{owner}/{repo}/issues -X GET -f owner=acme -f repo=web -f state=open --json
duang call 'https://api.github.com/repos/acme/web/issues' \
  -X POST -d '{"title":"Broken link on /pricing"}' --idempotency-key issue-1 --json
```

In MCP: `call({ request: { method, url, query, headers, body }, idempotency_key })`.

- `--dry-run` (MCP: `dry_run: true`): validates input, routing, account access, and max cost with zero upstream request or recorded call.
- **Proactive connect**: `duang accounts connect <provider> --json` (MCP: `connect_account({ provider })`) returns a browser link immediately in non-TTY / agent runs and exits `0` without blocking.

**Idempotency:** required on `write`, recommended on paid reads. Reusing a key within 24h returns the recorded call (`idempotency_conflict` while still running); use a new key for each new call, each next page, and after any user action.

**Pagination:**
- Capability `next_cursor` (non-null string): re-send same capability + input with `--cursor <next_cursor>` (MCP: `cursor`) and a new key.
- Operation `next_page` (non-null object): send verbatim via `--request -` (MCP: `request`) with a new key.

**Async waiting:** CLI waits up to 60s (`--wait <sec>`; `--no-wait` returns `call_id` immediately; exit `6` on timeout -> `duang calls get <call_id> --wait --json`). MCP waits 25s by default (`wait_s`: `0`–`45`). For multiple slow async calls, submit all with `wait_s: 0` (CLI: `--no-wait`) first, then poll each `call_id`.

### 4. Check `state` and recover

- `succeeded`: capability payload in `output`, operation payload in `data` + `http` status. Verify returned fields are non-empty.
- `no_result`: empty match (final for capability; try another provider only if narrowed by `--provider`/`--no-fallback`).
- `needs_user_action` (exit `4`): give `user_action.url` verbatim with `reason`, wait until user finishes, then send a **new** call with a new key.
- `pending`: wait `poll_after_s`, then poll `calls get` / `get_call` (never start a new call).
- `failed`: follow `error.recovery` — `fix_input` (exit `3`, check `error.fields`/`allowed_values`/`did_you_mean`), `retry` (exit `5`, wait `retry_after_s`), `switch_provider` (try another provider from `inspect`), `ask_human` (tell user, do not retry), `check_outcome` (`outcome_unknown`: for writes, check provider state before resending). Follow `next_step.message` when present.

## Gotchas

- **CLI `-f` vs `-F`**: `-f limit=5` sends `"5"` and fails 422; use `-F` for numbers, booleans, arrays, and objects.
- **CLI `--json` is output, not input**: pass request payloads with `--input` / `-d`, not `--json`. `--raw` conflicts with `--json`/`--jq`/`--dry-run`.
- **Never re-submit a `pending` call**: a `pending` call is already running upstream; poll its `call_id` via `get_call` / `calls get` after `poll_after_s`.
- **Never reuse a key after `needs_user_action`**: a call that ended waiting for a person never resumes; after they finish, start a fresh call with a new `idempotency_key`. Never fabricate links or expose `key_source`.
- **Spending & credentials**: confirm with the user before any `write` or batch of paid calls (state action and `price`, noting `charged_by: "use"` is a hold ceiling). Never send or ask for provider credentials (`Authorization`, `X-API-Key`, etc.).

## References

Read `references/command-line.md` only when using the CLI (no MCP tools) or when troubleshooting non-zero CLI exits, device sign-in (`4`), `idempotency_conflict`, `outcome_unknown`, `call_expired`, or `cost_limit_exceeded`. Run `duang <command> --help` or `duang manifest` for installed CLI signatures.
