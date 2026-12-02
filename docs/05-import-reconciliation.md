# 05 — Import, migration and reconciliation workflow

## 1. Flow
```
Upload ─► Validate file ─► Select account ─► Pick sheet/header row ─► Map columns
  ─► Parse to staging (import_rows) ─► Row validation ─► Duplicate detection
  ─► Category suggestion ─► Review queue ─► Commit (1 DB tx) ─► Reconcile ─► Migration progress
```
Nothing touches `transactions`, balances or reports until **Commit**. A failed commit rolls back entirely.

## 2. File handling (security)
- Allowed: `.csv`, `.xlsx`. Validate extension **and** magic bytes. Max 5 MB, max 20,000 rows (configurable).
- XLSX: macros/external links ignored, never executed; cap decompressed size (zip-bomb guard); parse in a worker with timeout.
- CSV: detect encoding (UTF-8/UTF-8-BOM/Windows-1252), delimiter sniffing; reject binary.
- Uploaded file stored encrypted with SHA-256; filename sanitised; never served back inline.
- Formula cells: read cached values only; strings starting with `= + - @` are escaped on **export**.

## 3. Column mapping
Targets: `date`, `description`, `debit`, `credit` **or** signed `amount`, `reference`, `balance`. Options: date format (DD/MM/YYYY default, with explicit alternates), decimal/thousand separators (`1,234.56`), debit-positive vs credit-positive. Mapping saved in `import_mappings` per account for reuse.

## 4. Row validation (errors never auto-fixed)
| Check | Result |
|---|---|
| Unparseable/ambiguous date (e.g. 03/04 with unknown format) | row error until format chosen |
| Date outside batch statement period | warning |
| Amount not numeric / zero / both debit and credit | row error |
| Amount has > 2 decimal places | error (kobo precision) |
| Sign ambiguity | flagged for user |
| Future-dated | warning |
Error rows can be fixed in place, skipped, or excluded; raw values are kept either way.

## 5. Duplicate detection
`fingerprint = sha256(account_id | txn_date | amount_minor | currency | normalised_reference | normalised_description)`
`occurrence_index` = n-th row in the file with identical fingerprint (1-based).
- A row is a **likely duplicate** if an existing non-voided transaction (or earlier committed import row) has the same fingerprint and occurrence index.
- Genuine same-day same-amount purchases keep distinct occurrence indices, so a file with two identical rows imports both on first import and zero on re-import.
- Fuzzy tier: same account/amount, date ±1 day, description similarity ≥ threshold → "possible duplicate", always user-reviewed.
- User resolves: `confirmed_dup` (skip) or `confirmed_new` (import). Decisions persist so re-upload shows no new prompts.
- Re-upload of identical file (same sha256 for account) shows a banner before staging.

## 6. Categorisation
Order: exact `merchant_rules` (user-confirmed) → learned history (same normalised merchant) → keyword rules → none. Each suggestion has confidence; below threshold → review queue, **never auto-committed as reviewed**. User corrections update `merchant_rules` with `confirmed_by_user=true`. Daily-summary rows (D9) never train rules.

## 7. Commit
Single DB transaction: create transactions + splits, link `import_rows.transaction_id`, write `audit_logs`, set batch `committed`, evaluate (but never block) limits on historical rows (historical imports produce **no** override prompts or alerts for past windows). Re-importing cannot double-count thanks to §5 and a unique `(import_row_id)` on transactions.
Rollback of a committed batch: allowed within the app via voiding all its transactions in one audited action.

## 8. Reconciliation
For each batch with a statement closing balance:
`expectedClosing = openingBalanceAtStatementStart + Σ signed effects (batch rows + pre-existing rows in the statement period for that account)`
`difference = statementClosing − expectedClosing`
- `difference = 0` → period marked **reconciled**.
- `≠ 0` → shown prominently with the amount; user may add an explicit `adjustment` transaction (with reason) or find missing rows. **Never auto-corrected.**
- Overlapping statement periods are supported; rows are deduplicated by §5 before computing.
- Account historical opening balance is editable with audit; downstream balances recompute from ledger.

## 9. Migration workspace (6-month backfill)
Grid: rows = accounts, columns = each of the last 6 calendar months. Cell shows counts of imported / reviewed / categorised and a status: `empty`, `in progress`, `needs review`, `reconciled`, `incomplete`.
- A month is **complete** only if the user marks it complete or it is reconciled; populated ≠ complete.
- Dashboard and forecast read the completeness flag to set confidence (`03 §7`).
- Daily-summary entry (category-level totals) is labelled "summary — unverified" in all views.

## 10. Test fixtures to create in Phase 2
Clean CSV; CSV with BOM, `;` delimiter, `1.234,56` style amounts; XLSX with multiple sheets and offset header; same-day identical rows; overlapping statements; malformed dates; huge file; renamed `.exe`; formula-injection strings.
