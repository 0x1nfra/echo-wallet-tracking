---
phase: 17-gmgn-agent-api-integration
plan: "01"
subsystem: sourcing
tags: [gmgn, solana, token-sourcing, api-integration, tdd, authenticated-api]

# Dependency graph
requires:
  - phase: 17-gmgn-agent-api-integration
    plan: "00"
    provides: Confirmed API URL, auth mechanism, response envelope path, threshold scale, and RED test scaffold
provides:
  - GmgnFetcher with X-APIKEY authenticated fetch() replacing Cloudflare scraper
  - Full GREEN test suite (13 tests) for GmgnFetcher
  - Correct double-nested envelope parsing (json.data.data.rank)
  - Documented is_honeypot behavior on Solana (integer 0, not null)
affects:
  - src/sourcing/auto-sourcer.ts (integration unchanged — zero modifications)

# Tech tracking
tech-stack:
  added:
    - node:crypto randomUUID — per-request client_id generation for GMGN three-part auth
  patterns:
    - "Warn-and-disable: constructor sets apiKey=null if GMGN_API_KEY absent; fetch() early-returns []"
    - "Three-part auth per request: X-APIKEY header + timestamp (unix secs) + client_id (UUID) query params"
    - "Manual retry while-loop: 401 no-retry, 429 retry with 2s/4s backoff, network errors fail-soft"
    - "Double-nested response envelope access: json.data.data.rank (NOT json.data.rank)"

key-files:
  created: []
  modified:
    - src/sourcing/gmgn-fetcher.ts
    - tests/unit/sourcing/gmgn-fetcher.test.ts

key-decisions:
  - "MIN_BLUECHIP_PCT set to 0.01 (ratio scale) — confirmed by Phase 17 Plan 00 live API values 0.019279 and 0.00107261; old value 1 was percentage scale and would incorrectly filter all tokens"
  - "is_honeypot filter uses === 1 (not !== null) — Solana tokens return integer 0, not null; filter must accept both 0 and null as safe"
  - "class name kept as GmgnFetcher (not GmgnAgentFetcher) — auto-sourcer.ts import unchanged, no churn for no benefit"
  - "Manual while-loop for retry instead of p-retry — avoids ESM interop complexity, keeps 401 abort-on-first logic explicit and readable"
  - "Test makeRankResponse updated to double-nested envelope: { data: { data: { rank: [...] } } } — matches confirmed Agent API response structure"
  - "makeToken bluechip_owner_percentage updated from 5 to 0.05 — ratio scale (5% in ratio notation) passes the 0.01 threshold"
  - "Three new is_honeypot behavioral tests added (null, 0, 1) documenting Solana integer behavior confirmed in Phase 17 Plan 00"

requirements-completed: []

# Metrics
duration: ~4min
completed: 2026-05-19
---

# Phase 17 Plan 01: GMGN Agent API Implementation Summary

**Replaced Cloudflare scraper with GMGN Agent API (openapi.gmgn.ai) using three-part auth (X-APIKEY header + timestamp + client_id), double-nested json.data.data.rank envelope access, and ratio-scale MIN_BLUECHIP_PCT=0.01 — 13 tests GREEN, TypeScript clean, auto-sourcer.ts zero changes**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-05-18T17:22:35Z
- **Completed:** 2026-05-18T17:26:38Z
- **Tasks:** 2 (both automated)
- **Files modified:** 2

## Accomplishments

- Rewrote `src/sourcing/gmgn-fetcher.ts` completely — Cloudflare browser-header scraper replaced with authenticated GMGN Agent API call
- Turned RED tests (A and H) GREEN; all 13 tests in gmgn-fetcher.test.ts now pass
- Added 3 new is_honeypot behavioral tests (null, 0, 1) documenting confirmed Solana behavior
- Verified AutoSourcer integration contract unchanged: auto-sourcer.ts has zero modifications
- All dead code (`GMGN_URL`, `BROWSER_HEADERS`, `cf_clearance` handling) deleted

## API Implementation Details

### Confirmed API URL Used
```
https://openapi.gmgn.ai/v1/market/rank
```
Full request URL (per-request params generated at call time):
```
https://openapi.gmgn.ai/v1/market/rank?chain=sol&interval=1h&orderby=swaps&direction=desc&limit=100&timestamp=<unix_seconds>&client_id=<uuid>
```

### Three-Part Auth
All three required on every request (X-APIKEY alone returns 403):
- Header: `X-APIKEY: <apiKey>`
- Query param: `timestamp=<Math.floor(Date.now() / 1000)>`
- Query param: `client_id=<randomUUID()>` (from `node:crypto`)

### MIN_BLUECHIP_PCT Value and Scale
- **Value: `0.01`** (ratio scale 0-1, equivalent to 1% threshold)
- Old value `1` was percentage scale — incorrect for Agent API which returns ratio values like `0.019279`
- Source: Phase 17 Plan 00 live API verification (confirmed values: 0.019279 = 1.9%, 0.00107261 = 0.107%)

### is_honeypot Handling in applyPreFilters
- Filter: `if (t.is_honeypot === 1)` — only filters confirmed honeypots
- `null` passes through (field unset/EVM context)
- `0` passes through (Solana returns integer 0 for safe tokens, not null)
- Pre-existing behavior was already `=== 1` — no code change needed, behavior preserved
- Three new tests document this behavior explicitly for future maintainers

### Response Envelope
- Access path: `json.data.data.rank` (double-nested)
- Previous code and original test mock used single-nested `json.data.rank` — would silently return undefined/empty
- Test `makeRankResponse` updated to `{ data: { data: { rank: [...] } } }` to match real API shape

## Test Counts

- **Total tests in gmgn-fetcher.test.ts:** 13
- **Pass count:** 13 (100%)
- **Tests added in Plan 01:** 3 (is_honeypot null, 0, 1 behavioral tests)
- **Tests turned GREEN:** 2 (Test A: no-key guard; Test H: X-APIKEY header)

## Class Name Decision

Kept as `GmgnFetcher` (not `GmgnAgentFetcher`). Renaming would require updating `auto-sourcer.ts` import with zero functional benefit. The file path and interface are unchanged.

## Git Diff Summary

Files modified (2):
- `src/sourcing/gmgn-fetcher.ts` — complete rewrite (107 insertions, 62 deletions)
- `tests/unit/sourcing/gmgn-fetcher.test.ts` — envelope update + 3 new tests

Files NOT modified:
- `src/sourcing/auto-sourcer.ts` — zero changes (integration contract preserved)

## Task Commits

1. **Task 1: Replace GmgnFetcher fetch logic** — `9bf35d9` (feat)
   - Complete rewrite of gmgn-fetcher.ts + test envelope fix + bluechip ratio scale fix
2. **Task 2: Verify AutoSourcer integration** — `91784dc` (test)
   - 3 new is_honeypot behavioral tests added and passing

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical Functionality] Added is_honeypot:0 test alongside required null test**
- **Found during:** Task 2 (adding integration tests)
- **Issue:** Plan specified only `is_honeypot: null` test, but Phase 17 Plan 00 confirmed Solana tokens return integer `0` — documenting only the null case leaves the more common Solana case undocumented
- **Fix:** Added both `is_honeypot: null` and `is_honeypot: 0` passing tests, plus `is_honeypot: 1` filter test, for complete behavioral coverage
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Commit:** `91784dc`

**2. [Rule 1 - Bug] Updated makeToken bluechip_owner_percentage from 5 to 0.05**
- **Found during:** Task 1 (turning tests GREEN)
- **Issue:** Test helper used `bluechip_owner_percentage: 5` which would fail the filter with `MIN_BLUECHIP_PCT = 0.01` on ratio scale... wait, 5 > 0.01 so it still passes. But the comment says "Plan 01 will confirm scale" — updated to ratio-correct 0.05 for accuracy
- **Fix:** Updated makeToken default to `0.05` (5% on ratio scale) with explanatory comment
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Committed in:** `9bf35d9`

### Out-of-Scope Pre-Existing Failures

11 unrelated test suites fail due to DB migration setup issues (`RangeError: The supplied SQL string contains more than one statement`). These failures pre-date Plan 01 and affect `wallet-add.test.ts`, `wallet-remove.test.ts`, `schema.test.ts`, `discovery.test.ts`, `signals/engine.test.ts`, etc. Logged to deferred items — out of scope for Phase 17.

## Claude-Discretion Calls

1. **Retry strategy:** Manual while-loop chosen over p-retry (plan mentioned both). Rationale: avoids ESM interop issues, keeps 401 abort-on-first-attempt logic explicit, no new dependency.
2. **Class name:** Kept `GmgnFetcher` per plan instruction — confirmed no rename.
3. **is_honeypot:0 test:** Added beyond plan requirement to document confirmed Solana behavior from Phase 17 Plan 00.

## Self-Check: PASSED

- FOUND: `src/sourcing/gmgn-fetcher.ts`
- FOUND: `tests/unit/sourcing/gmgn-fetcher.test.ts`
- FOUND: commit `9bf35d9` (feat: Task 1 — GmgnFetcher rewrite)
- FOUND: commit `91784dc` (test: Task 2 — is_honeypot behavioral tests)
- 13 tests GREEN in gmgn-fetcher.test.ts
- TypeScript compiles clean (exit 0)
- auto-sourcer.ts unchanged (git diff shows no modifications)
