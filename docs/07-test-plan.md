# 07 — Test plan

## 1. Layers
| Layer | Tool | Scope |
|---|---|---|
| Domain unit + property | Vitest + fast-check | `src/domain/**`; target ≥ 95% line / 100% of financial functions |
| Integration | Vitest + real PostgreSQL (container/ephemeral schema) | repos, DB constraints/triggers, atomic transactions |
| API/server actions | Vitest | authz, Zod validation, error shapes |
| E2E | Playwright (`--trace off` by default) | mobile + desktop viewports |
| Security | scripted + manual vs OWASP ASVS L2 | auth, uploads, authz, logging |
| Backup/restore | scripted drill | restore into scratch DB and diff checksums |

CI gates: typecheck, lint, unit, integration, migration up/down check, dependency audit.

## 2. Spec §12.5 scenarios (verbatim acceptance tests)
| # | Scenario | Expected | Phase |
|---|---|---|---|
| A1 | Transfer ₦20,000 bank→cash | bank −20,000; cash +20,000; net worth unchanged; income/expense unchanged | 1 |
| A2 | ₦8,000 cash purchase | cash −8,000; category spend +8,000 | 1 |
| A3 | Split ₦25,000 into 18,000 + 7,000 | category totals sum 25,000; ledger expense 25,000 | 1 |
| A4 | Import same statement twice | second import flags duplicates, adds 0 rows | 2 |
| A5 | Spend past category cap | approval restricted; actual transaction recordable + flagged | 3 |
| A6 | Refund for earlier purchase | linked to original; net category impact shown | 1/3 |
| A7 | Change current budget | closed periods unchanged unless explicit correction | 3 |
| A8 | Forecast next payday | expected income separate from available cash | 4 |

## 3. Property tests (domain)
P1 Σ splits = parent after any edit sequence. P2 transfer round-trips leave net worth and stats unchanged. P3 balances = openings + Σ effects for random ledgers. P4 voiding then re-adding equals original aggregates. P5 `allocate` always sums exactly and differs by ≤ 1 kobo among equal weights. P6 import idempotence: commit(file) then commit(file) ≡ commit(file). P7 limit state monotonic in usage. P8 aggregates deterministic regardless of row order. P9 no aggregate ever contains a floating-point or NaN.

## 4. Table-driven suites
- Limits: threshold boundaries 49/50/79/80/99/100/101 % × all limit types; once-per-limit counting; essential bypass; override consumption; mid-month version change.
- Dates: month ends, leap Feb, payday 29–31, Monday week start, week across year end, backdated entries, Lagos midnight vs UTC (23:30 UTC = 00:30 Lagos next day).
- Forecast: confirmed vs expected vs estimated separation; low-confidence labelling; shortfall date.
- Safe-to-spend: worked example in `03 §6` (₦220,000); duplicate reservation key counted once; reserve in-account vs protected-account.
- Imports: fixtures in `05 §10`.

## 5. Security tests
Unauthenticated access to every route → 401/redirect; no IDOR (single user but test cross-session misuse); login rate limit; session fixation/rotation; MFA enforcement; CSRF; upload hostile files; SQL injection via search/filter inputs; logs contain no amounts/descriptions/PII; audit log cannot be updated/deleted by app role; export strips formula injection.

## 6. Definition of done (every phase)
Tests for new logic written first or alongside; spec criteria for that phase pass (§12 mapping in `BUILD_PLAN`); migrations reversible in dev; docs in this folder updated; no `any` in domain; no float arithmetic on money (lint rule).
