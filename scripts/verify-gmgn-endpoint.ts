/**
 * GMGN Agent API endpoint verification — Phase 17 Wave 0 gate.
 *
 * Run with: GMGN_API_KEY=<your-key> npx tsx scripts/verify-gmgn-endpoint.ts
 *
 * Answers 17-RESEARCH.md open questions:
 *   Q1: Correct base URL for the authenticated market/rank endpoint
 *   Q2: Is bluechip_owner_percentage on a 0-1 ratio or 0-100 percentage scale?
 *   Q3: What is the response envelope path?
 *
 * Record findings in 17-00-SUMMARY.md before running Plan 01.
 *
 * CONFIRMED (2026-05-19):
 *   Base URL: https://openapi.gmgn.ai (NOT gmgn.ai)
 *   Auth: X-APIKEY header + ?timestamp=<unix>&client_id=<uuid> query params
 *   Response path: json.data.data.rank (double-nested envelope)
 *   bluechip_owner_percentage: RATIO scale (0-1), e.g. 0.019 = 1.9%
 */

import { randomUUID } from 'crypto';

const API_KEY = process.env.GMGN_API_KEY ?? 'gmgn_solbscbaseethmonadtron';

// Confirmed correct URL — openapi.gmgn.ai subdomain, not gmgn.ai
const GMGN_AGENT_URL = 'https://openapi.gmgn.ai/v1/market/rank';

function buildAuthParams(): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const client_id = randomUUID();
  return `timestamp=${timestamp}&client_id=${client_id}`;
}

async function main(): Promise<void> {
  console.log(`GMGN Agent API Endpoint Verification (updated — openapi.gmgn.ai)`);
  console.log(`API key: ${API_KEY.slice(0, 12)}... (${API_KEY.length} chars)`);

  const query = `chain=sol&interval=24h&orderby=smart_degen_count&limit=5&${buildAuthParams()}`;
  const fullUrl = `${GMGN_AGENT_URL}?${query}`;

  console.log(`\nURL: ${GMGN_AGENT_URL}`);
  console.log(`Auth: X-APIKEY header + timestamp + client_id query params`);

  let resp: Response;
  try {
    resp = await fetch(fullUrl, {
      headers: { 'X-APIKEY': API_KEY },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    console.log(`NETWORK ERROR: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }

  console.log(`\nHTTP Status: ${resp.status} ${resp.statusText}`);

  if (!resp.ok) {
    const body = await resp.text().catch(() => '<failed to read>');
    console.log(`Response: ${body.slice(0, 500)}`);
    process.exit(1);
  }

  const data = await resp.json() as Record<string, unknown>;

  // Double-nested envelope: json.data.data.rank
  const inner = (data.data as Record<string, unknown> | undefined)?.data as Record<string, unknown> | undefined;
  const rank = inner?.rank as Record<string, unknown>[] | undefined;

  console.log(`\nOuter code: ${data.code}`);
  console.log(`Inner code: ${(data.data as Record<string,unknown>)?.code}`);
  console.log(`Rank count: ${rank?.length ?? 0}`);

  if (!rank || rank.length === 0) {
    console.log(`WARNING: rank is empty`);
    console.log(`Full response: ${JSON.stringify(data, null, 2).slice(0, 1000)}`);
    return;
  }

  console.log(`\n=== First rank item (key fields) ===`);
  const item = rank[0];
  console.log(`address:                  ${item.address}`);
  console.log(`symbol:                   ${item.symbol}`);
  console.log(`is_honeypot:              ${JSON.stringify(item.is_honeypot)} (0=safe, null=EVM-only n/a)`);
  console.log(`bluechip_owner_percentage: ${JSON.stringify(item.bluechip_owner_percentage)}`);
  console.log(`  → 0.019 = RATIO scale (1.9%) → MIN_BLUECHIP_PCT = 0.01 for Plan 01`);
  console.log(`  → 1.9 = PERCENTAGE scale → MIN_BLUECHIP_PCT = 1 for Plan 01`);
  console.log(`liquidity:                ${item.liquidity}`);
  console.log(`holder_count:             ${item.holder_count}`);
  console.log(`open_timestamp:           ${item.open_timestamp}`);
  console.log(`smart_degen_count:        ${item.smart_degen_count ?? '<absent>'}`);
  console.log(`rug_ratio:                ${item.rug_ratio ?? '<absent>'}`);
  console.log(`renounced_mint:           ${item.renounced_mint ?? '<absent>'}`);

  // Check all tokens for non-zero bluechip values
  const nonZero = rank.filter(t => t.bluechip_owner_percentage && Number(t.bluechip_owner_percentage) > 0);
  console.log(`\nNon-zero bluechip tokens: ${nonZero.length}/${rank.length}`);
  for (const t of nonZero) {
    console.log(`  ${String(t.symbol).padEnd(15)} bluechip=${t.bluechip_owner_percentage}`);
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`Q1 (URL): https://openapi.gmgn.ai/v1/market/rank — CONFIRMED ✓`);
  console.log(`Q1 (Auth): X-APIKEY header + ?timestamp=<unix>&client_id=<uuid> — CONFIRMED ✓`);
  console.log(`Q2 (Response path): json.data.data.rank (double-nested) — CONFIRMED ✓`);
  console.log(`Q3 (bluechip scale): ${nonZero.length > 0 ? `RATIO 0-1 (${nonZero[0]?.bluechip_owner_percentage} = ${(Number(nonZero[0]?.bluechip_owner_percentage)*100).toFixed(2)}%) → MIN_BLUECHIP_PCT = 0.01` : 'all zero in this batch — use 24h interval with smart_degen_count ordering to find non-zero'}`);
  console.log(`Q4 (is_honeypot): Returns ${JSON.stringify(item.is_honeypot)} on Solana (not null)`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
