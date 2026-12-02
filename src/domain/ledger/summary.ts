/** Period summaries from ledger rows. See docs/03-calculation-spec.md §2 and §8. */
import { add, sub, type Kobo } from "../money/money";
import type { PlainDate } from "../dates/dates";
import type { TxStatus, TxType } from "./effect";

export interface SummaryTx {
  type: TxType;
  status: TxStatus;
  txnDate: PlainDate;
  amountMinor: Kobo;
  voided: boolean;
  splits: { categoryId: string; amountMinor: Kobo; component: "none" | "principal" | "interest" | "fee" }[];
}

export interface PeriodSummary {
  /** Settled/reviewed income only (pending income is never counted, D8). */
  income: Kobo;
  /** Expense splits + loan interest/fees − refund splits. Pending outflows count (D8). Excludes transfers, contributions, principal. */
  spent: Kobo;
  /** Net spend per category id (expenses minus refunds). */
  byCategory: Record<string, Kobo>;
}

export function summarisePeriod(txs: readonly SummaryTx[], start: PlainDate, end: PlainDate): PeriodSummary {
  let income = 0;
  let spent = 0;
  const byCategory: Record<string, Kobo> = {};
  const bump = (cat: string, delta: Kobo) => {
    byCategory[cat] = add(byCategory[cat] ?? 0, delta);
  };
  for (const t of txs) {
    if (t.voided || t.txnDate < start || t.txnDate > end) continue;
    if (t.type === "income" && t.status !== "pending") income = add(income, t.amountMinor);
    if (t.type === "expense") {
      for (const s of t.splits) {
        spent = add(spent, s.amountMinor);
        bump(s.categoryId, s.amountMinor);
      }
    } else if (t.type === "repayment") {
      for (const s of t.splits) {
        if (s.component === "interest" || s.component === "fee") {
          spent = add(spent, s.amountMinor);
          bump(s.categoryId, s.amountMinor);
        }
      }
    } else if (t.type === "refund") {
      for (const s of t.splits) {
        spent = sub(spent, s.amountMinor);
        bump(s.categoryId, -s.amountMinor);
      }
    }
  }
  return { income, spent, byCategory };
}
