---
name: public-records-due-diligence
description: "Run public-records and compliance due diligence on a company or counterparty across GLEIF LEI registries, SEC EDGAR XBRL financials, CourtListener US federal opinions, OpenSanctions watchlists, and patent filings. Use when the user asks for KYC, supplier screening, litigation checks, or public-records dossiers, even without mentioning duang."
---

# Public Records, Sanctions & Legal Due Diligence Dossier

Compile an audit-ready public-records and compliance dossier for a target company or counterparty. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `companies.registry.search`
   - `stocks.financials.get`
   - `legal.cases.search`
   - `compliance.sanctions.search`
   - `patents.search`
2. **Verify legal identity** via `companies.registry.search` (GLEIF LEI registry, `$0`) to confirm exact registered legal name, jurisdiction, and active status.
3. **Pull official financials** (for US public issuers) via `stocks.financials.get` (SEC EDGAR XBRL, `$0`) using the company's 10-digit CIK.
4. **Screen litigation & sanctions** via `legal.cases.search` (CourtListener, `$0`) and `compliance.sanctions.search` (OpenSanctions) using both legal name and trading name.
5. **Check IP & patent coverage** via `patents.search` to identify core granted patents or infringement exposure.

## Output template

```markdown
# Public Records Due Diligence: [Entity Name]

## Identity & Registry (GLEIF)
- Legal name / LEI / Jurisdiction / Status: [verified fields or `no_result`]

## SEC Financials (if public)
- Latest revenue / net income / cash & equivalents: [quoted XBRL figures]

## Sanctions & Watchlists (OpenSanctions)
- Matches found: [none or itemized hits with dataset & score]

## Litigation & Patent Summary
- Notable court opinions: [case name, court, date, URL]
- Key patents: [patent number, title, assignee, filing date]
```

## Gotchas

- Always distinguish between zero matches (`no_result`) and unscreened aliases; screen both parent legal names and DBA names.
- Never extrapolate private-company financials from SEC EDGAR when no CIK exists.
