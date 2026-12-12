# Portfolio Monitor update plan

## 1. Diagnose and group repository validation alerts

The owner saw generic `ValidationError` alerts for `local-agent` and `portfolio-monitor`, followed by `pydantic_core.ValidationError` alerts for `local-agent`. An exception class alone does not identify the failing operation or field.

- Keep the repository's last verified project in the published snapshot when a later read or review fails.
- Add safe operation-level diagnostics for GitHub MCP reads and Gemini summary/review calls. Include operation and exception type only; never log credentials, prompts, repository text, or raw responses.
- Retry Pydantic validation failures from GitHub MCP reads through the equivalent read-only GitHub REST endpoint.
- Keep summary normalization and snapshot schema validation explicit, and report safe schema field paths when available.
- Group repeated technical alerts by stable repository ID and operation/error signature. Group legacy generic alerts by repository. Keep content-review alerts separate.
- Show the number of occurrences and most recent time. Acknowledge means the owner saw the issue; mark it recovered only after that repository passes a later verification.

**Acceptance:** Repeated occurrences appear as one actionable technical alert. Acknowledgment and recovery are distinct. A failing run preserves the last verified project.

## 2. Limit activity to the five newest events

- Return events newest first.
- Show the five newest events by default.
- When there are more than five, show an accessible **Show all activity (N)** disclosure. Expanding shows the older events once. Keep the expanded state through dashboard polling.

**Acceptance:** Five or fewer events show without a disclosure. Six events show five by default and all six once expanded.

## 3. Add researched company examples and icons

- Keep a versioned reference list of the top 25 US-headquartered public technology companies by market capitalization. Record the ranking date, source, and inclusion method.
- Publish a company/technology example only when a first-party engineering article or technical talk supports that pairing. Unsupported pairings stay omitted.
- Match common technology aliases, such as `React.js` and `React`, case-insensitively.
- Display a small company mark, company name, rank, concrete use, and source link. Legacy snapshots without icon metadata must continue to render with a text fallback.
- Use locally generated initials and colors for the marks; do not copy external brand artwork.

**Acceptance:** A project with a supported technology shows a sourced company use. Projects with no supported match make no company claim.

## Final verification and operating constraint

- Verify alert aggregation/recovery, activity expansion, company catalog matching, and legacy icon fallback with local fixtures.
- Run the Worker tests, browser smoke tests, production build, and agent unit tests when the Python dependencies are available.
- Apply the D1 migration and deploy the monitor app after local checks pass.
- Do not launch a production manual sync as part of this repair. The owner asked to avoid model-token use; Gemini-backed summary/review calls remain for the owner's next manual sync. Then inspect both repository outcomes and the published portfolio snapshot.
