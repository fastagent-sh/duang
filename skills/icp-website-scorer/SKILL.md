---
name: icp-website-scorer
description: "Score whether a prospect website matches an Ideal Customer Profile (ICP) using live homepage copy, firmographic enrichment, production tech stack, and Google search footprint. Use when the user asks to qualify a prospect, score ICP fit, or evaluate target accounts, even without mentioning duang."
---

# ICP Fit Website Scorer

Evaluate a prospect website against a defined Ideal Customer Profile (ICP) and output an evidence-backed 0–100 scorecard. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Confirm ICP criteria** from the user prompt (target segment, headcount, industry, required tech or motion); if weights are not given, use equal 25-point weights across Positioning, Firmographics, Tech Stack, and Market Presence.
2. **Inspect** the target capabilities before calling:
   - `web.page.read`
   - `companies.enrich`
   - `companies.technographics`
   - `google.serp.organic`
3. **Collect evidence**:
   - Read the homepage (and pricing page if linked) via `web.page.read`.
   - Pull firmographics via `companies.enrich` and production stack via `companies.technographics` using the canonical domain.
   - Check market footprint via `google.serp.organic` (product launches, docs maturity, customer proof).
4. **Score strictly from observed evidence**: mark unverified dimensions as `unknown` and do not award points for assumptions.

## Output template

```markdown
# ICP Scorecard: [Company / Domain]

- **Total score**: [NN]/100
- **Verdict**: [Fit (>=75) / Partial Fit (50–74) / Not a Fit (<50)]

## Evidence breakdown
| Dimension | Weight | Score | Observed evidence | Source |
| --- | --- | --- | --- | --- |
| Positioning & motion | 25 | [N] | [facts from homepage/pricing] | [URL] |
| Firmographics | 25 | [N] | [headcount, industry, HQ or unknown] | [provider] |
| Tech stack fit | 25 | [N] | [detected tools or unknown] | [provider] |
| Market footprint | 25 | [N] | [SERP / docs / customer proof] | [URL] |

## Suggested outreach angle
- [Concrete hook tied to observed evidence, or "Skip outreach" if Not a Fit]
```

## Gotchas

- When a capability returns `no_result`, record that dimension as `unknown` and explicitly note its impact on score confidence rather than guessing.
- Keep scoring weights transparent and sum-checked before outputting the final score.
