# 03 — Financial calculation specification

All functions live in `src/domain/`, are pure, take explicit inputs (including `today` and ledger slices), and return integers in kobo. Nothing reads the clock or DB.

## 0. Conventions
- `K(n)` = ₦n × 100 kobo. Examples below write ₦ for readability.
- **Division:** `floor`. Remainder is *not* redistributed in allowances (D19).
- **Allocation:** largest remainder; ties → lowest index. Σ outputs = input exactly.
- **Dates:** `Africa/Lagos` day boundaries; week Monday–Sunday; month = calendar month.
- **Clamping:** day-of-month d in a month with fewer days → last day (D20).
- Voided rows excluded everywhere. Pending included only where `03 §status table` in doc 02 says so.

## 1. Account balance
`balance(A) = opening + Σ signed_effect(tx, A)` over non-voided transactions with `txn_date ≥ opening_date`, status settled/reviewed. `available = balance − Σ pending outflows`.

**Example.** Opening ₦100,000. Income +₦50,000. Expense −₦8,000. Transfer out −₦20,000. → ₦122,000. Pending expense ₦3,000 → available ₦119,000.

## 2. Category (envelope) balance
`remaining(c, P) = allocated(c,P) + rollover_in(c,P) + adjustments_in − adjustments_out − spent_net(c,P)`
`spent_net = Σ expense splits(c) − Σ refund splits(c)` for transactions with `txn_date` in P (refunds by refund date, D4). Parent totals = Σ children.

**Example.** Food allocated ₦60,000; spent ₦38,000; refund ₦2,000; reallocated in ₦5,000 → remaining 60,000 + 5,000 − (38,000 − 2,000) = ₦29,000.

## 3. Allocation helpers
`allocate(total, weights[])`: base = floor(total × w_i / Σw); distribute leftover kobo to largest fractional remainders.

**Example.** ₦100.00 (10,000 kobo) split equally 3 ways → 3,334 / 3,333 / 3,333.
Split ₦25,000 into groceries 18,000 + household 7,000: explicit amounts, validated Σ = 25,000.

## 4. Daily allowance
```
discretionaryRemaining = Σ over discretionary categories remaining(c, month), floor at 0
eligibleDays           = daysLeftInMonthInclToday − excludedDays      (min 1)
raw                    = floor(discretionaryRemaining / eligibleDays)
dailyAllowance         = min(raw, dailyLimit?, Σ categoryCapRemaining?)   // each cap only if configured
```
**Example.** 10 May (31-day month): remaining ₦120,000, 22 days left incl. today → raw = floor(12,000,000 / 22) = 545,454 kobo = ₦5,454.54. Daily limit ₦5,000 → allowance ₦5,000.00.

## 5. Weekly allowance
`weeklyAllowance = min(weeklyLimitRemaining, discretionaryRemaining, Σ categoryCapRemaining?)`
where `weeklyLimitRemaining = weeklyLimit − weeklyUsage(Mon..Sun containing today)`, floor at 0.
**Example.** Weekly limit ₦40,000, used ₦31,000 → ₦9,000; monthly discretionary remaining ₦6,500 → allowance ₦6,500.
Week spanning months (Mon 28 Dec – Sun 3 Jan): weekly usage counts all 7 days; monthly budgets use only their month's days.

## 6. Reservations and safe-to-spend
A **reservation** is `{key, kind, amount, due}`; kinds: `bill_essential`, `debt_minimum`, `protected_reserve`, `goal_commitment`. Keys are unique (e.g. `bill:<id>`, `debt:<id>:<period>`, `goal:<id>:<period>`). Engine dedupes by key before summing (D7).

```
liquid          = Σ available(A) for accounts with is_liquid and not is_protected
horizon         = next confirmed income date (or end of month if none confirmed)
commitments     = Σ reservations with due ≤ horizon, not yet paid
safeToSpend     = max(0, liquid − commitments)
```
Protected reserves held inside a liquid account are a reservation; reserves held in a protected account are already excluded from `liquid` — **never both**. Envelope money for a category whose bill is already a reservation is excluded from `discretionaryRemaining`, not subtracted again.

**Example.** Bank ₦300,000 + cash ₦20,000 = liquid ₦320,000. Reservations before payday: electricity ₦15,000 + internet ₦20,000 (essential bills), loan minimum ₦10,000, protected reserve held in-account ₦30,000, planned goal contribution ₦25,000 → commitments ₦100,000 → **safe-to-spend ₦220,000**. Breakdown is returned as the list of reservations so the UI can show each line.

## 7. Projection (cash-flow)
Daily series `balance[d]` from today to `max(nextPayday, monthEnd)`:
`balance[d] = balance[d−1] + confirmedIn[d] − bills[d] − debtMin[d] − plannedContrib[d] − forecastSpend[d]`
- Three input classes kept apart: **confirmed** (dated, user-confirmed), **expected** (recurring but unconfirmed), **estimated** (history-based). Headline "available" uses confirmed only; expected/estimated shown as separate lines.
- `forecastSpend[d]` = average discretionary spend per day (trailing 3 closed months, only periods marked complete) unless overridden in `forecast_assumptions`.
- Confidence = `low` when fewer than 2 complete months of history or any period flagged incomplete; otherwise `medium`; `high` never (no certainty claims).
- First negative day → "possible shortfall on <date>" alert.

**Month-end projection** = current settled balance + confirmed remaining income − remaining bills/obligations − forecast remaining spend; estimated income shown separately.

## 8. Limit usage
`usage(limit, window) = Σ eligible spend with txn_date in window` (expense splits, repayment interest/fee, minus refunds). Excludes transfers, contributions, principal. Category limit uses only that category's splits (and children). Same expense hits each applicable limit exactly once because usage is recomputed from ledger, not decremented.
Percent checks use integers: `used*100 >= limit*pct` (D18).

## 9. Overspending recovery
`excess = max(0, usage − limit)`. Recommendation = reduce future discretionary allowance by `excess` spread evenly across remaining eligible days (floor), never touching essential categories, never auto-applied. Output includes before/after allowance for confirmation.

## 10. Rollover
If enabled for category c: `rollover_in(next) = max(0, remaining(c, closing))` (underspend only). Overspend never rolls into next month automatically; it surfaces as a recovery recommendation.

## 11. Date helpers (tests required)
`clampDay(y,m,d)`; `weekOf(date)`; `daysLeftInclusive(date)`; `nextPayday(today, paydayDay)`: if today ≤ this month's clamped payday → that, else next month's. Feb 2028 (leap) → 29th; payday 31 in April → 30 April.
