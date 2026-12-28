---
name: b2b-lead-enrichment
description: "Find ICP-matching B2B companies, locate decision-makers by role, discover work emails, and verify SMTP deliverability before outreach. Use when the user asks to build a prospect list, enrich B2B leads, find decision-maker emails, or verify contact deliverability, even without mentioning duang."
---

# B2B Lead Enrichment

Build a verified, CRM-ready B2B lead list. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities and check per-call pricing before calling:
   - `companies.search`
   - `people.search`
   - `people.email.find`
   - `people.email.verify`
2. **Confirm batch budget** with the user before running multi-contact paid enrichment (state target count and `price` ceiling from `inspect`).
3. **Filter target companies** with `companies.search` (industry, headcount band, geography; start with a small limit).
4. **Locate decision-makers** per company via `people.search` filtered by role or function.
5. **Find and verify work emails** via `people.email.find`, then call `people.email.verify` only for contacts where an email was returned.
6. **Verify output completeness**: exclude or clearly flag undeliverable addresses; never fabricate missing emails.

## Output template

```markdown
| Company | Domain | Contact | Title | Work email | Deliverability | Source provider |
| --- | --- | --- | --- | --- | --- | --- |
| [name] | [domain] | [full name] | [title] | [email or n/a] | [deliverable / risky / invalid / unverified] | [provider] |
```

## Gotchas

- Skip `people.email.verify` whenever `people.email.find` returns `no_result` — avoid paying to verify guessed addresses.
- Always confirm batch size and estimated hold with the user before fanning out `people.email.find` / `people.email.verify` across many rows.
