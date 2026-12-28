---
name: china-social-ecommerce-pulse
description: "Research trending Xiaohongshu notes, Douyin viral videos, Taobao product supply, and overseas TikTok Shop listings in one workflow. Use when the user asks for China social trend analysis, cross-border e-commerce product research, or Xiaohongshu/Douyin/Taobao/TikTok Shop benchmarking, even without mentioning duang."
---

# China Social & Cross-Border E-Commerce Pulse

Compare domestic social demand and cross-border product supply across Xiaohongshu, Douyin, Taobao, and TikTok Shop. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `xiaohongshu.notes.search`
   - `douyin.videos.search`
   - `taobao.products.search`
   - `tiktok.shop.search`
2. **Measure domestic social demand** with `xiaohongshu.notes.search` and `douyin.videos.search` using native Chinese search keywords (start with 5–10 results per platform).
3. **Benchmark product supply and pricing** across `taobao.products.search` (domestic CNY supply) and `tiktok.shop.search` (overseas retail pricing, using localized target-market keywords).
4. **Verify currency and links**: keep exact currencies, prices, engagement metrics, and listing URLs from tool responses; mark unavailable platforms as `no_result`.

## Output template

```markdown
# Cross-Border Pulse: [Product / Category]

## Demand vs. supply summary
- **Domestic social hooks (Xiaohongshu / Douyin)**: [recurring angles, pain points, formats]
- **Supply & margin snapshot (Taobao vs. TikTok Shop)**: [observed price bands in original currencies]

## Platform comparison
| Platform | Query | Top selling angles | Price band (original currency) | Engagement / sales signal | Sample URL |
| --- | --- | --- | --- | --- | --- |
| Xiaohongshu | [query] | [angles] | n/a | [likes/collects] | [URL] |
| Douyin | [query] | [angles] | n/a | [likes/comments] | [URL] |
| Taobao | [query] | [angles] | [CNY range] | [sales] | [URL] |
| TikTok Shop | [query] | [angles] | [local currency] | [sold/rating] | [URL] |
```

## Gotchas

- Use Chinese keywords for Xiaohongshu, Douyin, and Taobao, and localized target-market keywords for TikTok Shop — literal English queries on domestic platforms return weak matches.
- Do not silently convert currencies; preserve original currency symbols and units returned by providers.
- Social and e-commerce scrapers can run asynchronously: submit independent platform searches with `wait_s: 0` (CLI: `--no-wait`) and poll each `call_id` instead of waiting serially.
