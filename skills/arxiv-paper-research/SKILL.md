---
name: arxiv-paper-research
description: "Search ArXiv and scholarly papers, read full paper pages or HTML preprints as Markdown, and cross-check recent engineering coverage to build a literature review. Use when the user asks to survey research papers, compare methods across ArXiv preprints, or verify academic benchmarks, even without mentioning duang."
---

# ArXiv & Scholarly Paper Literature Review

Build a citation-verified literature review for a technical topic. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `papers.search`
   - `web.page.read`
   - `news.search`
2. **Search candidate papers** via `papers.search` with narrow technical queries (start with a small limit, 5–10).
3. **Read the top 1–3 primary sources** via `web.page.read` (prefer ArXiv HTML preprints, abstract pages, or linked companion READMEs over relying solely on search snippets).
4. **Cross-check adoption and reproductions** with `news.search` for independent benchmarks, open-source releases, or reported limitations.
5. **Verify citations** against returned payloads before drafting; treat `no_result` as an explicit gap.

## Output template

```markdown
# Literature Review: [Topic]

## Synthesis
[Key consensus, methodological tradeoffs, and open gaps across the surveyed papers.]

## Paper comparison
| Paper | Authors & year | Core method | Reported results / limits | URL |
| --- | --- | --- | --- | --- |
| [exact title] | [authors, YYYY] | [concise method] | [quoted metrics or scope] | [verbatim URL] |

## Engineering & reproduction notes
- [Benchmark reproductions, production caveats, or `no_result` if none found]
```

## Gotchas

- Prefer ArXiv HTML URLs (`/html/...`) or abstract pages when reading with `web.page.read` rather than raw PDF links if the HTML preprint exists.
- Separate claims verified from full paper text from claims seen only in abstracts or snippets.
