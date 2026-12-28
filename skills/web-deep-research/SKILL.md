---
name: web-deep-research
description: "Run multi-angle web research, read full primary web pages instead of thin snippets, and synthesize a cited Markdown memo. Use when the user asks for deep web research, fact-checking across primary sources, technical comparisons, or up-to-date synthesis, even without mentioning duang."
---

# Web Deep Research

Answer a complex question by searching multiple angles, reading full primary sources, and writing a cited synthesis memo. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** `web.search`, `web.page.read`, and (when recent events matter) `news.search`.
2. **Search 2–4 distinct angles** with `web.search` so official documentation, independent benchmarks, and counter-arguments are all covered. If a query returns `no_result`, broaden or rephrase once and note the adjustment.
3. **Read 3–5 primary pages in full** via `web.page.read` rather than citing search snippets alone.
4. **Cross-check dates and contradictions**: verify figures, release dates, and conflicting claims directly against the read page text before writing.

## Output template

```markdown
# [Research Question / Title]

## Direct answer
[2–3 sentences directly answering the user's question with scope and recency.]

## Findings by theme
### [Theme 1]
- [Claim with exact figure/date] [1]

### [Theme 2]
- [Claim with exact figure/date] [2]

## Contradictions & gaps
- [Conflicting sources, outdated pages, or unanswered sub-questions]

## References
1. [Source title] — [verbatim URL]
2. [Source title] — [verbatim URL]
```

## Gotchas

- Never cite a URL that was not returned by a tool call, and never attribute a detail from a snippet as if the full page were verified.
- Always record publication or last-updated dates when sources disagree.
