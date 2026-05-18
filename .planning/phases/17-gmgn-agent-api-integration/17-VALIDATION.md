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
| **Framework** | vitest (existing) |
| **Config file** | vitest.config.ts |
| **Quick run command** | `npx vitest run --reporter=verbose src/providers/gmgn` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run --reporter=verbose src/providers/gmgn`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 17-01-01 | 01 | 0 | AUTH | unit | `npx vitest run src/providers/gmgn` | ❌ W0 | ⬜ pending |
| 17-01-02 | 01 | 1 | FETCH | unit | `npx vitest run src/providers/gmgn` | ❌ W0 | ⬜ pending |
| 17-01-03 | 01 | 1 | PARSE | unit | `npx vitest run src/providers/gmgn` | ❌ W0 | ⬜ pending |
| 17-02-01 | 02 | 1 | RATE | unit | `npx vitest run src/providers/gmgn` | ❌ W0 | ⬜ pending |
| 17-02-02 | 02 | 1 | ENV | integration | `npx vitest run` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/providers/gmgn/__tests__/gmgn-agent-fetcher.test.ts` — stubs for auth header, response parsing, 429 handling
- [ ] Existing vitest infrastructure covers framework needs

*Wave 0 creates test stubs before implementation tasks run.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real API key auth works | AUTH | Requires live GMGN_API_KEY credential | Set GMGN_API_KEY env var, run AutoSourcer poll, confirm tokens returned |
| IPv6 rejection handled gracefully | INFRA | Network topology dependent | Deploy to Railway, verify IPv4 routing, confirm no 401/403 from IPv6 |
| bluechip_owner_percentage scale | PARSE | Scale (0-1 vs 0-100) requires live API response | Make authenticated call, log raw field value, confirm threshold alignment |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
