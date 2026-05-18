/**
 * GmgnFetcher — polls the GMGN Agent API for trending Solana tokens.
 * Authenticated via X-APIKEY header + timestamp + client_id query params.
 * Fail-soft on all HTTP/network errors. Warn-and-disable if GMGN_API_KEY absent.
 *
 * Confirmed API details (Phase 17 Plan 00 verification, 2026-05-19):
 *   URL:      https://openapi.gmgn.ai/v1/market/rank
 *   Auth:     X-APIKEY header + timestamp (unix secs) + client_id (UUID) query params
 *   Envelope: json.data.data.rank (double-nested — NOT json.data.rank)
 *   Scale:    bluechip_owner_percentage is ratio 0-1 (e.g. 0.019279 = 1.9%)
 */
import { randomUUID } from 'node:crypto';

// Pre-filter thresholds — unchanged from Phase 15
const MIN_HOLDER_COUNT = 100;
const MIN_LIQUIDITY_USD = 10_000;
const MIN_AGE_SECONDS = 3600;       // 1 hour
const MAX_AGE_SECONDS = 259200;     // 72 hours
// bluechip_owner_percentage: ratio scale 0-1 (confirmed Phase 17 Plan 00 — not percentage 0-100)
const MIN_BLUECHIP_PCT = 0.01;      // 1% threshold in ratio scale

// GMGN Agent API — confirmed URL from Phase 17 Plan 00 Wave 0 verification
const GMGN_AGENT_URL = 'https://openapi.gmgn.ai/v1/market/rank';
const GMGN_QUERY_BASE = 'chain=sol&interval=1h&orderby=swaps&direction=desc&limit=100';

export interface GmgnToken {
  address: string;         // token mint
  symbol: string | null;
  name: string | null;
  liquidity: number | null;
  holder_count: number | null;
  open_timestamp: number | null;  // unix seconds — token creation time
  is_honeypot: number | null;     // integer: 1=honeypot, 0=safe (Solana), null=unset
  bluechip_owner_percentage: number | null;
}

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

    const MAX_RETRIES = 2;
    let attempt = 0;

    while (attempt <= MAX_RETRIES) {
      // Generate per-request auth params — required alongside X-APIKEY header
      const timestamp = Math.floor(Date.now() / 1000);
      const client_id = randomUUID();
      const url = `${GMGN_AGENT_URL}?${GMGN_QUERY_BASE}&timestamp=${timestamp}&client_id=${client_id}`;

      let resp: Response;
      try {
        resp = await fetch(url, {
          headers: { 'X-APIKEY': this.apiKey },
          signal: AbortSignal.timeout(15_000),
        });
      } catch (err) {
        console.warn('[gmgn] fetch error (network/timeout):', err instanceof Error ? err.message : err);
        return [];
      }

      // 401 — bad API key, never retry
      if (resp.status === 401) {
        console.warn('[gmgn] HTTP 401 — authentication failed, check GMGN_API_KEY');
        return [];
      }

      // 429 — rate limited; retry with backoff
      if (resp.status === 429) {
        attempt++;
        if (attempt > MAX_RETRIES) {
          console.warn('[gmgn] HTTP 429 — rate limit exhausted after retries, fail-soft');
          return [];
        }
        const delayMs = attempt * 2_000; // 2s, 4s
        console.warn(`[gmgn] HTTP 429 — rate limited, retrying in ${delayMs}ms (attempt ${attempt}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
        continue;
      }

      // Any other non-200 — fail-soft
      if (!resp.ok) {
        console.warn(`[gmgn] HTTP ${resp.status} — fail-soft, returning empty`);
        return [];
      }

      // Parse response
      let data: unknown;
      try {
        data = await resp.json();
      } catch (err) {
        console.warn('[gmgn] JSON parse error:', err instanceof Error ? err.message : err);
        return [];
      }

      // GMGN Agent API returns double-nested envelope: { data: { data: { rank: [...] } } }
      const outerData = (data as Record<string, unknown>)?.data;
      const innerData = (outerData as Record<string, unknown> | undefined)?.data;
      const rank = (innerData as Record<string, unknown> | undefined)?.rank;
      if (!Array.isArray(rank)) {
        console.warn('[gmgn] unexpected response shape — missing data.data.rank array');
        return [];
      }

      return rank
        .map((item: Record<string, unknown>) => ({
          address: String(item.address ?? item.token_address ?? ''),
          symbol: typeof item.symbol === 'string' ? item.symbol : null,
          name: typeof item.name === 'string' ? item.name : null,
          liquidity: typeof item.liquidity === 'number' ? item.liquidity : null,
          holder_count: typeof item.holder_count === 'number' ? item.holder_count : null,
          open_timestamp: typeof item.open_timestamp === 'number' ? item.open_timestamp : null,
          is_honeypot: typeof item.is_honeypot === 'number' ? item.is_honeypot : null,
          bluechip_owner_percentage: typeof item.bluechip_owner_percentage === 'number'
            ? item.bluechip_owner_percentage : null,
        }))
        .filter(t => t.address.length > 0);
    }

    return []; // unreachable but satisfies TypeScript
  }

  applyPreFilters(tokens: GmgnToken[]): { passed: GmgnToken[]; filteredCount: number } {
    const nowSec = Math.floor(Date.now() / 1000);
    let filteredCount = 0;

    const passed = tokens.filter(t => {
      // is_honeypot check — filter only if explicitly 1; 0 (Solana) and null are safe
      if (t.is_honeypot === 1) { filteredCount++; return false; }
      // holder_count check
      if (t.holder_count === null || t.holder_count < MIN_HOLDER_COUNT) { filteredCount++; return false; }
      // liquidity check
      if (t.liquidity === null || t.liquidity < MIN_LIQUIDITY_USD) { filteredCount++; return false; }
      // age check — open_timestamp null means unknown, skip to be safe
      if (t.open_timestamp === null) { filteredCount++; return false; }
      const ageSec = nowSec - t.open_timestamp;
      if (ageSec < MIN_AGE_SECONDS || ageSec > MAX_AGE_SECONDS) { filteredCount++; return false; }
      // bluechip_owner_percentage check — null means unavailable, skip to be safe
      if (t.bluechip_owner_percentage === null || t.bluechip_owner_percentage < MIN_BLUECHIP_PCT) {
        filteredCount++; return false;
      }
      return true;
    });

    return { passed, filteredCount };
  }
}
