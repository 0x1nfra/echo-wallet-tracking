---
phase: 17
slug: gmgn-agent-api-integration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-19
---

# Phase 17 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Jest 29 + ts-jest |
| **Config file** | jest.config.cjs |
| **Quick run command** | `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/gmgn-fetcher.test.ts --no-coverage` |
| **Full suite command** | `NODE_OPTIONS=--experimental-vm-modules jest` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/gmgn-fetcher.test.ts --no-coverage`
- **After every plan wave:** Run `NODE_OPTIONS=--experimental-vm-modules jest`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 17-00-01 | 17-00 | 0 | VERIFY | script | `npx ts-node scripts/verify-gmgn-endpoint.ts` | ❌ W0 | ⬜ pending |
| 17-00-02 | 17-00 | 0 | RED-TEST | unit | `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/gmgn-fetcher.test.ts --no-coverage 2>&1 \| grep -E "FAIL\|PASS\|Tests:"` | ❌ W0 | ⬜ pending |
| 17-00-03 | 17-00 | 0 | CHECKPOINT | manual | N/A — checkpoint:human-verify; operator action required | n/a | ⬜ pending |
| 17-01-01 | 17-01 | 1 | GREEN-TEST | unit | `NODE_OPTIONS=--experimental-vm-modules jest tests/unit/sourcing/gmgn-fetcher.test.ts --no-coverage` | ❌ W0 | ⬜ pending |
| 17-01-02 | 17-01 | 1 | FULL-SUITE | integration | `NODE_OPTIONS=--experimental-vm-modules jest` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/unit/sourcing/gmgn-fetcher.test.ts` — failing tests for auth header, response parsing, 429 handling, warn-and-disable on missing key
- [ ] `scripts/verify-gmgn-endpoint.ts` — endpoint + bluechip scale verification script
- [ ] Existing Jest 29 infrastructure covers framework needs

*Wave 0 creates test stubs before implementation tasks run.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real API key auth works | AUTH | Requires live GMGN_API_KEY credential | Set GMGN_API_KEY env var, run AutoSourcer poll, confirm tokens returned |
| IPv6 rejection handled gracefully | INFRA | Network topology dependent | Deploy to Railway, verify IPv4 routing, confirm no 401/403 from IPv6 |
| bluechip_owner_percentage scale | PARSE | Scale (0-1 vs 0-100) requires live API response | Run verify-gmgn-endpoint.ts script, log raw field value, record in 17-00-SUMMARY.md |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
