---
name: company-research-dossier
description: "Build a source-cited Markdown company research brief covering firmographics, funding history, technology stack, recent news, and live site positioning. Use when the user asks to research a company, prepare a sales or investor brief, or analyze a target domain, even without mentioning duang."
---

# Company Research Dossier

Produce a concise, source-cited Markdown dossier for a target company domain. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `companies.enrich`
   - `companies.funding.rounds`
   - `companies.technographics`
   - `news.search`
   - `web.page.read`
2. **Normalize the domain** (bare canonical domain such as `stripe.com`, without protocol or path) and call `companies.enrich`, `companies.funding.rounds`, `companies.technographics`, and `news.search`.
3. **Read 1–2 high-signal pages** (homepage, pricing, or changelog) via `web.page.read` to verify current product positioning against enrichment data.
4. **Cross-check claims before delivering**: cite exact provider or URL per claim, omit unavailable fields instead of guessing, and list `no_result` gaps explicitly.

## Output template

```markdown
# Company Dossier: [Company Name] (`[domain]`)

## Snapshot
- **Domain**: [domain]
- **Headquarters / headcount**: [values or n/a]
- **Core product & business model**: [verified from homepage/pricing]

## Funding & momentum
| Date | Round | Amount | Lead / investors | Source |
| --- | --- | --- | --- | --- |
| [date] | [round] | [amount] | [investors] | [provider] |

## Technology stack
- **Infrastructure / analytics / GTM**: [observed tools or `no_result`]

## Recent signals
- [YYYY-MM-DD] [headline and key takeaway] ([verbatim URL])

## Open gaps
- [List any capability that returned `no_result` or conflicting figures]
```

## Gotchas

- Pass a clean root domain (e.g., `acme.com`), not a full URL or LinkedIn link, to company enrichment capabilities unless `inspect` specifies otherwise.
- Enrichment databases can lag recent rebrands or pricing changes — always treat `web.page.read` output as the source of truth for current positioning.
