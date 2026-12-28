# Security policy

duang stores a team's provider credentials, so report a suspected vulnerability privately.

## Reporting

Use [GitHub private vulnerability reporting](https://github.com/fastagent-sh/duang/security/advisories/new). Do not open a public issue or pull request for it.

Include what an attacker needs, what they gain, the steps to reproduce it and the commit you tested. Never include a real credential; revoke any that was exposed.

## Scope

The code in this repository and the published `@duang-ai/cli` package. In particular:

- a plaintext credential in a log, an error, a stored request or a response;
- access to another team's connections, calls or results;
- a request sent with a different connection, credential or provider than the one selected;
- a request that reaches a destination the deployment is meant to refuse.

A vulnerability in a provider's own API belongs to that provider.

## Supported versions

Fixes are made on `main` and in the latest release of `@duang-ai/cli`.
