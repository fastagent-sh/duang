# Contributing

## Outside contributions

Issues are welcome. Outside code contributions are not accepted for now, and pull requests from outside the team are closed unmerged. Report a vulnerability as [SECURITY.md](SECURITY.md) says, not in an issue.

## Setup

Use Bun 1.4.4 and Node 26.13.1. Server tests need PostgreSQL with permission to create databases, at `TEST_DATABASE_URL` (default `postgres://postgres:postgres@127.0.0.1:5432/postgres`).

```sh
bun install --frozen-lockfile
bun run check && bun run typecheck && bun run test
```

`bun run format` applies the formatter's fixes. After changing a database schema, run `bun run --cwd packages/server db:generate` and commit the migrations. After changing a provider, run `bun run providers:check` and commit its `checked.txt`.

## Pull requests

- Branch as `feat|fix|refactor|test/<name>`; nothing is committed to `main` directly.
- Commits, titles and descriptions are in English. Titles are `type(scope): summary`.
- [AGENTS.md](AGENTS.md) states the constraints on the code and what a test must prove.

## Recorded answers

A fixture is an answer a provider really gave, never one written from its documentation, and it holds nothing of a real person. Every `record.ts` ends by rewriting its fixtures through `providers/anonymize.ts`, which replaces all text and identifiers but what it knows to say nothing of anyone, such as statuses, counts, dates and company names. A recording that asks about a person takes the person from `RECORD_PERSON_NAME`, `RECORD_PERSON_EMAIL`, `RECORD_PERSON_LINKEDIN` or `RECORD_PERSON_HANDLE`, writes a fictitious one in its place, and is skipped when the variable is unset. A test that quotes a fixture quotes what was written for it.

Outside fixtures, write made-up people (`Jane Doe`), organization accounts and `example.com` addresses. Vendors' documents show real accounts, posts and share links, so generators write through `withoutRealExamples` in `providers/anonymize.ts`. The catalog test refuses a file that it would still change, and other email and LinkedIn profile addresses; a bare name is yours and your reviewer's to catch.

## Third-party content

When you add or regenerate a provider from a vendor's document, record its source and license in [providers/NOTICE](providers/NOTICE). Do not add text from a source whose terms forbid redistributing it. For such a source, give the generator `summaries` of your own, which leaves the source's prose and examples out.
