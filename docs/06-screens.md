# 06 — Screen inventory and wireframes

Responsive: mobile ≤ 640px (bottom nav + FAB), tablet, desktop (sidebar). Light/dark. Amounts always `₦1,234.56` with tabular numerals. Every number links to the ledger rows behind it ("explain this number").

## Global
- **Nav (6):** Overview · Transactions · Budgets · Calendar · Insights · Goals & Accounts. Settings / Export & Backup / Security under the avatar menu.
- **Quick Add** (persistent button; shortcut `n`): amount → category → account → date (defaults today) → Save. Defaults from last used account; merchant suggestions. Expense in ≤ 4 taps.
- **Spend check** inline in Quick Add: shows breached limits and override options before save (`04 §3`).
- Empty states, validation messages, confirm dialogs for destructive/financial actions (void, override, adjustment).

## S1 Overview
```
┌────────────────────────────────────────────────────────────┐
│ Safe to spend   ₦220,000   [why?]       Next income: 25 Dec │
│ Total ₦320,000 · Reserved ₦100,000 · Spendable ₦220,000     │
├───────────────┬───────────────┬────────────────────────────┤
│ Today ₦5,000  │ Week ₦9,000   │ Month ₦118,000 left        │
│ ▓▓▓░░ 40%     │ ▓▓▓▓▓░ 77%    │ ▓▓▓▓░░ 62%                 │
├───────────────┴───────────────┴────────────────────────────┤
│ In ₦400,000 · Out ₦282,000 · Saved ₦25,000                 │
│ Projected month-end ₦96,000 (low confidence)  confirmed/exp │
├────────────────────────────────────────────────────────────┤
│ Alerts: 3 unreviewed imports · Food at 82% · Bill in 2 days │
├───────────────────────────┬────────────────────────────────┤
│ Category breakdown (donut)│ Recent transactions (5)        │
└───────────────────────────┴────────────────────────────────┘
```
Health indicators (measurable only): essential bills covered Y/N, budget status, savings vs target, cash-flow risk, outstanding debt.

## S2 Transactions
Filter bar (date range, amount, category, account, merchant, type, tags, status), sortable table, multi-select bulk actions (categorise, tag, mark reviewed, void). Row → drawer: details, splits editor (live remaining-to-allocate), refund link, audit history. Review queue tab for imports/uncertain categories.

## S3 Budgets
Month selector; envelope table (allocated · spent · pending · remaining · rollover); limits panel with state chips (OK/NOTICE/WARNING/RESTRICTED/EXCEEDED); "Move money" dialog; recovery suggestions; closed months read-only with "Correct…" action.

## S4 Calendar
Month grid + list: income, bills, recurring, goal contributions, projected balance line. First-negative-day marker. Tabs for confirmed / expected / estimated.

## S5 Insights
Spend trend, category analysis, top merchants, expensive weekdays, subscriptions detected, anomalies, recommendations (each with the data that produced it).

## S6 Goals & Accounts
Accounts list with calculated vs statement balance and reconcile action; savings goals/sinking funds with required contribution; debts with principal vs interest paid.

## S7 Import & Migration
Stepper (Upload → Map → Preview → Review → Commit → Reconcile) + 6-month × account progress grid.

## S8 Onboarding wizard (first run, resumable)
Accounts & opening balances → income & payday → recurring bills → debts → savings goal & reserve → limits → upload history (skippable, prominent). No default financial figures.

## S9 Settings & security
Theme, payday, thresholds, strict mode, categories manager (create/rename/merge/deactivate), MFA, sessions, export (CSV/JSON), backup status, delete-account/data policy.

## Accessibility
WCAG 2.2 AA: keyboard nav, focus rings, form labels/errors, charts with data-table alternative, colour never sole indicator, 44px touch targets.
