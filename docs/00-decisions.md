# 00 — Decision log (Phase 0)

All defaults from `BUILD_PLAN.md` §2 accepted by the owner on 2 Dec 2026. Each is now a binding rule for Phase 1+.
Changing one later requires a new entry here (do not edit in place).

| # | Decision | Rule |
|---|---|---|
| D1 | Transfers | One `transactions` row: `account_id` = source, `counterparty_account_id` = destination. Never two rows. |
| D2 | Debt repayment | Repayment splits carry `component`: `principal` (reduces liability, not an expense), `interest`, `fee` (expenses, category "Financial obligations"). |
| D3 | Savings contribution | Type `contribution`, optional `goal_id`. Excluded from consumption spending; reported separately. |
| D4 | Refund period | Refund counts in the period of the **refund date** for budgets/limits; `refund_of_id` links to the original for category-net reporting. |
| D5 | Week | Monday–Sunday (Africa/Lagos), may span two months. Weekly usage = transactions dated in the 7 days. Weekly allowance = min(weekly limit remaining, monthly remaining discretionary). |
| D6 | Daily allowance days | Remaining days in month **including today**, minus user-excluded days; capped by daily and category limits. |
| D7 | Safe-to-spend | Every reservation has a unique `reservation_key`; each key is subtracted once. Returns a component breakdown. |
| D8 | Pending | Pending reduces *available* balance and counts toward limits; shown separately from settled balance. |
| D9 | Daily summary entry | Transaction with `is_summary = true`; excluded from merchant learning; flagged for replacement when real rows for that day/category arrive. |
| D10 | Override waiting period | Not in MVP. |
| D11 | Budget method | Envelope. Percentage only as an allocation helper (largest-remainder rounding). |
| D12 | Rollover | Off by default; per-category toggle. |
| D13 | Theme | Light + dark, follows system, manual toggle in settings. |
| D14 | Extra tables | `settings`, `sessions`, `mfa_secrets`, `spending_overrides`, `budget_period_snapshots`, `merchant_rules`, `import_mappings`, `forecast_assumptions`, `debt_payment_parts` added to the spec's list. |
| D15 | Hosting | **Decided 2 Dec 2026:** database on Supabase (PostgreSQL), app on Vercel. Owner provisions the Supabase project and sets env vars (`docs/SETUP.md`); the app connects via Prisma, not Supabase's REST API. |
| D16 | ₦ glyph | Use fonts that contain U+20A6; verified in UI, charts, CSV/XLSX export. |
| D17 | Excel parsing | Maintained library (`exceljs`), size/type limits, macros ignored, decompressed-size cap. |

## Additional rules introduced in Phase 0
| # | Rule |
|---|---|
| D18 | Integer percentage math only: `used*100 >= limit*pct`. No floats in threshold checks. |
| D19 | Division rounding: **floor** to kobo; remainder is never silently redistributed in allowances. Split/percentage allocation uses largest remainder (ties → lowest index). |
| D20 | Payday/due day greater than month length clamps to the last day of that month. |
| D21 | A budget period is `open` → `closed`. Closing writes a snapshot; closed periods only change through an explicit, audited `correction`. |
| D22 | Currency column on every money row; only `NGN` allowed in MVP (CHECK constraint easy to lift). |
| D23 | Single owner: `users` holds exactly one row, enforced by a unique partial index; no signup route after bootstrap. |

## Auth deferred (owner decision, 2 Dec 2026)
| # | Decision | Rule |
|---|---|---|
| D24 | No sign-in / sign-up for now | The app runs as one built-in owner (`src/server/owner.ts`); no login screens, sessions or MFA. `users` keeps one auto-created row with an unusable password hash. `sessions` and `mfa_secrets` tables stay in the schema, unused. **Compensating control:** Vercel Deployment Protection (Vercel Authentication) must be enabled before real data is entered. Spec §10.1 (secure auth, MFA) is therefore **not met** until auth is added; Phase 6 security review must treat this as a release blocker for public exposure. All data access goes through `getOwner()` so real auth can replace it without changing features. |

## Scope level (owner decision, 2 Dec 2026)
| # | Decision | Rule |
|---|---|---|
| D25 | Personal-grade build | This is a personal tool, not a production service. **Kept:** correct money maths, DB integrity rules, domain tests, simple audit entries. **Scaled down / dropped:** MFA and formal auth hardening, Playwright e2e suite, formal OWASP review, backup-restore drills, NDPA compliance work, multi-user concerns. Phase 6 becomes: smoke checks, Supabase's own backups, export button. Revisit if the app is ever shared or exposed beyond the owner. |
