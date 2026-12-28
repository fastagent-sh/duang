# duang

A source-available external data API & remote MCP gateway for teams and AI agents. Connect 196 data and app providers once (188 normalized capabilities), discover operations on demand with only 4 MCP meta-tools (`discover`, `inspect`, `call`, `get_call`), and keep credentials sealed in a per-team encrypted vault without exposing raw API keys to models.

For hosted pay-per-call access (with `$1` starter credit for new teams and `$0` BYO team apps), see [duang.ai](https://duang.ai) (`https://api.duang.ai/mcp`, `https://duang.ai/SKILL.md`).

## Design

The [core v1 design](docs/duang-v1-design.md) defines target product behavior and external constraints, not implementation status. Hosted procurement and financial operations are outside this repository.

## Development

Use Bun 1.4.4 to install packages and run workspace scripts, and Node 26.13.1 to run tests and scripts; these are the versions pinned for CI.

```sh
bun install --frozen-lockfile
bun run check
bun run format
```

Bun manages the workspaces. TypeScript is for strict type checking; Biome is the sole linter and formatter. `bun run typecheck` and `bun run test` run the type checks and the tests; see [CONTRIBUTING.md](CONTRIBUTING.md).

To work on the console, run `bun run dev` with PostgreSQL running (it makes the `duang_dev` database in the one at `DEV_DATABASE_URL`, `postgres://postgres:postgres@127.0.0.1:5432/duang_dev` by default). It runs the host on port 3000 and the console's dev server on port 5173, which sends `/api` and `/v1` to the host so that it is one origin, as it is when the host serves the console. The settings it makes are kept in `apps/host/.dev/`, and the administrator is `admin@example.test` with the password `admin-password-123`. The host is bundled when `bun run dev` starts, so a change to the server needs a restart.

## Server

`packages/server` is the server: sign-in under `/api/auth/`, teams, members, invitations and team API keys under `/v1/teams` and `/v1/invitations`, `/v1/whoami` for a key to ask which team it belongs to, `POST /v1/calls` (a capability, such as `people.email.find`, which the providers that serve it are asked for in turn, or a request to a provider's API, which is read by the rules of the operation it matches), `GET /v1/calls/{call_id}` and `GET /v1/calls`, the team's history without what the providers returned, `GET /v1/discover` (the catalog a level at a time: the topics, a topic's capabilities and providers, what a provider is with its groups or operations, and a group's operations) and `GET /v1/inspect?id=` (a capability or an operation) for a key to find what it can call and what a call takes, `GET /v1/teams/{team}/providers` and `GET /v1/teams/{team}/providers/{name}` for a member to see in the console the providers the team can call, what it takes to use each, and what each has, `/mcp` for an agent that speaks MCP over HTTP, which finds, inspects and calls through the same endpoints with a team key as its bearer token (`discover`, `inspect`, `call` and `get_call`), and the connection links where a member pastes a provider key (the console's page at `<APP_ORIGIN>/connect/<token>` calls them). It does not know where it runs: an app that hosts it gives `createServer` a database, a result store, its keys and the ways people sign in, and `ensureAdministrator` the account it is set up with. Where the deployment has administrators, the server answers the admin plugin's requests through `administer` but serves none of their paths itself: the app decides which it serves, and to whom.

- Migrations: the generated SQL is committed under `packages/server/migrations`, and requests never migrate. After editing a `schema.ts` under `packages/server/src/`, run `bun run --cwd packages/server db:generate`; CI fails when the committed migrations differ from the schema.
- OAuth applications, when GitHub or Google sign-in is on: register `<BETTER_AUTH_URL>/api/auth/callback/github` and `<BETTER_AUTH_URL>/api/auth/callback/google`.
- Providers a team connects by approving them there (OAuth), such as Google Search Console: a provider's definition names an app, and the deployment registers that app with the provider and gives it as `OAUTH_<APP>_CLIENT_ID` and `OAUTH_<APP>_CLIENT_SECRET` (`OAUTH_GOOGLE_…` for `google`). The address to register is the console's `<APP_ORIGIN>/connect/callback`. What else a provider asks of its app is given as `OAUTH_<APP>_FIELD_<NAME>`. A provider whose app the deployment does not have, or lacks such a field of, is not offered. For `bun run dev`, add the two lines to `apps/host/.dev/secrets` and register `http://localhost:5173/connect/callback`.

## Self-hosting

`apps/host` runs the API and MCP server on Node with PostgreSQL, and `apps/web` runs the TanStack Start SSR console (built from `packages/console`) as a separate Node process. Set `WEB_ORIGIN` on `apps/host` (as `apps/host/compose.yaml` does with `http://web:3001`) so `apps/host` proxies non-API page requests to `apps/web` on a single port and origin. To serve the console from another origin than the server, such as `dash.example.com` for a server at `api.example.com`, leave `WEB_ORIGIN` unset, build `apps/web` with `VITE_API_ORIGIN` set to the server's origin, and give the server `APP_ORIGIN` as the console's. The two must share a registrable domain so browsers send the sign-in cookie. `bun run --cwd apps/host build` writes `apps/host/dist/` (`host.mjs` and its migrations), and `bun run --cwd apps/web build` writes `apps/web/dist/` (served with `bun run --cwd apps/web start`).

With Docker, `apps/host/compose.yaml` runs PostgreSQL, `apps/web`, and `apps/host`: copy `apps/host/.env.example` to `apps/host/.env`, fill it in and add `POSTGRES_PASSWORD`, then run `docker compose up -d` in `apps/host`. `GET /healthz` answers 200 while the database does, and 503 when it does not.

- People sign in with an email and a password; there is no sign-up and no mail. The administrator makes accounts, resets passwords, bans and removes people under `/api/auth/admin/`. An invitation's link, `<APP_ORIGIN>/invitations/<id>`, is passed on by whoever invited.
- Behind a reverse proxy, set `TRUSTED_PROXIES` to its address, so that the limits on sign-in count each client and not the proxy.
- Results are kept for a day under `DATA_DIR`; keep it on a volume that outlives the process.

## Using duang from an agent

An agent reaches a deployment by the `duang` command or by MCP, and is taught to use either by the skill in `skills/duang/`. An agent that runs shell commands is best served by the command: it works in the session it is set up in, and its output goes into other commands. Replace `<origin>` with the address of your deployment.

- **The command.** Install `@duang-ai/cli` (`npm install -g @duang-ai/cli`, Node.js 20 or later), or build from source with `bun run --cwd packages/cli build` (`packages/cli/dist/duang.mjs`, executable via `#!/usr/bin/env node`). Run `duang login --api-url <origin>` to approve it as a member of a team; later commands use that server without being told. Or set `DUANG_API_KEY` to a team key, with `DUANG_API_URL=<origin>`.
- **MCP.** The server is at `<origin>/mcp`, over HTTP. Give your client that address and a team key as `Authorization: Bearer <key>`, or let a client that supports it sign in: it opens a page where a member chooses a team and approves it. A team key (it starts with `duang_`) is made in the console under API keys, and is shown once.
- **The skill.** Copy the whole folder `skills/duang/` (it has a `references/` folder that `SKILL.md` points to) to where your agent reads skills: `.agents/skills/` in a project or `~/.agents/skills/` for a person (Codex, pi), or `~/.claude/skills/` (Claude Code). It names no address: the agent learns where duang is from the tools or the command it was given. Ten official multi-step workflow recipes are also bundled under `skills/`: `company-research-dossier/`, `competitor-seo-audit/`, `b2b-lead-enrichment/`, `web-deep-research/`, `social-ad-spy/`, `youtube-content-research/`, `china-social-ecommerce-pulse/`, `academic-legal-research/`, `icp-website-scorer/`, and `arxiv-paper-research/`.

## Credentials

Provider keys are sealed under a data key per team that `CREDENTIAL_KEYS` wraps. Nothing outside `packages/server/src/credentials/` reads a stored secret: the rest of the server only stores one, sends a request with one, or removes one.

- Keep `CREDENTIAL_KEYS` out of the database and out of its backups. A copy of the database alone cannot open a secret.

A key is only stored for a provider in the catalog bundled from `providers/` or one the team registered. The server's address check reads the text of an address, not what it resolves to, so refusing a public name that resolves to a private address is up to the `fetch` the app that hosts the server provides. The self-hosted app refuses it when it connects, after the name is resolved.

Integration tests need PostgreSQL with permission to create databases. Set `TEST_DATABASE_URL` (default `postgres://postgres:postgres@127.0.0.1:5432/postgres`) and run `bun run test`. Completing OAuth needs operator credentials and is not tested.

## Repository boundary

This repository is for the server and the app that hosts it yourself, clients, execution engine, provider definitions, and capability definitions. The cloud's own app, with sign-up, billing, shared provider accounts, global statistics and abuse controls, belongs in the private `duang-cloud` repository. The cloud depends on packages from this repository, never the reverse.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) to contribute, and [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## License

The default license is [FSL-1.1-ALv2](LICENSE), including the server under [packages/server/](packages/server/LICENSE), the console under [packages/console/](packages/console/LICENSE) and the self-hosted app under `apps/host/`. Each version becomes additionally available under Apache 2.0 on the second anniversary of its release. FSL is source available, not an OSI-approved open source license.

The following directories are licensed under MIT instead of the default license:

| Directory                             | License scope                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [packages/](packages/LICENSE)         | API types, execution engine, CLI, MCP server, and SDKs, except `packages/server/` and `packages/console/` |
| [providers/](providers/LICENSE)       | Provider and operation definitions and their fixtures                                                     |
| [capabilities/](capabilities/LICENSE) | Capability definitions                                                                                    |
| [skills/](skills/LICENSE)             | Agent skills                                                                                              |

The MIT license of `providers/` does not cover vendor text, recorded vendor answers or logos: [providers/NOTICE](providers/NOTICE) lists their sources and terms.

Preserve upstream copyright and license notices when importing third-party definitions or code.
