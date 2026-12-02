# 01 — Database schema and ER

PostgreSQL ≥15. Conventions: `id uuid` (v7) primary keys; `*_minor bigint` for money (kobo); `currency char(3) default 'NGN'`; `created_at timestamptz default now()`; `txn_date`/due dates are `date` (Lagos local); no hard deletes on financial tables (use `voided_at` / `is_active`).

## ER overview
```mermaid
erDiagram
  users ||--o{ accounts : owns
  accounts ||--o{ transactions : "account_id"
  accounts ||--o{ transactions : "counterparty_account_id"
  transactions ||--|{ transaction_splits : allocates
  transactions ||--o| transactions : "refund_of / reversal_of"
  categories ||--o{ categories : parent
  categories ||--o{ transaction_splits : classifies
  merchants ||--o{ transactions : payee
  merchants ||--o{ merchant_rules : recognised_by
  budget_periods ||--|{ budget_allocations : envelopes
  budget_periods ||--o| budget_period_snapshots : closes_to
  budget_periods ||--o{ budget_adjustments : reallocations
  spending_limits ||--o{ spending_overrides : exceptions
  income_sources ||--o{ recurring_rules : schedules
  recurring_rules ||--o{ bills : generates
  savings_goals ||--o{ savings_contributions : receives
  debts ||--o{ debt_payment_parts : repaid_by
  import_batches ||--o{ import_rows : contains
  import_rows }o--o| transactions : committed_as
```

## Tables

### Identity / config
| Table | Key columns / constraints |
|---|---|
| `users` | id, email (unique), password_hash (argon2id), display_name, timezone default `Africa/Lagos`, created_at. **Unique partial index so only one row exists (D23).** |
| `mfa_secrets` | user_id, secret_encrypted, enabled_at, recovery_codes_hash[] |
| `sessions` | id, user_id, token_hash, expires_at, last_seen_at, ip_hash, user_agent |
| `settings` | user_id (pk), theme, week_start (fixed `monday`), payday_day (1–31), default_account_id, warn_thresholds int[] default `{50,80,100}`, strict_mode bool default true, essential_override_enabled bool |

### Accounts & categories
| Table | Columns |
|---|---|
| `accounts` | name, type (`bank`/`cash`/`savings`/`wallet`/`credit`/`loan`), class (`asset`/`liability`), opening_balance_minor, opening_balance_date, currency, is_active, is_liquid (counts toward safe-to-spend), is_protected (reserve; excluded from spendable) |
| `categories` | parent_id, name, kind (`essential`/`discretionary`/`savings`/`obligation`), is_active, sort_order, system_key (nullable, seed identity) |
| `merchants` | name, normalised_name (unique), default_category_id |
| `merchant_rules` | merchant_id, pattern, match_type, category_id, confidence, confirmed_by_user bool |

### Ledger
| Table | Columns / constraints |
|---|---|
| `transactions` | id, txn_date date, recorded_at timestamptz, type enum(`income`,`expense`,`transfer`,`refund`,`repayment`,`contribution`,`adjustment`), status enum(`pending`,`settled`,`reviewed`), amount_minor bigint **CHECK > 0**, currency, account_id NOT NULL, counterparty_account_id (**required iff type=transfer, ≠ account_id**), merchant_id, description, payment_method, tags text[], notes, receipt_ref, refund_of_id, reversal_of_id, goal_id, debt_id, is_summary bool, voided_at, void_reason, source enum(`manual`,`import`), import_row_id |
| `transaction_splits` | transaction_id, category_id, amount_minor CHECK > 0, component enum(`none`,`principal`,`interest`,`fee`) default `none`. **Deferred constraint trigger: Σ split amounts = parent amount for expense/refund/repayment (D2).** |
| `debt_payment_parts` | Superseded by `component` on splits; kept only if per-debt aggregates need materialising. Decide in Phase 5. |

Direction is explicit via `type`; sign is derived by the domain layer (`02-transaction-state-model.md` §3), never inferred from a signed amount.

Indexes: `(account_id, txn_date)`, `(txn_date)`, `(type, txn_date)`, `(merchant_id)`, `(import_row_id)`, split `(category_id)`, partial `(txn_date) WHERE voided_at IS NULL`.

### Budgets & limits
| Table | Columns |
|---|---|
| `budget_periods` | kind (`month`/`week`), start_date, end_date, status (`open`/`closed`), closed_at. Unique (kind, start_date). |
| `budget_allocations` | period_id, category_id, allocated_minor, rollover_enabled, rollover_in_minor. Unique (period_id, category_id). |
| `budget_period_snapshots` | period_id (pk), payload jsonb (allocations, totals, limits as of close), checksum |
| `spending_limits` | kind (`daily`/`weekly`/`monthly`/`category`), category_id (null unless category), amount_minor, mode (`strict`/`warn`), thresholds int[], effective_from, effective_to (versioned — never edited in place) |
| `spending_overrides` | limit_id(s) via join, transaction_id (nullable until used), type (`one_time`/`budget_adjustment`/`emergency`), reason NOT NULL, amount_minor, approved_at, reviewed_at, outcome |
| `budget_adjustments` | period_id, from_category_id, to_category_id, amount_minor, reason, kind (`reallocation`/`correction`), created_at |

### Cash flow & obligations
| Table | Columns |
|---|---|
| `income_sources` | name, type, expected_amount_minor, cadence, payday_rule, confidence (`confirmed`/`expected`/`estimated`), account_id |
| `recurring_rules` | kind (`income`/`expense`/`contribution`/`repayment`), amount_minor, cadence, day_rule, start/end, category_id, account_id, essential bool |
| `bills` | rule_id (nullable), name, due_date, amount_minor, essential bool, status (`upcoming`/`paid`/`skipped`), paid_transaction_id, reservation_key unique |
| `savings_goals` | name, target_minor, target_date, kind (`goal`/`emergency`/`sinking`), is_protected |
| `savings_contributions` | goal_id, transaction_id (unique), amount_minor |
| `debts` | name, account_id, principal_minor, rate_bps, min_payment_minor, due_day |
| `forecast_assumptions` | key, value jsonb, updated_at |

### Imports & operations
| Table | Columns |
|---|---|
| `import_batches` | account_id, filename, file_sha256, size_bytes, status (`uploaded`/`mapped`/`reviewing`/`committed`/`rolled_back`), mapping jsonb, statement_opening_minor, statement_closing_minor, statement_start, statement_end, committed_at |
| `import_rows` | batch_id, row_number, raw jsonb, parsed_date, parsed_amount_minor, direction, description, reference, fingerprint, occurrence_index, dup_status (`none`/`likely`/`confirmed_dup`/`confirmed_new`), suggested_category_id, confidence, errors jsonb, transaction_id |
| `import_mappings` | name, account_id, column_map jsonb (reused across uploads) |
| `alerts` | kind, severity, payload jsonb, state (`new`/`seen`/`dismissed`), related ids, created_at |
| `audit_logs` | id, at, actor, action, entity, entity_id, before jsonb, after jsonb, reason. **Append-only: UPDATE/DELETE revoked from the app role.** |

## Integrity rules (enforced in DB where possible, else in service inside one DB transaction)
1. `amount_minor > 0` everywhere; direction from `type`.
2. Transfer legs: counterparty required and ≠ source; never counted in income/expense.
3. Split sums equal parent amount (deferred trigger).
4. Financial writes (txn + splits + audit + limit evaluation) share one DB transaction.
5. `audit_logs` append-only.
6. Voided rows are excluded by every read model through one shared predicate `voided_at IS NULL`.
7. Closed `budget_periods` reject direct writes to their allocations (trigger); changes go through `budget_adjustments(kind='correction')`.
8. Unique `(import_batch.file_sha256, account_id)` warns on re-upload; fingerprint+occurrence prevents double commit.
