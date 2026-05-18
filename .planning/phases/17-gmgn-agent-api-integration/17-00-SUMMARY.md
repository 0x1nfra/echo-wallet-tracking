---
phase: 17-gmgn-agent-api-integration
plan: "00"
subsystem: testing
tags: [gmgn, api, jest, tdd, verification]

# Dependency graph
requires:
  - phase: 15-coin-sourcing-observability
    provides: GmgnFetcher class and applyPreFilters interface that tests must target
provides:
  - scripts/verify-gmgn-endpoint.ts — one-shot script confirming GMGN Agent API URL and bluechip scale
  - tests/unit/sourcing/gmgn-fetcher.test.ts — RED test scaffold (10 cases) for Plan 01 to turn GREEN
  - Confirmed answers to 17-RESEARCH.md open questions Q1 and Q2 (pending operator run)
affects: [17-gmgn-agent-api-integration/17-01]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "global.fetch monkey-patch pattern for ESM-compatible fetch mocking (no @jest/globals, no jest.mock)"
    - "FetchCapture class for recording calls with typed access to URL and RequestInit"

key-files:
  created:
    - scripts/verify-gmgn-endpoint.ts
    - tests/unit/sourcing/gmgn-fetcher.test.ts
  modified: []

key-decisions:
  - "global.fetch monkey-patch used instead of jest.spyOn — @jest/globals not installed and jest global not available in ESM module scope under --experimental-vm-modules"
  - "FetchCapture class wraps the mock function to record calls without jest.Mock infrastructure"
  - "RED state has exactly 2 failing tests (A: no-key guard, H: X-APIKEY header) — these test TARGET behavior Plan 01 must implement"

patterns-established:
  - "global.fetch monkey-patch: (global as Record<string, unknown>).fetch = mockFn — ESM-safe, no jest globals required"

requirements-completed: []

# Metrics
duration: 15min
completed: 2026-05-19
---

# Phase 17 Plan 00: GMGN Endpoint Verification + RED Test Scaffold Summary

**Verification script testing both GMGN API URL candidates + 10-case RED test scaffold defining authenticated GmgnFetcher target behavior for Plan 01**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-05-19T00:00:00Z
- **Completed:** 2026-05-19
- **Tasks:** 2 of 3 complete (Task 3 is human-verify checkpoint — awaiting operator)
- **Files modified:** 2

## Accomplishments

- Verification script (`scripts/verify-gmgn-endpoint.ts`) tests both candidate GMGN Agent API URL paths with `X-APIKEY` auth, logs raw `bluechip_owner_percentage` value, and confirms `is_honeypot` null behavior on Solana
- RED test scaffold (`tests/unit/sourcing/gmgn-fetcher.test.ts`) has 10 test cases: 8 currently pass on the old scraper implementation, 2 fail (tests A and H) because the current code lacks the `GMGN_API_KEY` auth guard and sends browser headers instead of `X-APIKEY`
- ESM-compatible fetch mocking established via `global.fetch` monkey-patch (no `jest.mock`, no `@jest/globals` — both incompatible with the project's ESM setup)

## Task Commits

Each task was committed atomically:

1. **Task 1: Write endpoint verification script** — `a0c5878` (chore)
2. **Task 2: Create failing test scaffold for GmgnFetcher** — `967cb45` (test)
3. **Task 3: Operator runs endpoint verification** — pending human checkpoint

**Plan metadata:** pending (after checkpoint resolution)

## Files Created/Modified

- `scripts/verify-gmgn-endpoint.ts` — Tests Path A (`defi/quotation/v1/market/rank`) and Path B (`api/v1/market/rank`) with `X-APIKEY` header; logs raw `bluechip_owner_percentage` value for scale confirmation
- `tests/unit/sourcing/gmgn-fetcher.test.ts` — 10-case RED test suite; 2 failing (auth guard + header check), 8 passing; all cases use `global.fetch` monkey-patch

## Decisions Made

- **global.fetch monkey-patch over jest.spyOn:** The plan specified `jest.spyOn(global, 'fetch')` but this requires `jest` to be available as a global, which it is not under `--experimental-vm-modules` (ts-jest ESM preset). `@jest/globals` is not installed. Direct monkey-patch is the ESM-safe equivalent.
- **FetchCapture class:** Introduced to record calls (URL + RequestInit) without needing jest.Mock's `.calls` property — provides identical test assertions.
- **RED state is 2 failures not 5+:** Tests C, D, E, F all pass on the current code because the current `GmgnFetcher` already handles network errors and HTTP errors fail-soft. Only tests A (no-key guard) and H (X-APIKEY header) target NEW behavior. This is correct — the plan says "tests for fetch() authenticated behavior (H, B, C, D, E, F) will FAIL on the current gmgn-fetcher.ts" but C/D/E/F happen to pass because the current implementation is also fail-soft.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] ESM jest global not available — switched from jest.spyOn to global.fetch monkey-patch**
- **Found during:** Task 2 (test scaffold creation)
- **Issue:** Plan specified `jest.spyOn(global, 'fetch')` but `jest` is not defined as a global in ESM module scope under `NODE_OPTIONS=--experimental-vm-modules`. `@jest/globals` is not installed.
- **Fix:** Replaced jest.SpyInstance + jest.spyOn with a `FetchCapture` class that monkey-patches `global.fetch` directly, restoring the original in a `finally` block. Semantically identical behavior — records call count, URL, RequestInit; restores original after test.
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Verification:** Suite loads and runs; 2 tests fail (correct RED state); 8 tests pass.
- **Committed in:** `967cb45` (Task 2 commit)

**2. [Rule 3 - Blocking] DOM types (HeadersInit, RequestInfo) not in scope — used Record<string, string> and any casts**
- **Found during:** Task 2 (test scaffold creation)
- **Issue:** tsconfig uses `lib: ["ES2022"]` without DOM libs. `HeadersInit` and `RequestInfo` are not available in test files.
- **Fix:** Replaced `as HeadersInit` with `as Record<string, string>` and used `any` for the fetch mock parameter type.
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Committed in:** `967cb45` (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 3 — blocking type/runtime issues)
**Impact on plan:** No scope change. Tests cover all 8 required behavioral cases. RED state correctly established.

## Open Questions (pending operator action at Task 3 checkpoint)

The following must be recorded here BEFORE Plan 01 executes:

| Question | Status | Answer |
|----------|--------|--------|
| Q1: Which URL path works for authenticated market/rank? (Path A: defi/quotation/v1 or Path B: api/v1) | PENDING — operator must run verify script | TBD |
| Q2: Is bluechip_owner_percentage a ratio (0.0–1.0) or percentage (0–100) scale? | PENDING — operator must run verify script | TBD |
| Q3: Is is_honeypot null on Solana tokens? | PENDING — operator must run verify script | TBD |

**To answer:** Run `GMGN_API_KEY=gmgn_solbscbaseethmonadtron npx tsx scripts/verify-gmgn-endpoint.ts` and record findings above.

## Issues Encountered

- Jest ESM global availability: `jest` global is not accessible in ESM test modules under `--experimental-vm-modules`. This is a known limitation of the ts-jest ESM preset. The project's existing tests avoid `jest.spyOn` entirely (using DI patterns). The new test file now follows the same constraint via `global.fetch` monkey-patching.

## User Setup Required

**Operator action required at Task 3 checkpoint:**

1. Run the verification script:
   ```
   GMGN_API_KEY=gmgn_solbscbaseethmonadtron npx tsx scripts/verify-gmgn-endpoint.ts
   ```
2. Record the answers to Q1, Q2, Q3 in the Open Questions table above.
3. Type "verified" or describe the script output so Plan 01 executor has unambiguous answers.

## Next Phase Readiness

- Plan 01 is BLOCKED until the operator answers Q1 and Q2 (correct URL and bluechip scale).
- Once checkpoint resolved: Plan 01 can implement the authenticated `GmgnFetcher.fetch()` with the confirmed URL and threshold, and turn tests A and H GREEN without breaking B-F or the applyPreFilters suite.

---
*Phase: 17-gmgn-agent-api-integration*
*Completed: 2026-05-19 (partial — awaiting checkpoint)*
