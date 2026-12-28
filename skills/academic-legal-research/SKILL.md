---
name: academic-legal-research
description: "Research academic papers, SEC EDGAR public filings (10-K, 10-Q, 8-K), and US federal or state statutory codes to produce a primary-source memo. Use when the user asks for compliance research, regulatory background, SEC filing verification, or citation-backed technical and legal memos, even without mentioning duang."
---

# Academic, SEC Filings & Legal Statutes Research

Ground technical, financial, and compliance memos in verifiable primary documents. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `papers.search`
   - `stocks.filings.search`
   - `legal.statutes.search`
2. **Gather scholarly evidence** with `papers.search` (titles, authors, venues, years, citation counts, URLs).
3. **Pull public disclosures** with `stocks.filings.search` (target ticker or company name; filter to relevant 10-K, 10-Q, or 8-K filings).
4. **Verify statutory text** with `legal.statutes.search` for the exact US federal or state code sections at issue.
5. **Cross-check before writing**: confirm every citation, filing date, and section number appears verbatim in a tool response; document `no_result` gaps explicitly.

## Output template

```markdown
# [Research Memo Title]

## Direct conclusion
[2–3 sentences answering the question with primary-source scope and caveats.]

## Primary evidence
| Source type | Identifier / citation | Date | Relevant finding | URL |
| --- | --- | --- | --- | --- |
| Paper / SEC filing / Statute | [exact title, form, or code section] | [YYYY-MM-DD or year] | [quoted or summarized fact] | [verbatim URL] |

## Analysis & gaps
- [Synthesis connecting technical, financial, and statutory findings]
- **Unverified / `no_result` gaps**: [explicitly list missing jurisdictions, filings, or periods]
```

## Gotchas

- Never infer statutory section numbers or SEC filing dates from model memory; only cite identifiers returned by `duang`.
- Distinguish between peer-reviewed papers, preprints, company disclosures, and binding statutory text in the conclusion.
