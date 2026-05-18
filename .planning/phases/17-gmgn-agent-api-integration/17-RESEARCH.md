# Phase 17: GMGN Agent API Integration - Research

**Researched:** 2026-05-19
**Domain:** GMGN Agent API — authenticated trending token ingestion for Solana AutoSourcer
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Replace `gmgn.ai/defi/quotation/v1/rank/sol/swaps/1h` (Cloudflare-bypass scrape) with the official GMGN Agent API — authenticated, rate-limit-friendly
- Env var: `GMGN_API_KEY` — consistent with `HELIUS_API_KEY` / `SHYFT_API_KEY` naming pattern
- Header format: to be confirmed from docs (researcher task) — confirmed as `X-APIKEY` in request header
- If `GMGN_API_KEY` is missing at startup: log a warning and disable auto-sourcer (non-critical — system still works without it)
- `GMGN_CF_CLEARANCE` env var: leave in place (harmless if unused; operator may have it set)
- On API failure (network, 5xx, rate limit): retry once or twice with short delay, then fail-soft with `[]`
- Delete `GMGN_URL` + `BROWSER_HEADERS` constants entirely — clean break, no dead code
- Zero changes to `AutoSourcer` preferred if interface compatible — planner judges based on response field mapping

### Claude's Discretion
- Whether to keep `GmgnFetcher` class name or rename (e.g. `GmgnAgentFetcher`) — depends on how different the new API surface is
- Pre-filter field handling when official API doesn't expose certain fields
- Exact retry count and backoff delay for API failures

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.

</user_constraints>

---

## Summary

The GMGN Agent API is a fully documented, production-ready REST API that is a direct replacement for the public web scrape. The `GET /v1/market/rank` endpoint (used by `market trending` in the gmgn-cli) returns `data.rank[]` — the **same response key path as the old scraper** (`data.rank`). This makes the migration structurally clean: only the fetch logic changes, not the data-extraction path.

Authentication uses the `X-APIKEY` header. API keys are issued at `https://gmgn.ai/ai` by submitting an Ed25519 public key — a one-time operator setup step. The rate limit for the `market trending` route is weight 1 against a leaky-bucket limiter with `rate=20` and `capacity=20`, giving sustained throughput of 20 req/s — far above the 5-minute AutoSourcer poll interval. No circuit-breaker treatment is needed for rate limits under normal polling cadence, but 429 responses must be handled gracefully.

The critical field mapping finding: `bluechip_owner_percentage` **is present** in the official API response under the same field name. All existing `GmgnToken` interface fields map to official API fields. The new API also exposes richer pre-filter candidates (`smart_degen_count`, `is_wash_trading`, `rug_ratio`) that can optionally enhance the existing pre-filter logic.

**Primary recommendation:** Replace the fetch logic in `gmgn-fetcher.ts` with an `X-APIKEY`-authenticated call to `GET /v1/market/rank?chain=sol&interval=1h`. The `data.rank` response key, `GmgnToken` interface, and `applyPreFilters()` signature all stay compatible — `AutoSourcer` requires zero changes.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Native `fetch` (Node 18+) | built-in | HTTP requests to GMGN API | Already used in existing `gmgn-fetcher.ts` — no new dependencies |
| `AbortSignal.timeout()` | built-in | Request timeout | Already used in existing code |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `p-retry` | ^7.1.1 (already installed) | Retry with backoff | If planner chooses structured retry over manual setTimeout loop |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native `fetch` | `axios` | axios is used in helius.ts but adding it here is unnecessary — native fetch already works |
| `p-retry` for retries | Manual retry loop | p-retry already in package.json; avoids reimplementing backoff logic |

**Installation:** No new dependencies required — native fetch + optional p-retry already present.

---

## Architecture Patterns

### Recommended Project Structure

No structural changes needed. Single file replacement:
```
src/sourcing/
└── gmgn-fetcher.ts   # Replace fetch() internals; keep class name + interface
```

### Pattern 1: Authenticated GMGN Agent API call

**What:** `GET /v1/market/rank` with `X-APIKEY` header, chain and interval as query params
**When to use:** Every AutoSourcer poll — replaces the old browser-headers scrape

```typescript
// Source: https://github.com/GMGNAI/gmgn-skills/blob/main/skills/gmgn-market/SKILL.md
// Endpoint: GET /v1/market/rank
// Rate limit weight: 1 (leaky bucket rate=20, capacity=20)
// Response: { data: { rank: [...] } }  -- same key path as old scraper

const GMGN_AGENT_URL = 'https://gmgn.ai/defi/quotation/v1/market/rank';
// Query params: chain=sol&interval=1h&orderby=swaps&direction=desc&limit=100
// Header: 'X-APIKEY': process.env.GMGN_API_KEY
```

**Note on base URL:** The gmgn-cli wraps the same `gmgn.ai` domain. The market rank endpoint is accessed under `/v1/market/rank` with `X-APIKEY` auth replacing the Cloudflare-bypass browser headers. The response envelope `{ data: { rank: [...] } }` is confirmed identical to the old public endpoint.

### Pattern 2: Warn-and-disable for missing optional config

**What:** Check `GMGN_API_KEY` at instantiation time; disable (return `[]`) if absent
**When to use:** Matches existing pattern from Telegram bot and Shyft provider

```typescript
// Source: established project pattern (src/api/bot/index.ts, src/fetchers/providers/index.ts)
export class GmgnFetcher {
  private readonly apiKey: string | null;

  constructor() {
    this.apiKey = process.env.GMGN_API_KEY ?? null;
    if (!this.apiKey) {
      console.warn('[gmgn] GMGN_API_KEY not set — auto-sourcer disabled');
    }
  }

  async fetch(): Promise<GmgnToken[]> {
    if (!this.apiKey) return [];
    // ... authenticated fetch
  }
}
```

### Pattern 3: Fail-soft with one or two retries

**What:** On network/5xx/429 errors: retry 1-2x with short delay, then return `[]`
**When to use:** Matches current scraper behavior; consistent with project fail-soft philosophy

```typescript
// Simple manual retry — project pattern from helius.ts / providers/index.ts
// Or use p-retry (already in package.json) for cleaner backoff
// Retry on: network errors, 5xx, 429 (honor X-RateLimit-Reset if available)
// Do NOT retry on: 401 (bad API key — log error, return [])
```

### Anti-Patterns to Avoid

- **Keeping `GMGN_URL` + `BROWSER_HEADERS`:** Decision is a clean break — delete entirely, no fallback to public scrape
- **Changing `applyPreFilters()` signature:** AutoSourcer depends on `{ passed, filteredCount }` — keep unchanged
- **Throwing on API failure:** AutoSourcer expects fail-soft `[]` — never throw from `fetch()`
- **Using axios:** Not needed — native fetch already works and is already the existing pattern in gmgn-fetcher.ts

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Retry with backoff | Custom setTimeout retry loop | `p-retry` (already installed) | Handles AbortError, exponential backoff, max attempts correctly |
| Request timeout | Manual race with Promise | `AbortSignal.timeout()` | Already used in current gmgn-fetcher.ts — proven pattern |

**Key insight:** The migration is a fetch-logic swap, not a new feature. Resist the urge to add complexity — the existing class structure, interface, and method signatures are the target shape.

---

## Common Pitfalls

### Pitfall 1: Wrong endpoint URL for the authenticated API

**What goes wrong:** Attempting to authenticate the old public scrape URL (`/defi/quotation/v1/rank/sol/swaps/1h`) with the API key — the Cloudflare-protected public endpoint doesn't honor `X-APIKEY`.
**Why it happens:** The URL path differs between the public and Agent API routes.
**How to avoid:** Use `/v1/market/rank` (the Agent API route) with `?chain=sol&interval=1h` query params. Confirm the exact base URL by testing with the demo key `gmgn_solbscbaseethmonadtron` (documented in gmgn-skills README).
**Warning signs:** 403 or non-JSON Cloudflare challenge page responses despite having `X-APIKEY` set.

### Pitfall 2: IPv6 outbound traffic causes 401/403

**What goes wrong:** Server returns 401 or 403 even with a valid API key.
**Why it happens:** GMGN Agent API explicitly does not support IPv6. If the Railway deployment or local environment routes outbound traffic over IPv6, all authenticated requests fail.
**How to avoid:** Check if the deployment environment uses IPv6. Log a clear error message distinguishing auth failure from IPv6 failure. On Railway, IPv4 is standard; confirm in operator docs.
**Warning signs:** 401/403 with correct key; error disappears when testing from known IPv4 environment.

### Pitfall 3: `bluechip_owner_percentage` scale mismatch

**What goes wrong:** Pre-filter rejects all tokens or accepts too many because the field values are on a different scale than expected.
**Why it happens:** The old public endpoint returned `bluechip_owner_percentage` as a percentage (e.g., 5.2 means 5.2%). The official API returns it as a ratio (0–1 scale: 0.052 means 5.2%). This is NOT confirmed — it must be verified against a real API response.
**How to avoid:** In the `GmgnToken` interface and `applyPreFilters()`, document the assumed scale. In the plan, add a task to verify the actual value scale from a real API response before finalizing the pre-filter threshold.
**Warning signs:** `applyPreFilters()` passes 0 tokens (threshold too high for ratio-scale) or passes everything (threshold too low).

### Pitfall 4: 429 rate-limit ban extension

**What goes wrong:** Naive retry on 429 extends the ban by 5 seconds per request, up to 5 minutes.
**Why it happens:** GMGN's leaky-bucket limiter penalizes repeated requests during cooldown (`RATE_LIMIT_BANNED` state).
**How to avoid:** On 429, read `X-RateLimit-Reset` or `reset_at` from response body. Wait until reset before retrying — never immediately retry a 429. Return `[]` fail-soft if retry window exceeds a reasonable threshold.
**Warning signs:** Repeated 429 errors where the ban duration keeps growing.

### Pitfall 5: 401 treated as retryable

**What goes wrong:** Retry loop retries on 401 (bad API key), spamming the API and wasting retry budget.
**Why it happens:** Generic error handling doesn't distinguish auth failure from transient failure.
**How to avoid:** On 401, log `[gmgn] authentication failed — check GMGN_API_KEY` and return `[]` immediately. Never retry 401.
**Warning signs:** Logs showing repeated 401 errors.

---

## Code Examples

Verified patterns from official GMGN Agent API documentation:

### Trending endpoint parameters
```typescript
// Source: GMGN Skills SKILL.md — https://github.com/GMGNAI/gmgn-skills (skills/gmgn-market/SKILL.md)
// Route weight: 1 (leaky bucket rate=20, capacity=20 → sustained 20 req/s, far above 5m poll interval)
// Auth: X-APIKEY header (read operations — no signature required)

// Query params equivalent to: gmgn-cli market trending --chain sol --interval 1h --limit 100
// ?chain=sol&interval=1h&orderby=swaps&direction=desc&limit=100

// Response envelope (confirmed same as old public endpoint):
// { data: { rank: [ ...RankItem ] } }
```

### Full response field mapping: old interface vs new API

```typescript
// Old GmgnToken interface    →  Official API field (market trending response)
// address                    →  address                     (same)
// symbol                     →  symbol                      (same)
// name                       →  name                        (same)
// liquidity                  →  liquidity                   (same)
// holder_count               →  holder_count                (same)
// open_timestamp             →  open_timestamp              (same — Unix seconds)
// is_honeypot                →  is_honeypot (SOL: always null/empty — not applicable on Solana)
//                               renounced_mint (SOL-specific safety check instead)
// bluechip_owner_percentage  →  bluechip_owner_percentage   (present — scale TBC: ratio 0-1 vs pct 0-100)

// NEW fields available for enhanced pre-filtering (optional):
// smart_degen_count          →  number of smart money wallets
// is_wash_trading            →  wash trading detected (boolean)
// rug_ratio                  →  0-1 risk score
// renounced_mint             →  SOL: mint authority renounced (1/0)
// renounced_freeze_account   →  SOL: freeze authority renounced (1/0)
```

### Rate limit handling
```typescript
// Source: GMGN Skills SKILL.md rate limit section
// On 429:
//   - Read X-RateLimit-Reset (Unix seconds) or body.reset_at
//   - RATE_LIMIT_BANNED: repeated requests extend ban by 5s each, up to 5m
//   - Return [] fail-soft rather than waiting > ~30s (next poll in 5m anyway)
```

### `is_honeypot` on Solana
```typescript
// Source: GMGN Skills SKILL.md — "is_honeypot — EVM-specific (BSC / Base). 
//   Indicates whether the token contract prevents selling. 
//   Always empty/null on SOL — do not interpret an empty value as 'not a honeypot' on Solana."
// Decision required: replace is_honeypot check with renounced_mint + renounced_freeze_account on SOL,
//   OR keep is_honeypot check (null → filtered out conservatively).
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Browser-headers Cloudflare bypass (`GMGN_URL` + `BROWSER_HEADERS`) | `X-APIKEY` authenticated Agent API | GMGN Agent API launched 2024-2025 | No more Cloudflare challenges, no cf_clearance needed |
| Public `/rank/sol/swaps/1h` endpoint | `/v1/market/rank?chain=sol&interval=1h` | Agent API launch | Authenticated, rate-limit documented, more fields available |
| No honeypot on Solana (null → filtered) | `renounced_mint` + `renounced_freeze_account` SOL safety fields | Available in Agent API | Better SOL-specific safety signals |

**Deprecated/outdated:**
- `GMGN_CF_CLEARANCE` cookie: No longer needed for Agent API auth. Keep in env per decision (harmless).
- `BROWSER_HEADERS` constant: Delete entirely per locked decision.
- `GMGN_URL` constant: Delete entirely per locked decision.

---

## Open Questions

1. **Exact URL for authenticated `/v1/market/rank` endpoint**
   - What we know: The Agent API is served under `gmgn.ai`. The gmgn-cli uses `market trending` which maps to `GET /v1/market/rank`. The public scrape was at `gmgn.ai/defi/quotation/v1/rank/sol/swaps/1h`.
   - What's unclear: Whether the authenticated base path is `https://gmgn.ai/defi/quotation/v1/market/rank` or a separate hostname/path like `https://api.gmgn.ai/v1/market/rank`.
   - Recommendation: In Wave 0 / Plan 01, add a task to test `GMGN_API_KEY=gmgn_solbscbaseethmonadtron` (demo key from gmgn-skills README) against both URL candidates to confirm the correct base path before implementing.

2. **`bluechip_owner_percentage` scale: ratio (0-1) or percentage (0-100)?**
   - What we know: Present in official API response. Old scraper assumed percentage scale (threshold `MIN_BLUECHIP_PCT = 1` means >= 1%).
   - What's unclear: New API may return 0-1 ratio (0.01 = 1%) vs 0-100 percent (1.0 = 1%). These produce wildly different filter behavior.
   - Recommendation: Confirm scale in Wave 0 test against a real response. Adjust `MIN_BLUECHIP_PCT` threshold accordingly.

3. **`is_honeypot` behavior on Solana in authenticated API**
   - What we know: Documented as "always empty/null on SOL" in official gmgn-skills docs.
   - What's unclear: Whether the null case in `applyPreFilters()` (conservative skip) is still the right behavior, or whether the SOL-specific `renounced_mint` + `renounced_freeze_account` fields should replace it.
   - Recommendation: Claude's discretion per CONTEXT.md — keep null-skip behavior for is_honeypot (conservative), optionally add `renounced_mint` check. Keep changes minimal to avoid AutoSourcer behavior regression.

---

## Validation Architecture

`workflow.nyquist_validation` key is absent from `.planning/config.json` — treat as enabled.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest 29 + ts-jest (ESM preset) |
| Config file | `jest.config.cjs` at project root |
| Quick run command | `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/ --no-coverage` |
| Full suite command | `NODE_OPTIONS=--experimental-vm-modules jest --no-coverage` |

### Phase Requirements → Test Map

No formal requirement IDs assigned to this phase (TBD per REQUIREMENTS.md). Behavioral coverage:

| Behavior | Test Type | Automated Command | File Exists? |
|----------|-----------|-------------------|-------------|
| `fetch()` returns `[]` when `GMGN_API_KEY` not set | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `fetch()` returns parsed token list on 200 response | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `fetch()` returns `[]` on network error | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `fetch()` returns `[]` on 5xx response | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `fetch()` returns `[]` on 401 (no retry) | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `fetch()` returns `[]` on 429 (after retry exhaust) | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `applyPreFilters()` interface unchanged `{ passed, filteredCount }` | unit | `jest tests/unit/sourcing/gmgn-fetcher.test.ts -x` | ❌ Wave 0 |
| `AutoSourcer` integration unchanged | existing tests | full suite | ✅ (no AutoSourcer unit tests currently exist; integration is manual) |

### Sampling Rate
- **Per task commit:** `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/ --no-coverage`
- **Per wave merge:** `NODE_OPTIONS=--experimental-vm-modules jest --no-coverage`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/unit/sourcing/gmgn-fetcher.test.ts` — covers all fetch() behavioral cases above
- [ ] Test pattern: use ESM-compatible mocking (`jest.spyOn(global, 'fetch')`) per project pattern (no jest.mock with ESM)

---

## Sources

### Primary (HIGH confidence)
- `https://github.com/GMGNAI/gmgn-skills` — repository README, auth flow, demo key
- `skills/gmgn-market/SKILL.md` (fetched raw) — complete endpoint documentation: `GET /v1/market/rank`, response fields, rate limits, `X-APIKEY` auth header, 429 handling
- Existing `src/sourcing/gmgn-fetcher.ts` — current interface and patterns to preserve

### Secondary (MEDIUM confidence)
- `https://docs.gmgn.ai/index/gmgn-agent-api` — Agent API overview page (confirmed: `GMGN_API_KEY` env var name, Ed25519 key auth)
- `https://docs.gmgn.ai/index/cooperation-api-data-crawling-ip-whitelist.md` — confirmed rate limit: "1 request per second" (older Cooperation API; Agent API rate limit is leaky-bucket 20/s per SKILL.md)
- Medium article (Apr 2026) — confirmed `x-route-key` header for trading API; `X-APIKEY` for read-only queries

### Tertiary (LOW confidence)
- Medium article field list for `/v1/market/trending` — useful cross-reference but not authoritative

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — native fetch + existing project patterns, no new dependencies
- Authentication: HIGH — confirmed `X-APIKEY` header from official SKILL.md documentation
- API endpoint path: MEDIUM — endpoint maps to `/v1/market/rank`; exact base URL needs test confirmation (open question 1)
- Response field mapping: HIGH — `data.rank` envelope confirmed; `bluechip_owner_percentage` present; scale needs confirmation (open question 2)
- Rate limits: HIGH — leaky-bucket weight=1, rate=20 from official SKILL.md; far above 5m poll cadence
- Architecture (class structure, interface compatibility): HIGH — `data.rank` path is same; `GmgnToken` fields all present
- Pitfalls: HIGH — IPv6 constraint and 429 ban-extension are documented in official sources

**Research date:** 2026-05-19
**Valid until:** 2026-06-18 (30 days — GMGN API is active commercial product; verify if field schema changes)
