---
name: competitor-seo-audit
description: "Audit a domain's Google search rankings, backlink profile, keyword gaps, and landing-page content against 1–3 competitors. Use when the user asks for an SEO audit, competitor keyword gap analysis, backlink comparison, or organic growth opportunities, even without mentioning duang."
---

# Competitor SEO Audit

Compare a target domain against 1–3 competitors and deliver a prioritized action plan. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `google.serp.organic`
   - `google.keywords.volume`
   - `seo.domain.keywords`
   - `seo.backlinks.list`
   - `web.page.read`
2. **Pull domain baselines** for the target and each competitor using `seo.domain.keywords` and `seo.backlinks.list` (cap initial limits to 10–25 per domain to control spend).
3. **Identify high-leverage gaps**:
   - Commercial or high-intent keywords where competitors rank in the top 10 and the target does not (verify search volume with `google.keywords.volume` and live SERP layout with `google.serp.organic`).
   - Referring domains linking to 2+ competitors but not the target.
4. **Inspect top competing landing pages** (1–3 pages) with `web.page.read` to spot content depth, structure, or schema gaps.
5. **Verify metrics**: quote exact numbers returned by providers and mark missing metrics as `n/a`.

## Output template

```markdown
# Competitor SEO Audit: [target.com] vs. [competitors]

## Top 3 opportunities
1. [Actionable opportunity with supporting metric]
2. [Actionable opportunity with supporting metric]
3. [Actionable opportunity with supporting metric]

## Keyword gap
| Keyword | Monthly volume | Competitor rank | Target rank | Recommended page type |
| --- | --- | --- | --- | --- |
| [keyword] | [volume or n/a] | [domain: #N] | [#N or not ranking] | [guide / comparison / landing page] |

## Backlink gap
| Referring domain | Linked competitors | Anchor / context | Outreach angle |
| --- | --- | --- | --- |
| [domain] | [list] | [context] | [angle] |

## Page & technical quick wins
- [Findings grounded in `web.page.read`]
```

## Gotchas

- Confirm country/language parameters from `inspect` and keep them identical across target and competitor calls so rankings and volumes are comparable.
- Some SEO endpoints execute asynchronously; when pulling baselines for multiple domains, submit calls with `wait_s: 0` (CLI: `--no-wait`) and poll each `call_id`.
