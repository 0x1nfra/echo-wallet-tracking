/**
 * GMGN Agent API endpoint verification — Phase 17 Wave 0 gate.
 *
 * Run with: GMGN_API_KEY=<your-key> npx tsx scripts/verify-gmgn-endpoint.ts
 * (Or use the demo key: gmgn_solbscbaseethmonadtron — read-only, limited quota)
 *
 * Answers 17-RESEARCH.md open questions:
 *   Q1: Which URL path is correct for the authenticated market/rank endpoint?
 *   Q2: Is bluechip_owner_percentage on a 0-1 ratio or 0-100 percentage scale?
 *
 * Record findings in 17-00-SUMMARY.md before running Plan 01.
 */

const DEMO_KEY = process.env.GMGN_API_KEY ?? 'gmgn_solbscbaseethmonadtron';

const CANDIDATE_URLS = [
  {
    label: 'Path A — defi/quotation (same base as old scraper)',
    url: 'https://gmgn.ai/defi/quotation/v1/market/rank',
  },
  {
    label: 'Path B — api/v1 (alternative host pattern)',
    url: 'https://gmgn.ai/api/v1/market/rank',
  },
];

const QUERY_STRING = '?chain=sol&interval=1h&orderby=swaps&direction=desc&limit=5';

async function testUrl(label: string, baseUrl: string): Promise<void> {
  const fullUrl = `${baseUrl}${QUERY_STRING}`;
  console.log(`\n--- Testing ${label} ---`);
  console.log(`URL: ${fullUrl}`);

  let resp: Response;
  try {
    resp = await fetch(fullUrl, {
      headers: {
        'X-APIKEY': DEMO_KEY,
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`NETWORK ERROR: ${msg}`);
    return;
  }

  console.log(`HTTP Status: ${resp.status} ${resp.statusText}`);

  if (!resp.ok) {
    let body: string;
    try {
      body = await resp.text();
    } catch {
      body = '<failed to read body>';
    }
    // Truncate long Cloudflare HTML responses
    const truncated = body.length > 500 ? body.slice(0, 500) + '...[truncated]' : body;
    console.log(`Response body:\n${truncated}`);
    return;
  }

  let data: unknown;
  try {
    data = await resp.json();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`JSON PARSE ERROR: ${msg}`);
    return;
  }

  console.log(`SUCCESS — HTTP 200`);

  // Extract first rank item
  const dataObj = (data as Record<string, unknown>)?.data;
  const rank = (dataObj as Record<string, unknown> | undefined)?.rank;

  if (!Array.isArray(rank) || rank.length === 0) {
    console.log(`WARNING: data.rank is missing or empty`);
    console.log(`Full response shape: ${JSON.stringify(data, null, 2).slice(0, 1000)}`);
    return;
  }

  const item = rank[0] as Record<string, unknown>;

  console.log(`\nFirst rank item key fields:`);
  console.log(`  address:                  ${item.address}`);
  console.log(`  symbol:                   ${item.symbol}`);
  console.log(`  is_honeypot:              ${JSON.stringify(item.is_honeypot)} (expect null on Solana)`);
  console.log(`  bluechip_owner_percentage: ${JSON.stringify(item.bluechip_owner_percentage)}`);
  console.log(`    → If value is 0.0–1.0: it's a RATIO scale (MIN_BLUECHIP_PCT in Plan 01 should be 0.01)`);
  console.log(`    → If value is 0–100:   it's a PERCENTAGE scale (MIN_BLUECHIP_PCT stays at 1)`);
  console.log(`  liquidity:                ${item.liquidity}`);
  console.log(`  holder_count:             ${item.holder_count}`);
  console.log(`  open_timestamp:           ${item.open_timestamp}`);
  console.log(`  smart_degen_count:        ${item.smart_degen_count ?? '<not present>'}`);
  console.log(`  rug_ratio:                ${item.rug_ratio ?? '<not present>'}`);
  console.log(`  renounced_mint:           ${item.renounced_mint ?? '<not present>'}`);

  console.log(`\nFull first item (all fields):`);
  console.log(JSON.stringify(item, null, 2));
}

async function main(): Promise<void> {
  console.log(`GMGN Agent API Endpoint Verification`);
  console.log(`API key: ${DEMO_KEY.slice(0, 8)}... (${DEMO_KEY.length} chars)`);
  console.log(`Testing ${CANDIDATE_URLS.length} candidate URLs...\n`);

  for (const { label, url } of CANDIDATE_URLS) {
    try {
      await testUrl(label, url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`UNEXPECTED ERROR for ${label}: ${msg}`);
    }
  }

  console.log(`\n\n=== SUMMARY FOR 17-00-SUMMARY.md ===`);
  console.log(`Record above findings in .planning/phases/17-gmgn-agent-api-integration/17-00-SUMMARY.md`);
  console.log(`Key answers needed:`);
  console.log(`  Q1: Which URL returned HTTP 200? (Path A or Path B)`);
  console.log(`  Q2: What was the raw bluechip_owner_percentage value? (ratio 0-1 or percentage 0-100)`);
  console.log(`  Q3: Was is_honeypot null on Solana tokens? (expected: yes)`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
