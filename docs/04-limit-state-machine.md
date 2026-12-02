# 04 — Spending-limit state machine and approval workflow

## 1. States (per limit, per window)
```
OK ──≥notice%──► NOTICE ──≥warn%──► WARNING ──≥100%──► RESTRICTED ──>100%──► EXCEEDED
 ▲                                                                              │
 └──────────── window rolls over (new day/week/month) or spending reduced ──────┘
```
Defaults 50 / 80 / 100 (configurable per limit, ascending, last = 100). State is a **pure function** of `usage` and `limit` — it is never stored as truth; it may be cached in `alerts`.

| State | Condition (integers) | Response |
|---|---|---|
| OK | `used*100 < limit*notice` | none |
| NOTICE | `≥ notice`, `< warn` | progress notification (configurable off) |
| WARNING | `≥ warn`, `< 100` | "nearly exhausted" alert |
| RESTRICTED | `used == limit` (exactly at the boundary) | new discretionary spend needs approval |
| EXCEEDED | `used > limit` | overspend flagged; recovery shown |

Reducing usage (void, refund) moves state back automatically.

## 2. Applicability
A proposed transaction is evaluated against **every** limit whose scope covers it: daily (its date), weekly (its Mon–Sun), monthly, and the category limit of each split. Each limit counted once (usage derived from ledger + the proposed amount).

Scope rules:
- Only `discretionary`-kind categories are *restrictable*.
- `essential` categories (food, health, housing, safety) are never hard-blocked (see §4).
- Transfers, contributions, principal repayments are not spending.

## 3. Approval workflow (in-app, strict mode)
`POST /spend/check` (pure preview, no write):
1. Compute usage-after for each applicable limit.
2. If none would exceed → `{allowed:true}`.
3. Else return `{allowed:false, breaches:[{limit, usageAfter, over}], options}`.

Then the user chooses:
| Option | Effect |
|---|---|
| **One-time exception** | requires reason; creates `spending_overrides(type=one_time)`; permits exactly one transaction |
| **Budget adjustment** | pick source category/envelope (with enough remaining) + amount + reason; creates `budget_adjustments`; limits re-evaluated; if still breached, option fails |
| **Emergency exception** | essential/emergency spend; reason required; labelled `emergency`; goes to a review queue; never blocked |

All writes (override/adjustment, transaction, splits, audit entry, re-evaluation) occur in one DB transaction (atomic recalculation).

**Recording is never refused.** If a transaction is entered without approval (e.g. money was already spent), it is recorded and flagged `unapproved_overspend`, creates an alert, and appears in the violation history. This satisfies "actual transaction can still be recorded and flagged".

## 4. Essential handling
- `essential` categories skip RESTRICTED blocking; they still raise WARNING/EXCEEDED alerts and count toward totals.
- If essential spending pushes monthly discretionary remaining below 0, recovery recommendations apply to **discretionary** categories only.

## 5. Violation history
Each (limit, window) that reaches EXCEEDED writes one `alerts` row `kind=limit_exceeded` with excess amount and linked overrides. History is queryable per limit.

## 6. Limit changes
Limits are versioned (`effective_from/effective_to`); changing a limit mid-month closes the old row and creates a new one. Past windows are evaluated with the version effective on those dates, so history does not shift (spec principle 5).

## 7. Test table (each row = test case)
| Case | Expected |
|---|---|
| Daily ₦5,000; spend 2,500 | NOTICE at exactly 50% |
| Daily ₦5,000; spend 4,000 | WARNING at exactly 80% |
| Spend 5,000 | RESTRICTED; next discretionary needs approval |
| Spend 5,001 | EXCEEDED |
| One expense ₦3,000 across daily/weekly/monthly/Food cap | each usage +3,000 once |
| Void the ₦3,000 expense | all four revert |
| Essential purchase when RESTRICTED | allowed, no override, alert only |
| Override then second purchase | second purchase needs a new override |
| Mid-month limit change | earlier days evaluated at old limit |
