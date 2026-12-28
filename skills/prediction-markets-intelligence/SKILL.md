---
name: prediction-markets-intelligence
description: "Compare live implied probabilities, liquidity, and spreads across Polymarket and Kalshi alongside breaking macro or policy news catalysts. Use when the user asks for prediction market odds, Polymarket vs Kalshi spreads, or event probability briefings, even without mentioning duang."
---

# Prediction Markets & Macro Event Probability Tracker

Compare real-time event probabilities across Polymarket and Kalshi and link probability shifts to breaking news. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `prediction.markets.search`
   - `prediction.markets.list`
   - `news.search`
2. **Search Polymarket** via `prediction.markets.search` (`$0` public feed) for matching event questions, outcome probabilities, USD volume, and close dates.
3. **List Kalshi contracts** via `prediction.markets.list` (`$0` public feed, `status: "open"`, optional `series_ticker`) to fetch regulated yes/no contract prices, volume, and open interest.
4. **Cross-check breaking catalysts** via `news.search` to identify announcements or macro releases driving recent repricing.
5. **Compare resolution criteria** before calling a price gap an arbitrage—Polymarket and Kalshi sometimes resolve on different official sources or cut-off timestamps.

## Output template

```markdown
# Prediction Markets Briefing: [Topic]

## Cross-Venue Probability Table
| Event / Contract | Polymarket | Kalshi | Spread | Volume / Liquidity | Closes |
| --- | --- | --- | --- | --- | --- |
| [question] | [XX%] | [YY%] | [±Z pp] | [$vol / contracts] | [YYYY-MM-DD] |

## Recent News Catalysts
- [Headline, source, date, URL]
```

## Gotchas

- Both `prediction.markets.search` (Polymarket) and `prediction.markets.list` (Kalshi) execute for `$0` with no API key required.
- Always note thin liquidity or different resolution deadlines when comparing implied probabilities across venues.
