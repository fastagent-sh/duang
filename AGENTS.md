# AGENTS.md

## Product matrix boundary

`duang` is the external capability & credential-vault plane in a four-part orthogonal product matrix:

- **`duang` (this repository):** External data/SaaS capability catalog, progressive 4-meta-tool discovery (`discover`, `inspect`, `call`, `get_call`), and team-scoped encrypted credential vault exposed over HTTP `/mcp`, REST `/v1/*`, CLI, and `skills/`. Never embed an agent turn loop, durable session journal, or sandbox harness here.
- **`fastagent`:** Open-source cloud agent runtime kernel, immutable `fastagent build` artifacts, server-grade `HarnessProvider` plugins, SQLite/PostgreSQL fenced state, and the canonical `Agent API`; connects to `duang` via standard remote MCP and `SKILL.md`.
- **`fastagent-cloud`:** Managed serverless scale-to-zero hosting and visitor sharing boundary for compiled `fastagent` artifacts; hosted `duang` sign-up, billing, and shared provider accounts remain in `duang-cloud`.
- **`kage`:** Cross-platform thin client speaking `@fastagent-sh/client` `Agent API` to cloud-deployed `fastagent` instances.

## Checks

- Full CI: `bun run check && bun run typecheck && bun run test`. `bun run format` applies Biome fixes.
- While iterating, run only the test files you changed: `bunx vitest run <file>` in the package.
- After changing a database schema, regenerate the migrations and commit them; CI fails on drift.
- Module layering is enforced by lint. Fix the import, not the rule.

## Constraints

- No runtime code generation (`eval`, `new Function`).
- Core code uses Web standard APIs only. Cloudflare bindings, Bun APIs and Node built-ins belong in entrypoints.
- `packages/*` (MIT) never imports from `apps/*` (FSL).
- Hosted billing and shared provider accounts do not belong in this repository.
- Pin GitHub Actions to full commit SHAs; rely on `bun.lock` (`--frozen-lockfile`) for dependency reproducibility (use `^` for stable packages; pin exact versions only for unstable `0.x`, pre-release, or compatibility-constrained packages).
- Plaintext credentials exist only inside the credential service, typed as `Redacted` (`Secret` / `OAuthApp.clientSecret`) and unwrapped only under `packages/server/src/credentials/**` (`lint/no-redacted-unwrap.grit`). No log, error, stored request or response echo contains one.
- Never fall back to a different connection, credential or provider than the one selected.
- Functional core, `Effect` v4 edges: keep pure synchronous calculations (`packages/engine`, `Call` snapshots) outside `Effect` over immutable data with `Schema.brand` nominal types (`MicroUsd`, domain IDs) and `Result` for fallible sync parsing. Define HTTP contracts once in `packages/api` (`effect/Schema` + `HttpApi`) to derive OpenAPI specs and typed `HttpApiClient`s (`zod` is confined to Better Auth and MCP adapters). Compose server ports via `Context.Service` + `Layer`, model domain refusals as `Schema.TaggedError`, guard attempt lifecycles with `Effect.acquireUseRelease`, and test timing invariants deterministically with `TestClock`.

## Tests

- A test proves a contract a caller relies on, through the entry the caller uses (HTTP API, MCP tool, CLI command, package export), or an invariant whose failure silently leaks a credential, spends money or corrupts state. Never test wiring, internal call order, private helpers, wording nobody can act on, or a definition against a copy of itself.
- Each contract gets one test for its main case, one for each promised refusal, and one for each security boundary.
- Keep a test only if you can name what goes silently wrong without it: a credential leaked, money charged wrongly, a request sent to the wrong place, a read treated as a write, the wrong account used. A check that only makes a developer's mistake in a definition fail loudly, at startup or in `providers:check`, needs no test.
- A security boundary's test must fail when the guard is removed: break the guard, watch it fail, then keep it.
- A bugfix gets the smallest regression test that fails without the fix, at the lowest tier that can show it.
- Use the smallest tier that proves the behavior: pure beside the code, then the server against Postgres through `test/support`. Do not write a local mock of what a seam already provides.
- A test against Postgres is for what the database or a third-party library decides: a constraint, trigger, unique index, lock, transaction, cascade, team-scoped query or auth configuration, or a guard every route must have. Name the mechanism it exercises; the logic around it is tested without a database.
- Providers and capabilities are data. A new one adds no test file; catalog-wide tests hold every definition to what it must satisfy. Its answers are recorded ones; an answer written from documentation is not a test input.
- Add fewer than about eight tests to an existing file of the domain; each server test file pays for a database.

## Where knowledge lives

Code is the only truth about what the system does; a prose copy drifts. Guarantees go in tests and types, checkable constraints in lint or CI, the reason for non-obvious code in a comment beside it, the reason for a change in the PR, future work in issues, module conventions in that module's `AGENTS.md`. A documentation file is justified only if code cannot express it.

## Git

- Never commit to `main`. Branch as `feat|fix|refactor|test/<name>` and merge by PR.
- Commits, PR titles and descriptions are in English; titles are `type(scope): summary`.
- Never run `git checkout -- .`, `git checkout <branch> -- .` or `git restore .` with uncommitted changes.
- Never open an editor: `GIT_EDITOR=true` for `rebase`; `-m` or `--no-edit` for `commit --amend`, `merge`, `tag -a` and `revert`.
