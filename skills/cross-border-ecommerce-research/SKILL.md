---
name: cross-border-ecommerce-research
description: "Benchmark a product niche across eBay active and sold listings, Amazon US, Walmart retail shelves, and 1688 factory wholesale quotes to model cross-border landed margins. Use when the user asks for product sourcing, eBay sold-price checks, Amazon vs 1688 margin analysis, or cross-border e-commerce selection, even without mentioning duang."
---

# Cross-Border E-commerce & Sold-Price Sourcing Radar

Compare US retail/sold price bands against China 1688 wholesale factory quotes before committing inventory. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `ebay.products.search`
   - `amazon.products.search`
   - `walmart.products.search`
   - `alibaba1688.products.search`
2. **Measure real clearing prices** via `ebay.products.search` (check sold listings where supported) to establish true buyer willingness to pay.
3. **Benchmark retail ceilings** via `amazon.products.search` and `walmart.products.search` for top-ranking prices, ratings, and review depth.
4. **Source factory cost** via `alibaba1688.products.search` using concise Chinese product keywords to retrieve unit wholesale prices and MOQ tiers.
5. **Model gross margin** explicitly separating factory unit cost, estimated freight/duties, and marketplace referral/fulfillment fees.

## Output template

```markdown
# Cross-Border Sourcing Radar: [Product]

## Price Band Comparison
| Channel | Median Price | Range | Notes |
| --- | --- | --- | --- |
| Amazon US | [$X] | [$A–$B] | [top ratings / key differentiators] |
| Walmart | [$X] | [$A–$B] | [retail ceiling] |
| eBay (Sold / Active) | [$X] | [$A–$B] | [condition & velocity] |
| 1688 Wholesale | [¥X (~$Y)] | [¥A–¥B] | [MOQ & supplier notes] |

## Margin & Risk Assessment
- Retail-to-factory ratio: [X.Xx]
- Key product differentiators & risks: [bullet list]
```

## Gotchas

- Translate English product queries into idiomatic Chinese sourcing terms when querying `alibaba1688.products.search`.
- State FX assumptions explicitly when converting CNY wholesale quotes to USD retail comparisons.
