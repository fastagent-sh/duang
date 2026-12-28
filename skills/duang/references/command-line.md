# The `duang` Command Line

The `duang` CLI performs the same actions as the MCP tools (`discover`, `inspect`, `call`, `get_call`, `connect_account`), plus sign-in, account listing, shell completion, and call history.

Run `duang --help`, `duang <command> --help`, or `duang manifest` for the live command signatures of your installed version.

---

## Install and sign in

```bash
duang --version || npm install -g @duang-ai/cli   # no global install: prefix every command with `npx -y @duang-ai/cli`
duang whoami --json
```

When `whoami` exits `4` (`sign_in`), sign in via device approval without asking for a key:

1. Run `duang login --request --open --json` — prints `verification_uri_complete`, `user_code`, `ticket`, `interval`.
2. Give the user `verification_uri_complete` verbatim and ask them to verify `user_code` and approve.
3. Poll `duang login --check <ticket> --json` every `interval` seconds until `status` is `authorized` (`denied` or `expired` ends it; restart from 1).

Additional details:

- Needs Node.js 20 or later.
- Sign-in is saved per server in the user's config directory (`~/.config/duang/credentials.json`, or `DUANG_CONFIG_DIR`), together with the last server signed in to. `duang logout` revokes and removes this machine's key.
- `DUANG_API_KEY` (a team key) is used instead of a saved sign-in only when the user already has one. Never ask the user for a key, and never write credentials into files.

---

## Commands Reference

| Command                | Usage & key options                                                                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `discover`             | `duang discover [topic\|provider] [group] [--topic <topic>] [--provider <name>] [--group <group>] [--limit <n>] [--cursor <cursor>]`                                                                                                                                                                               |
| `inspect`              | `duang inspect <capability-or-operation-id> [-X <METHOD>]` (add `--json` for `input_schema` and `output_schema`)                                                                                                                                                                                                   |
| `call` (capability)    | `duang call <capability> [-f <key=value>]... [-F <key=json>]... [--input '<json\|@file\|->'] [--idempotency-key <key>] [--max-cost <usd>] [--provider <a,b>] [--no-fallback] [--allow-ignored-filters <a,b>] [--cursor <next_cursor>] [--include data] [--dry-run] [--raw] [-o <file>] [--no-wait] [--wait <sec>]` |
| `call` (operation id)  | `duang call <operation-id> [-X <METHOD>] [-f <key=value>]... [-F <key=json>]... [--input '<json\|@file\|->'] [-H 'Name: value']... [-d '<json\|@file\|->'] [--account <id>] [--idempotency-key <key>] [--max-cost <usd>] [--dry-run] [--raw] [-o <file>] [--no-wait] [--wait <sec>]`                               |
| `call` (native URL)    | `duang call '<url>' [-X <METHOD>] [-H 'Name: value']... [-d '<json\|@file\|->'] [--account <id>] [--idempotency-key <key>] [--max-cost <usd>] [--dry-run] [--raw] [-o <file>] [--no-wait] [--wait <sec>]`                                                                                                          |
| `call` (whole request) | `duang call --request '<json\|@file\|->' [--idempotency-key <key>] [--dry-run] [--raw] [-o <file>]` — ideal for piping `next_page` (`--jq .next_page \| duang call --request -`)                                                                                                                                   |
| `calls get`            | `duang calls get <call_id> [--wait [sec]] [--raw] [-o <file>]`                                                                                                                                                                                                                                                     |
| `calls list`           | `duang calls list [--limit <n>] [--cursor <cursor>] [--state <state>] [--capability <id>] [--provider <name>]`                                                                                                                                                                                                     |
| `accounts`             | `duang accounts [--provider <name>]` / `duang accounts list [--provider <name>]`                                                                                                                                                                                                                                   |
| `accounts connect`     | `duang accounts connect <provider> [--no-browser] [--no-wait] [--repair <account_id>]` — mint a connect link (waits for activation in a TTY; prints the link immediately and exits `0` in non-TTY / agent runs)                                                                                                    |
| `skill sync`           | `duang skill sync [--dir <path>] [--all]` — install or refresh bundled `SKILL.md` and `references/command-line.md` in local skill directories                                                                                                                                                                      |
| `skill check`          | `duang skill check [--dir <path>]` — check whether locally installed `SKILL.md` files match the current CLI version                                                                                                                                                                                                |
| `completion`           | `duang completion <bash\|zsh\|fish>` — print a shell completion script                                                                                                                                                                                                                                             |
| `whoami`               | `duang whoami` — shows signed-in team and active `api_url`                                                                                                                                                                                                                                                         |
| `login`                | `duang login [--request] [--open] [--check <ticket>] [--label <name>] [--no-browser]`                                                                                                                                                                                                                              |
| `logout`               | `duang logout`                                                                                                                                                                                                                                                                                                     |
| `manifest`             | `duang manifest` — prints machine-readable JSON of all commands, options, and exit codes                                                                                                                                                                                                                           |
| `version`              | `duang --version` / `duang version`                                                                                                                                                                                                                                                                                |

### Global Options

- `--json` — write one JSON object instead of text. **Agents and scripts that read the result pass `--json` (or `--jq`) on every command: without it the output is text for a person, whether or not stdout is a terminal.** Note: `--json` does **not** accept input; pass call input with `--input`.
- `--jq '<selector>'` — write only selected values on exit `0` (one per line, raw strings); on non-zero exit the full error JSON goes to `stderr`. Supports only pure selection: `.a.b`, `.a[0]`, `.a[]`, `.["a b"]`, `?`, `|`, `length`, `keys`. For full jq expressions (`select`, `map`, `@tsv`), pipe to system `jq`: `duang ... --json | jq '...'`.
- `--api-url <url>` — override server origin (precedence: `--api-url` → `DUANG_API_URL` → last signed-in server via `duang login` → `https://api.duang.ai`; `DUANG_API_KEY` does not use the last signed-in server).
- `--verbose` — write diagnostics to `stderr`.

---

## Streams & Exit Codes

- **`stdout`**: the result on exit `0` only: readable text by default (also when piped), a single JSON object with `--json`, selected lines with `--jq`, or the unwrapped payload (`output`/`data`) with `--raw` on `call` and `calls get` (mutually exclusive with `--json`, `--jq`, and `--dry-run`; exit `2` on conflict). With `-o <file>`, the payload is written to the file (strings unescaped; writability checked before sending) and a compact summary is written to `stdout`. Empty on any non-zero exit.
- **`stderr`**: the error on non-zero exit (text; one JSON object with `--json` or `--jq`), plus progress at a terminal, large-output hints, and `--verbose` output.

| Exit code | Meaning                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| `0`       | Done (includes `succeeded`, `no_result`, `--no-wait` pending, and non-TTY `accounts connect`).                 |
| `1`       | Failure not covered below (including `outcome_unknown` — do not blindly retry).                                |
| `2`       | Usage error (bad flags, invalid `--jq` selector, conflicting `--raw`, unwritable `-o`, `--request` is `null`). |
| `3`       | Fix input (`invalid_input`, `cost_limit_exceeded`, `provider_rejected`).                                       |
| `4`       | Human action required (not signed in, `needs_user_action`, insufficient balance).                              |
| `5`       | Retryable or unreachable (try again, or try another provider).                                                 |
| `6`       | `--wait` timed out while the call is still running; continue with `duang calls get <call_id>`.                 |
| `130`     | Interrupted while waiting; the remote call continues.                                                          |

---

## Error Recovery Details

- `invalid_input` with `/account` and `alternatives`: pick an account id with the user and pass `--account <id>` (MCP: `account`).
- `cost_limit_exceeded`: pre-call hold exceeds `--max-cost`; raise only with user approval.
- `provider_rejected`: inspect `provider_status` and `provider_response` — the input or path is wrong; do not hide it by switching providers.
- `call_expired`: async task did not finish within its 24h deadline; the reserved hold is released and the task will not resume — submit a new call with a new `idempotency_key` if still needed.
- `idempotency_conflict`: first call with that key is still running; wait and retry the same call. Reusing a key with different input returns `invalid_input` at `/idempotency_key` (use a new key).
- `outcome_unknown` (exit `1`): the provider may have executed the request. Re-sending the same key returns this answer without re-running; re-run reads with a new key, and verify provider state before re-sending writes.
- `unreachable` (exit `5`): network dropped; resend the same call with the same key (without a key, inspect `duang calls list --json` first).

## Shell Notes

- **Async fan-out**: pass `--no-wait` (sends `wait_s: 0`, exits `0` with `state: "pending"`) to submit multiple slow async calls in parallel, then collect each with `duang calls get <call_id> --wait --json`.
- **Input files & stdin**: `--input`, `-d`, and `--request` accept inline JSON, `@path/to/file.json`, or `-` (stdin).
- **Windows (PowerShell / cmd)**: inline single-quoted JSON fails or strips quotes; always use `@file.json` or `-`.
- **Never pass credentials**: omit `Authorization`, `X-API-Key`, and similar headers on native URL calls — duang injects the credential automatically.
