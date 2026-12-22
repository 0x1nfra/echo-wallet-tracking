# Phase 17: GMGN Agent API Integration - Context

**Gathered:** 2026-05-19
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the public GMGN trending endpoint scrape (`gmgn.ai/defi/quotation/v1/rank/sol/swaps/1h` with Cloudflare-bypass browser headers) with the official GMGN Agent API — authenticated, rate-limit-friendly, and more reliable token data ingestion for the AutoSourcer. Discovery pipeline, pre-filter logic, and AutoSourcer orchestration are not in scope.

</domain>

<decisions>
## Implementation Decisions

### Endpoint mapping
- Researcher should catalog all available GMGN Agent API endpoints and recommend the best fit for seeding discovery (equivalent to trending Solana tokens by recent swap activity)
- If official API doesn't expose some pre-filter fields (e.g. `bluechip_owner_percentage`): Claude's discretion — researcher/planner decides based on what fields are actually available

### Authentication & config
- Env var: `GMGN_API_KEY` — consistent with `HELIUS_API_KEY` / `SHYFT_API_KEY` naming pattern
- Header format: researcher to confirm from GMGN Agent API docs
- If `GMGN_API_KEY` is missing at startup: log a warning and disable auto-sourcer (non-critical — system still works without it)
- `GMGN_CF_CLEARANCE` env var: leave in place (harmless if unused; operator may have it set)

### Fallback behavior
- On API failure (network, 5xx, rate limit): retry once or twice with short delay, then fail-soft with `[]` — same pattern as current scraper
- Public scraper code (`GMGN_URL` + `BROWSER_HEADERS`): delete entirely — clean break, no dead code

### Migration scope
- Claude's discretion on class naming and interface refactoring — planner decides what's appropriate given actual API response shape
- Zero changes to `AutoSourcer` is preferred if interface is compatible; planner judges based on response field mapping
- `GMGN_CF_CLEARANCE` remains in env (not removed from code/config)

### Claude's Discretion
- Whether to keep `GmgnFetcher` class name or rename (e.g. `GmgnAgentFetcher`) — depends on how different the new API surface is
- Pre-filter field handling when official API doesn't expose certain fields
- Exact retry count and backoff delay for API failures

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sourcing/gmgn-fetcher.ts`: `GmgnFetcher` class with `fetch()` + `applyPreFilters()` — this is the file being replaced
- `src/sourcing/auto-sourcer.ts`: `AutoSourcer` consumes `GmgnFetcher` via `this.fetcher` — interface compatibility determines if this file needs changes
- `GmgnToken` interface in `gmgn-fetcher.ts`: defines `address`, `symbol`, `name`, `liquidity`, `holder_count`, `open_timestamp`, `is_honeypot`, `bluechip_owner_percentage`

### Established Patterns
- Fail-soft on provider errors: return `[]`, log `console.warn` — current gmgn-fetcher does this on all HTTP/network/parse errors
- Env var auth: `HELIUS_API_KEY`, `SHYFT_API_KEY` set via `.env` — `GMGN_API_KEY` follows same pattern
- Dynamic imports to avoid circular deps: used in admin.ts, bot/index.ts, etc.
- Pre-filter pattern: `applyPreFilters()` on raw token list, returns `{ passed, filteredCount }` — AutoSourcer expects this shape
- Warn-and-disable for missing optional config: Telegram bot does this (no token = bot absent, no crash)

### Integration Points
- `AutoSourcer.runPoll()` calls `this.fetcher.fetch()` then `this.fetcher.applyPreFilters()` — if these method signatures stay the same, AutoSourcer is untouched
- `sourcing_log` DB table records `tokens_fetched`, `tokens_filtered`, `tokens_seeded` — logging interface unchanged
- `wallets.source = 'gmgn'` tag written during discovery — no changes needed here

</code_context>

<specifics>
## Specific Ideas

- GMGN Agent API docs: https://docs.gmgn.ai/index/gmgn-agent-api (mentioned in STATE.md roadmap evolution notes)
- The old public endpoint: `https://gmgn.ai/defi/quotation/v1/rank/sol/swaps/1h` — response shape was `{ code: 0, data: { rank: [...] } }`
- Researcher should verify: what's the rate limit on the official API? Are there per-minute or per-day caps that need circuit-breaker treatment?

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 17-gmgn-agent-api-integration*
*Context gathered: 2026-05-19*
