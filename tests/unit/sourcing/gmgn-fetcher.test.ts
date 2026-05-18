/**
 * GmgnFetcher unit tests — Phase 17 Wave 0
 *
 * These tests are written RED-first. They define the target behavior for the
 * authenticated GMGN Agent API integration. Plan 01 turns them GREEN.
 *
 * Mocking pattern: monkey-patch global.fetch — ESM-compatible (no jest.mock, no @jest/globals).
 * The project uses NODE_OPTIONS=--experimental-vm-modules which makes jest.mock incompatible,
 * and @jest/globals is not installed. Direct global.fetch replacement is the safest approach.
 */
import { GmgnFetcher, type GmgnToken } from '../../../src/sourcing/gmgn-fetcher.js';

// Helper: build a minimal valid GmgnToken for filter tests
function makeToken(overrides: Partial<GmgnToken> = {}): GmgnToken {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    address: 'TokenMint1111111111111111111111111111111111',
    symbol: 'TEST',
    name: 'Test Token',
    liquidity: 50_000,
    holder_count: 200,
    open_timestamp: nowSec - 7200, // 2 hours old — within 1h–72h window
    is_honeypot: null,             // null on Solana (not 1)
    bluechip_owner_percentage: 0.05,  // ratio scale (0-1) confirmed in Phase 17 Plan 00; 0.05 = 5%, well above 0.01 threshold
    ...overrides,
  };
}

// Helper: build a mock API 200 response with the GMGN Agent API double-nested rank envelope
// Confirmed structure (Phase 17 Plan 00): { data: { data: { rank: [...] } } }
// NOT single-nested { data: { rank: [...] } } — that path is undefined in the Agent API response
function makeRankResponse(tokens: GmgnToken[]): Response {
  return new Response(
    JSON.stringify({ data: { data: { rank: tokens } } }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

// FetchCapture: replaces global.fetch and records calls made to it
interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

class FetchCapture {
  calls: FetchCall[] = [];
  private _impl: (...args: unknown[]) => Promise<Response>;

  constructor(impl: (...args: unknown[]) => Promise<Response>) {
    this._impl = impl;
  }

  get callCount(): number { return this.calls.length; }

  asFetch(): typeof fetch {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (input: any, init?: any) => {
      this.calls.push({ url: String(input), init });
      return this._impl(input, init);
    };
  }
}

// Install a FetchCapture as global.fetch; restore original after test
function withFetch(impl: (...args: unknown[]) => Promise<Response>, fn: (cap: FetchCapture) => Promise<void>): () => Promise<void> {
  return async () => {
    const original = global.fetch;
    const cap = new FetchCapture(impl);
    (global as Record<string, unknown>).fetch = cap.asFetch();
    try {
      await fn(cap);
    } finally {
      (global as Record<string, unknown>).fetch = original;
    }
  };
}

describe('GmgnFetcher', () => {
  let originalEnv: string | undefined;

  beforeEach(() => {
    originalEnv = process.env.GMGN_API_KEY;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.GMGN_API_KEY;
    } else {
      process.env.GMGN_API_KEY = originalEnv;
    }
  });

  describe('fetch() — authentication guard', () => {
    it('A: returns [] and does not call fetch when GMGN_API_KEY is not set', async () => {
      delete process.env.GMGN_API_KEY;
      let fetchCalled = false;
      const original = global.fetch;
      (global as Record<string, unknown>).fetch = () => { fetchCalled = true; return Promise.resolve(new Response('', { status: 200 })); };
      try {
        const fetcher = new GmgnFetcher();
        const result = await fetcher.fetch();
        expect(result).toEqual([]);
        expect(fetchCalled).toBe(false);
      } finally {
        (global as Record<string, unknown>).fetch = original;
      }
    });
  });

  describe('fetch() — authenticated API call', () => {
    beforeEach(() => {
      process.env.GMGN_API_KEY = 'test-key-12345';
    });

    it('H: sends X-APIKEY header (not browser User-Agent headers)', withFetch(
      (_url, init) => Promise.resolve(makeRankResponse([makeToken()])),
      async (cap) => {
        await new GmgnFetcher().fetch();
        expect(cap.callCount).toBe(1);
        const init = cap.calls[0].init ?? {};
        const headers = new Headers(init.headers as Record<string, string>);
        // Must send X-APIKEY header
        const apiKey = headers.get('x-apikey') ?? headers.get('X-APIKEY');
        expect(apiKey).toBe('test-key-12345');
        // Must NOT send browser fingerprint headers
        expect(headers.get('User-Agent')).toBeNull();
      }
    ));

    it('B: returns parsed GmgnToken[] on HTTP 200 with data.rank envelope', withFetch(
      () => Promise.resolve(makeRankResponse([makeToken()])),
      async () => {
        const token = makeToken();
        // Re-install fetch with the specific token
        const orig = global.fetch;
        (global as Record<string, unknown>).fetch = () => Promise.resolve(makeRankResponse([token]));
        try {
          const result = await new GmgnFetcher().fetch();
          expect(result).toHaveLength(1);
          expect(result[0].address).toBe(token.address);
          expect(result[0].symbol).toBe(token.symbol);
        } finally {
          (global as Record<string, unknown>).fetch = orig;
        }
      }
    ));

    it('C: returns [] on network error (fetch throws)', withFetch(
      () => Promise.reject(new Error('network unreachable')),
      async () => {
        const result = await new GmgnFetcher().fetch();
        expect(result).toEqual([]);
      }
    ));

    it('D: returns [] on HTTP 500 (fail-soft, no throw)', withFetch(
      () => Promise.resolve(new Response('', { status: 500 })),
      async () => {
        const result = await new GmgnFetcher().fetch();
        expect(result).toEqual([]);
      }
    ));

    it('E: returns [] on HTTP 401 without retrying (exactly 1 fetch call)', withFetch(
      () => Promise.resolve(new Response('{"error":"unauthorized"}', { status: 401 })),
      async (cap) => {
        const result = await new GmgnFetcher().fetch();
        expect(result).toEqual([]);
        expect(cap.callCount).toBe(1); // NO retry on 401
      }
    ));

    it('F: returns [] on HTTP 429 after retry exhaustion', withFetch(
      () => Promise.resolve(new Response('{"error":"rate limited"}', { status: 429 })),
      async () => {
        const result = await new GmgnFetcher().fetch();
        expect(result).toEqual([]);
        // Retry count may vary (1–3 retries) — just confirm no throw and fail-soft
      }
    ), 30_000); // generous timeout for retry delays
  });

  describe('applyPreFilters() — interface contract', () => {
    it('G: returns { passed, filteredCount } with correct shape', () => {
      const fetcher = new GmgnFetcher();
      const tokens = [makeToken(), makeToken({ address: 'Mint2222222222222222222222222222222222222222' })];
      const result = fetcher.applyPreFilters(tokens);
      expect(result).toHaveProperty('passed');
      expect(result).toHaveProperty('filteredCount');
      expect(Array.isArray(result.passed)).toBe(true);
      expect(typeof result.filteredCount).toBe('number');
      expect(result.passed.length + result.filteredCount).toBe(tokens.length);
    });

    it('filters out tokens with holder_count below MIN_HOLDER_COUNT (100)', () => {
      const fetcher = new GmgnFetcher();
      const tooFewHolders = makeToken({ holder_count: 50 });
      const { passed, filteredCount } = fetcher.applyPreFilters([tooFewHolders]);
      expect(passed).toHaveLength(0);
      expect(filteredCount).toBe(1);
    });

    it('filters out tokens with liquidity below MIN_LIQUIDITY_USD (10000)', () => {
      const fetcher = new GmgnFetcher();
      const lowLiquidity = makeToken({ liquidity: 5_000 });
      const { passed, filteredCount } = fetcher.applyPreFilters([lowLiquidity]);
      expect(passed).toHaveLength(0);
      expect(filteredCount).toBe(1);
    });

    it('does not filter tokens where is_honeypot is null (unset/EVM field — passes filter)', () => {
      const fetcher = new GmgnFetcher();
      const token = makeToken({ is_honeypot: null });
      const { passed } = fetcher.applyPreFilters([token]);
      expect(passed).toHaveLength(1); // null is_honeypot does NOT trigger the filter
    });

    it('does not filter tokens where is_honeypot is 0 (Solana — integer safe value)', () => {
      // Confirmed Phase 17 Plan 00: Solana tokens return is_honeypot: 0 (integer), not null
      // The filter uses is_honeypot === 1, so 0 is treated as safe and passes through
      const fetcher = new GmgnFetcher();
      const token = makeToken({ is_honeypot: 0 });
      const { passed } = fetcher.applyPreFilters([token]);
      expect(passed).toHaveLength(1); // 0 is_honeypot does NOT trigger the filter
    });

    it('filters out tokens where is_honeypot is 1 (confirmed honeypot)', () => {
      const fetcher = new GmgnFetcher();
      const token = makeToken({ is_honeypot: 1 });
      const { passed, filteredCount } = fetcher.applyPreFilters([token]);
      expect(passed).toHaveLength(0);
      expect(filteredCount).toBe(1);
    });
  });
});
