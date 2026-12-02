# 02 — Transaction state model

## 1. Lifecycle
```
            create
              │
      ┌───────▼───────┐  settle   ┌──────────┐  review  ┌──────────┐
      │    pending    ├──────────►│ settled  ├─────────►│ reviewed │
      └───────┬───────┘           └────┬─────┘          └────┬─────┘
              │ void                   │ void / correct      │ void / correct
              ▼                        ▼                     ▼
          ┌────────────────── voided (terminal; row kept) ──────────────┐
```
- `voided` is a flag (`voided_at`), not a status; it can apply from any state and is terminal.
- Manual entries default to `settled`; imports default to `pending` review state mapped as: bank-settled rows → `settled`, user marks `reviewed` after categorisation.
- Pending → settled may change `txn_date`; both dates are retained (`recorded_at` never changes).

## 2. Edit, correct, reverse
| Action | Rule | Audit |
|---|---|---|
| Edit non-financial fields (notes, tags, description, category within same open period) | In place | before/after |
| Edit financial fields (amount, date, account, type, splits) in an **open** period | In place inside one DB transaction; limits re-evaluated | before/after + reason |
| Edit anything affecting a **closed** period | Must use correction mode: creates reversal + replacement, and a `budget_adjustments(kind='correction')` | mandatory reason |
| Delete | Not available; **void** with reason | yes |
| Reversal | New transaction with `reversal_of_id`, opposite effect; original untouched | yes |
| Refund | Type `refund`, `refund_of_id` when known; cumulative refunds on an original ≤ its amount (validated) | yes |

## 3. Balance effect (domain `ledger/effect.ts`)
Let `A` = account, amount = `a`. Asset accounts increase with inflow; liability accounts increase (more owed) with borrowing and decrease with repayment.

| Type | Source `account_id` effect | Counterparty effect | Income stat | Expense stat |
|---|---|---|---|---|
| income | +a (asset) | — | +a | — |
| expense | −a (asset) / +a owed (credit) | — | — | +a |
| transfer | −a | +a (asset→asset) | — | — |
| refund | +a (asset) | — | — (reduces expense net) | −a to original category net |
| repayment | −a from paying account | liability: owed −principal | — | + interest + fee only |
| contribution | −a from source | + savings account/goal | — | — (savings stat) |
| adjustment | ±a with explicit `direction` field required | — | — | — (reported separately) |

`adjustment` is the only type needing an explicit direction column (`direction in/out`); all other directions follow from type.

## 4. Status effect on read models
| Read model | pending | settled/reviewed |
|---|---|---|
| Settled balance | excluded | included |
| Available balance (settled balance minus pending outflows; pending *income* is never counted) | outflows deducted; inflows ignored | included |
| Limit / budget usage | included | included |
| Income received stat | excluded | included |

## 5. Invariants (each becomes a property test)
1. Σ(account balances, assets) − Σ(liabilities) changes only by income, expense (non-transfer), interest/fee, adjustment.
2. A transfer changes neither income nor expense totals nor net worth.
3. Split sum = parent amount; rounding via largest remainder.
4. Voided rows never appear in any aggregate.
5. Re-running any aggregate with the same ledger gives byte-identical output.
