---
phase: 17-gmgn-agent-api-integration
plan: "00"
subsystem: api
tags: [gmgn, solana, token-sourcing, api-verification, tdd]

# Dependency graph
requires:
  - phase: 15-coin-sourcing-observability
    provides: GmgnFetcher class and applyPreFilters interface that Plan 01 replaces
provides:
  - Confirmed GMGN Agent API base URL (openapi.gmgn.ai subdomain)
  - Confirmed auth mechanism (X-APIKEY header + timestamp + client_id query params)
  - Confirmed response envelope path (json.data.data.rank — double-nested)
  - Confirmed bluechip_owner_percentage scale (ratio 0-1, not percentage 0-100)
  - Confirmed is_honeypot behavior on Solana (returns integer 0, not null)
  - Failing RED test scaffold (8+ test cases) that Plan 01 must turn GREEN
affects:
  - 17-01 (Plan 01 implements GmgnFetcher using all confirmed findings here)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "ESM-safe fetch mocking via global monkey-patch (FetchCapture class) — jest.spyOn unavailable under --experimental-vm-modules without @jest/globals"
    - "TDD RED scaffold: tests written against target behavior before implementation"
    - "Wave 0 gate: operator-run verification script answers open questions before implementation"

key-files:
  created:
    - scripts/verify-gmgn-endpoint.ts
    - tests/unit/sourcing/gmgn-fetcher.test.ts
  modified: []

key-decisions:
  - "global.fetch monkey-patch used instead of jest.spyOn — jest global not accessible in ESM module scope under --experimental-vm-modules; @jest/globals not installed; FetchCapture class captures call count + RequestInit and restores original in finally block"
  - "RED state has 2 failing tests (A: no-key guard, H: X-APIKEY header) — tests C/D/E/F pass because current implementation is already fail-soft; Plan 01 only needs to add auth guard and switch from browser headers to X-APIKEY"
  - "Correct URL is openapi.gmgn.ai subdomain (not gmgn.ai) — openapi.gmgn.ai is the dedicated Agent API host"
  - "Auth requires ALL THREE: X-APIKEY header + timestamp query param + client_id query param — X-APIKEY alone returns 403"
  - "Response envelope is DOUBLE-NESTED: json.data.data.rank, not json.data.rank as assumed in research"
  - "bluechip_owner_percentage is RATIO scale (0-1): confirmed values 0.019279 and 0.00107261, so MIN_BLUECHIP_PCT = 0.01 in Plan 01"
  - "is_honeypot returns integer 0 on Solana (not null) — documented null-on-SOL behavior is incorrect for this API version"
  - "Test B mock envelope uses single-nested { data: { rank: [...] } } in RED scaffold — Plan 01 must update to double-nested { data: { data: { rank: [...] } } } when turning tests GREEN"

patterns-established:
  - "global.fetch monkey-patch: (global as Record<string, unknown>).fetch = mockFn — ESM-safe, no jest globals required"
  - "Wave 0 gate: operator-run verification script answers open questions before implementation begins"

requirements-completed: []

# Metrics
duration: 35min
completed: 2026-05-19
---

# Phase 17 Plan 00: GMGN Agent API Endpoint Verification Summary

**Confirmed GMGN Agent API on openapi.gmgn.ai with three-part auth (X-APIKEY + timestamp + client_id), double-nested json.data.data.rank envelope, and ratio-scale bluechip_owner_percentage — RED test scaffold ready for Plan 01**

## Performance

- **Duration:** ~35 min (Tasks 1-2 automated; Task 3 operator verification)
- **Started:** 2026-05-19T00:00:00Z
- **Completed:** 2026-05-19
- **Tasks:** 3 (2 automated + 1 human-verify checkpoint)
- **Files modified:** 2

## Accomplishments

- Endpoint verification script created and updated with confirmed API details: openapi.gmgn.ai host, three-part auth requirement, double-nested response path
- RED test scaffold created with 8 test cases (A-H) covering all GmgnFetcher behaviors that Plan 01 must implement
- All five research open questions answered from live API responses — Plan 01 has unambiguous implementation spec

## CRITICAL Findings for Plan 01

> These two findings deviate from plan assumptions. Plan 01 will silently fail without them.

### 1. Double-Nested Response Envelope

**The response envelope is `json.data.data.rank`, NOT `json.data.rank`.**

Raw HTTP response structure:
```json
{
  "code": 0,
  "data": {
    "code": 0,
    "data": {
      "rank": [...]
    },
    "message": "",
    "reason": ""
  }
}
```

Plan 01 MUST access rank via `json.data.data.rank`. Using `json.data.rank` returns `undefined` and silently produces an empty token list.

### 2. Three-Part Authentication (X-APIKEY alone is insufficient)

`X-APIKEY` header alone returns **403**. All three components are required on every request:

```
GET https://openapi.gmgn.ai/v1/market/rank?chain=sol&interval=24h&orderby=smart_degen_count&limit=20&timestamp=<unix_seconds>&client_id=<uuid>
X-APIKEY: <api-key>
```

Reference implementation:
```typescript
import { randomUUID } from 'crypto';

const timestamp = Math.floor(Date.now() / 1000);
const client_id = randomUUID();
const url = `https://openapi.gmgn.ai/v1/market/rank?chain=sol&interval=24h&orderby=smart_degen_count&limit=20&timestamp=${timestamp}&client_id=${client_id}`;
const headers = { 'X-APIKEY': process.env.GMGN_API_KEY! };
```

## Verified API Findings (2026-05-19)

### Q1: Correct API URL and Auth

- **Host:** `https://openapi.gmgn.ai` (NOT `gmgn.ai` — dedicated Agent API subdomain)
- **Endpoint:** `GET /v1/market/rank`
- **Auth header:** `X-APIKEY: <key>`
- **Required query params:** `timestamp=<unix_seconds>&client_id=<uuid>` (both required — missing either returns 403)
- **Demo key:** `gmgn_solbscbaseethmonadtron` (read-only, limited quota)

### Q2: bluechip_owner_percentage Scale

- **Scale: RATIO (0-1)** — confirmed from non-zero values in live response
- Confirmed values: `0.019279` (= 1.9%), `0.00107261` (= 0.107%)
- **Plan 01 MUST use `MIN_BLUECHIP_PCT = 0.01`** (= 1% threshold on ratio scale)
- The old plan assumed percentage scale with `MIN_BLUECHIP_PCT = 1` — that value is wrong for the Agent API

### Q3: is_honeypot on Solana

- Returns **`0` (integer)**, not `null` — all 20 tested Solana tokens returned `is_honeypot: 0`
- The documented "always null on SOL" behavior is incorrect for this API version
- Plan 01 filter: use `is_honeypot !== 1` to handle both `0` (safe, Solana) and `null` (unset/EVM)

### Q4: Response Envelope

- Outer envelope: `{ code: 0, data: { ... } }`
- Inner envelope: `{ code: 0, data: { rank: [...] }, message: '', reason: '' }`
- Access path: `json.data.data.rank`

### Q5: Additional Fields Confirmed Present

All of these fields are present in the Agent API rank response items:
- `renounced_mint` — mint authority renounced flag
- `renounced_freeze_account` — freeze authority renounced flag
- `smart_degen_count` — count of smart degen wallets holding
- `rug_ratio` — historical rug pull ratio for this token's deployer

## Task Commits

Each task was committed atomically:

1. **Task 1: Write endpoint verification script** - `a0c5878` (chore) — initial script; updated in-place after operator verification with confirmed URL, auth, and response path
2. **Task 2: Create failing test scaffold for GmgnFetcher** - `967cb45` (test) — RED state: 2 failing (A, H), remainder passing
3. **Task 3: Operator runs endpoint verification and records findings** - checkpoint completed; findings documented in this SUMMARY

**Plan metadata:** pending (this commit)

## Files Created/Modified

- `scripts/verify-gmgn-endpoint.ts` — One-shot verification script updated with confirmed openapi.gmgn.ai URL, three-part auth (X-APIKEY + timestamp + client_id via randomUUID), double-nested response path (json.data.data.rank), and inline Plan 01 guidance
- `tests/unit/sourcing/gmgn-fetcher.test.ts` — RED test scaffold; 8+ test cases (A-H) covering auth guard, X-APIKEY header, response parsing, network error, 5xx fail-soft, 401 no-retry, 429 retry exhaustion, applyPreFilters shape

## RED Test State (as of Task 2 commit 967cb45)

**2 failing (RED) — Plan 01 must turn these GREEN:**
- Test A: `fetch()` returns `[]` when `GMGN_API_KEY` is not set — FAILS (current code has no auth guard)
- Test H: `fetch()` sends `X-APIKEY` header — FAILS (current code sends browser `User-Agent` headers, not `X-APIKEY`)

**Passing (current behavior already correct):**
- Tests C/D/E/F: network error, 5xx, 401, 429 fail-soft paths — PASS (current implementation is already fail-soft)
- Test G + filter tests: `applyPreFilters()` shape and filter behavior — PASS (current implementation has these)
- Test B: 200 response parsing with `{ data: { rank: [...] } }` mock

**Plan 01 note on Test B:** The RED scaffold mock uses single-nested `{ data: { rank: [...] } }`. After Plan 01 switches to the confirmed double-nested path `json.data.data.rank`, the Test B mock MUST be updated to `{ data: { data: { rank: [...] } } }`. This is expected and documented here.

## Decisions Made

- `global.fetch` monkey-patch pattern used for ESM-safe mocking (jest.spyOn unavailable without @jest/globals under `--experimental-vm-modules`); `FetchCapture` class captures call count and RequestInit
- RED scaffold uses single-nested mock envelope — will need update in Plan 01 once double-nested path is implemented; documented so Plan 01 executor expects it
- `is_honeypot` filter should use `!== 1` to handle both `0` (Solana) and `null` (unset) correctly
- `MIN_BLUECHIP_PCT = 0.01` for ratio scale (1% threshold); old value of `1` was percentage scale and would be wrong

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] ESM jest global not available — switched from jest.spyOn to global.fetch monkey-patch**
- **Found during:** Task 2 (test scaffold creation)
- **Issue:** Plan specified `jest.spyOn(global, 'fetch')` but `jest` is not defined as a global in ESM module scope under `NODE_OPTIONS=--experimental-vm-modules`. `@jest/globals` is not installed.
- **Fix:** Replaced jest.SpyInstance + jest.spyOn with a `FetchCapture` class that monkey-patches `global.fetch` directly, restoring the original in a `finally` block. Semantically identical behavior — records call count, URL, RequestInit; restores original after test.
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Committed in:** `967cb45` (Task 2 commit)

**2. [Rule 3 - Blocking] DOM types (HeadersInit) not in scope — used Record<string, string>**
- **Found during:** Task 2 (test scaffold creation)
- **Issue:** tsconfig uses `lib: ["ES2022"]` without DOM libs. `HeadersInit` not available.
- **Fix:** Used `Record<string, string>` cast instead.
- **Files modified:** `tests/unit/sourcing/gmgn-fetcher.test.ts`
- **Committed in:** `967cb45` (Task 2 commit)

**3. [Rule 1 - Bug] Verification script updated with correct URL, host, auth params, and response path**
- **Found during:** Task 3 (operator verification)
- **Issue:** Initial script tested `gmgn.ai` candidate URLs per plan spec; actual API is at `openapi.gmgn.ai` with three-part auth and double-nested response envelope
- **Fix:** Script updated in-place: new host `openapi.gmgn.ai`, added `timestamp` + `client_id` query param generation via `randomUUID()`, updated response parsing to `json.data.data.rank`, added inline Plan 01 guidance in script output
- **Files modified:** `scripts/verify-gmgn-endpoint.ts`
- **Verification:** Script runs successfully and produces confirmed output with non-zero bluechip values

---

**Total deviations:** 3 auto-fixed (2 Rule 3 blocking type/runtime issues in Task 2; 1 Rule 1 bug fix in script after operator verification)
**Impact on plan:** All essential corrections. No scope creep. Plan 01 executor now has unambiguous, verified spec.

## Issues Encountered

- Jest ESM global availability: `jest` global not accessible in ESM test modules under `--experimental-vm-modules`. This is a known project-wide constraint. Resolved via `global.fetch` monkey-patch (same constraint applied in all other Phase 16/17 tests).
- Test B mock envelope will need update in Plan 01 (single-nested → double-nested) — this is a known discrepancy documented above, not a blocking issue.

## User Setup Required

None — no new environment variables beyond `GMGN_API_KEY` which is already documented in the project. The demo key `gmgn_solbscbaseethmonadtron` works for read-only verification.

## Next Phase Readiness

Plan 01 (17-01) can proceed immediately. All open questions are resolved:

1. **Correct URL:** `https://openapi.gmgn.ai/v1/market/rank`
2. **Correct auth:** `X-APIKEY` header + `timestamp=<unix_seconds>&client_id=<uuid>` query params (use `randomUUID()` from `node:crypto`)
3. **Correct response path:** `json.data.data.rank` (double-nested — do NOT use `json.data.rank`)
4. **Correct filter threshold:** `MIN_BLUECHIP_PCT = 0.01` (ratio scale 0-1)
5. **Correct is_honeypot filter:** `is_honeypot !== 1` (handles `0` on Solana and `null` if unset)
6. **Test B mock update needed:** Change `{ data: { rank: [...] } }` to `{ data: { data: { rank: [...] } } }` in the test file when turning GREEN

---
*Phase: 17-gmgn-agent-api-integration*
*Completed: 2026-05-19*
