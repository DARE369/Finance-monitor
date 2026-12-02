# Personal Finance Management System — Build Plan

Source: *Personal Finance Management System — Functional Specification v1.0 (2 Dec 2026)*.
Status: proposed plan for review. Nothing is built yet; repo is empty.

---

## 1. Guiding decisions

| Topic | Decision | Why |
|---|---|---|
| Architecture | Modular monolith, Next.js (App Router) + TypeScript | Spec §9; single user, no need for services |
| **Domain layer** | Pure TypeScript in `src/domain/` — no DB, no React, no Next imports | Spec §5: one tested calculation layer; UI only renders results |
| Money | `bigint` kobo in Postgres; integer `number` in domain with `Number.isSafeInteger` guard; one `Money` helper | No floats anywhere; round only in `formatNaira()` |
| Allocation rounding | Largest-remainder method for splits / percentage budgets | Splits must sum exactly to original total |
| DB | PostgreSQL + Prisma (migrations in git) | Spec §9.1 |
| Validation | Zod at every API/server-action boundary and import row | Spec §9.1 |
| Auth | **Deferred (D24).** Built-in single owner via `getOwner()`; protect with Vercel Deployment Protection. Session auth + TOTP MFA to be added later behind the same function | Spec §10.1 (unmet until added) |
| Time | Store `timestamptz` (UTC) for recorded-at; `date` for transaction date; all period logic in `Africa/Lagos` (UTC+1, no DST) | Spec §5.3 |
| Corrections | No hard deletes. Void / reversal / supersede rows + append-only `audit_logs` | Spec §3.5, §9.3 |
| Derived, not mutated | Balances, limit usage and allowances are computed from ledger rows, never kept in counters | This is what guarantees "an expense hits each limit once" and reproducibility |
| Tests | Vitest (unit + property tests with fast-check on the domain), Playwright e2e | Spec §9.1, §12 |

### Proposed layout
```
src/
  domain/            # pure, heavily tested
    money/  ledger/  budgets/  limits/  cashflow/  safe-to-spend/
    imports/ (parse-agnostic: dedupe, reconcile)  insights/
  server/            # prisma repos, services (DB transactions), auth, audit
  app/               # Next.js routes, server actions, UI
  components/
prisma/              # schema, migrations, seed (categories)
tests/ e2e/
docs/                # design docs from Phase 0
```

---

## 2. Gaps and ambiguities in the spec (resolve before coding financial logic)

The spec's own handoff note (§14) says to flag these. My recommended default is in **bold**.

1. **Transfers.** Spec says every transaction has an account. **One `transactions` row with `account_id` (source) + `counterparty_account_id` (destination)** for transfers, rather than two rows that can drift apart.
2. **Debt repayments.** Principal / interest / fees must be distinguishable. **Repayment rows carry components (principal → reduces liability; interest + fees → expense in "Financial obligations").** Needs a `component` field on splits or a `debt_payment_parts` table (not in the spec's entity list).
3. **Savings contributions.** **Type `contribution` with optional `goal_id`; excluded from consumption spending, reported separately.**
4. **Refund period attribution.** Refund in a later month: reduce the original category's *net* spend, but which period's limit gets relief? **Refund date's period for limits/budgets; linked to original for category net reporting.** Needs your confirmation.
5. **Weeks spanning month boundaries.** Weekly limit is Mon–Sun regardless of month; weekly allowance = min(weekly limit, remaining monthly discretionary). **Confirm.**
6. **Daily allowance "eligible days".** **Remaining days in month incl. today, minus days the user marks as excluded; hard-capped by daily limit and category caps.**
7. **Safe-to-spend double counting.** **Every reservation (bill, minimum debt payment, goal commitment, protected reserve) gets a unique key; the engine subtracts each key once, and envelope money for a bill already counted as a commitment is not subtracted again.** Result returns a component breakdown (spec §8.2).
8. **Pending vs settled.** **Pending reduces *available* balance and counts toward limits, but is shown separately from settled balance.**
9. **Daily-summary entries (spec §6.1).** **Stored as transactions flagged `is_summary`, excluded from merchant learning; when real transactions are later imported for that day the summary is flagged for replacement so totals don't double-count.**
10. **Override waiting period** — spec says optional. **Skip in MVP.**
11. **Budget method** — **envelope; percentage only as an allocation helper.**
12. **Rollover** — **off by default, per-category toggle.**
13. **Theme** — **light + dark, follow system, toggle in settings.**
14. **Missing tables.** Add to spec §9.2: `settings`, `sessions`/`mfa_secrets`, `spending_overrides`, `budget_period_snapshots` (freezes closed months), `merchant_rules`, `import_mappings`, `forecast_assumptions`, `debt_payment_parts`.
15. **Hosting / DB provider** (Nigeria context, NDPA 2023, backups, encryption at rest). **Open — need your preference** (a Supabase connector is available in this session; I won't use it unless you want it).
16. **₦ glyph.** The PDF itself shows a missing glyph for ₦ (U+20A6). Choose fonts that include it, and test it in charts and CSV/XLSX export.
17. **Excel parsing library.** Avoid unmaintained/vulnerable parsers; use a maintained one (e.g. `exceljs`) with size/type limits, no macro execution, zip-bomb guard.

---

## 3. Core domain designs (Phase 0 deliverables)

### 3.1 Ledger
- `transactions`: id (immutable), `txn_date` (date), `recorded_at`, `type` (income | expense | transfer | refund | repayment | contribution | adjustment), `status` (pending | settled | reviewed), `amount_minor > 0`, `currency` (default NGN), `account_id`, `counterparty_account_id`, `merchant_id`, `payment_method`, `refund_of_id`, `reversal_of_id`, `voided_at`, `source` (manual | import), `import_batch_id`.
- `transaction_splits`: category + amount; **DB constraint/trigger: Σ splits = transaction amount** for expense/refund.
- Balance = opening balance + Σ signed effect (sign by type, account class asset/liability). A transfer moves money without touching income/expense totals.

### 3.2 Spending-limit state machine
`OK → NOTICE(50%) → WARNING(80%) → RESTRICTED(100%) → EXCEEDED(>100%)`, thresholds configurable.
- Usage is recomputed from ledger rows per limit (daily/weekly/monthly/category), so one expense is counted once per limit by construction.
- "Can I spend this?" pre-check (the in-app approval workflow) returns which limits would be breached. Strict mode requires: one-time exception **or** budget adjustment (source → destination, reason) **or** emergency exception (labelled, reviewed). Essential categories never hard-blocked.
- Entering a transaction that breaches a cap is **still recorded**, but flagged as an unapproved overspend (spec §12.5).
- Recovery: record excess, show impact on remaining discretionary funds, *recommend* (never silently apply) a reduced future allowance; never reduce essential categories.
- In-app only. UI copy must not claim to block real payments (spec §4 limitation).

### 3.3 Cash-flow / safe-to-spend
- Day-by-day projection from today to next payday and month-end using: opening liquid balance, confirmed income, bills with due dates, recurring rules, minimum debt payments, goal contributions.
- Three separate buckets: **confirmed / expected / estimated**; estimated income never enters available cash. Low-confidence label when history < threshold or periods incomplete.
- Assumptions stored in `forecast_assumptions`, shown and editable.

### 3.4 Import pipeline (staging → commit)
Upload → select account → pick sheet/header row → map columns (save mapping) → parse into `import_rows` (raw values kept) → validate (dates, signs, malformed) → duplicate detection → category suggestions (merchant rules, prior decisions) → review screen → **single DB transaction** to commit → reconcile against statement closing balance (difference is surfaced, never auto-fixed).
- Duplicate fingerprint: hash(account, date, amount, currency, reference, normalised description) **+ occurrence index**, so two genuine same-day same-amount purchases survive but a re-import of the same file adds nothing.
- Migration workspace shows per account × month: imported / reviewed / categorised / reconciled, with explicit "incomplete" labels (spec §6.5).

---

## 4. Delivery phases

Spec estimate: 4–6 weeks. Phase 0 is added up front because the spec's handoff note requires design artifacts before financial code.

| # | Phase | Scope | Exit criteria |
|---|---|---|---|
| **0** | Design artifacts (~3–4 days) | Resolve §2 items; write `docs/`: schema + ER, transaction state model, calc spec with worked examples, limit state machine, import/reconcile workflow, screen wireframes (6 nav sections + Quick Add), test plan | Open decisions answered; calc spec reviewed |
| **1** | Foundation (wk 1) | Next.js/TS/Tailwind/Prisma/Vitest setup, CI, auth + MFA, owner bootstrap, accounts, category tree (seed from spec §3.3, edit/merge/deactivate), ledger + splits + transfers + refunds + void/reversal, audit log, onboarding wizard (spec §13.1 — no hard-coded personal figures) | Can record/search/edit transactions; balances reconcile; money + ledger property tests green |
| **2** | Historical data (wk 2) | Backdated entry, CSV/XLSX import, mapping UI, dup detection, review queue, reconciliation, migration progress view, daily-summary entry | Re-import of same file adds 0 rows; closing balance reconciles; incomplete months labelled |
| **3** | Budgets & controls (wk 3) | Monthly budget periods + envelope allocations, snapshots/locking of closed periods, rollovers, daily/weekly/monthly/category limits, state machine, approval workflow, overrides, adjustments, recovery | All spec §12.2 criteria pass in tests |
| **4** | Dashboard & cash flow (wk 4) | Income schedule, bills, recurring rules, calendar timeline, safe-to-spend, month-end forecast, Overview dashboard, alerts | Overview answers the four questions in spec §14 from live data |
| **5** | Savings & intelligence (wk 5) | Goals, emergency reserve, sinking funds, debt tracking, recurring/subscription detection, merchant learning, anomaly flags, deterministic recommendations, reports | Recommendations cite recorded data; never auto-change budgets |
| **6** | QA & deploy (wk 5–6) | Full calc/integration suite, Playwright e2e (mobile + desktop), security review vs OWASP ASVS, upload hardening, encrypted backups + **tested restore**, data export, NDPA review, production deploy | Spec §12 checklist fully green |

Dependency rule (from spec §11/§14): ledger → historical data → calculation engine → budgets → restrictions → dashboard → intelligence. No later module bypasses the ledger or the domain layer.

---

## 5. Test strategy

- **Property tests (fast-check):** splits sum to total; transfers never change net worth or income/expense totals; Σ balances = Σ openings + Σ signed movements; re-import is idempotent; closed budget periods unchanged by setting changes.
- **Spec §12.5 scenarios** encoded verbatim as integration tests (₦20,000 transfer; ₦8,000 cash purchase; ₦25,000 split 18,000/7,000; double import; cap breach; refund; budget change; payday forecast).
- **Limit engine:** table-driven tests for each threshold × limit type × override type; same expense counted once across daily/weekly/monthly/category.
- **Date edge cases:** month ends, payday = 31st in a 30-day month / Feb, Monday week start, backdated entries.
- **Security:** authz on every route, upload fuzz (oversized, wrong type, malformed XLSX), no financial data in logs.
- **E2E (Playwright, `--trace off` by default):** onboarding → import → budget → breach → override → dashboard.

---

## 6. Security & ops checklist (baked in from Phase 1)
Argon2id + MFA; httpOnly/SameSite cookies; CSRF protection; strict owner-only authorization at the data layer; Zod on all inputs; upload limits and no execution of uploaded content; encryption in transit + at rest (DB and backups); log scrubbing; audit logs for edits/overrides/imports/adjustments; scheduled backups + periodic restore drill; user-triggered export (CSV/JSON); no bank credentials or card codes ever collected.

## 7. Out of scope for MVP (spec §11.1)
Advanced AI assistant, automatic bank sync, real payment blocking, investment tracking, PDF statement extraction, multi-currency conversion, shared household access. The schema keeps `currency` on money rows so extra currencies can be added later.

---

## 8. What I need from you to start Phase 0/1
1. Approve (or change) the recommended defaults in §2, especially items 4, 5, 9 and 15.
2. Hosting / database preference (and whether to use the connected Supabase).
3. Confirm the stack as-is (Next.js, Prisma, Postgres) or name substitutions.
4. Payday and personal figures are **not** needed now — they're captured in the onboarding wizard.
