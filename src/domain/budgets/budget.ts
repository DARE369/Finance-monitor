/** Envelope budgets, discretionary spend and allowances. See docs/03-calculation-spec.md §2, §4, §5, §8. */
import { add, floorDiv, max0, sub, type Kobo } from "../money/money";
import type { PlainDate } from "../dates/dates";
import type { SummaryTx } from "../ledger/summary";

export type CategoryKind = "essential" | "discretionary" | "savings" | "obligation";

/** Budgets are set on leaf (sub)categories; a leaf's `kind` decides whether it can be restricted. */
export interface BudgetCategory {
  id: string;
  parentId: string | null;
  name: string;
  kind: CategoryKind;
}

export interface EnvelopeRow {
  categoryId: string;
  allocated: Kobo;
  spent: Kobo;
  remaining: Kobo; // may be negative when overspent
}

export function envelopeRows(
  leaves: readonly BudgetCategory[],
  allocations: Readonly<Record<string, Kobo>>,
  spentByCategory: Readonly<Record<string, Kobo>>,
): EnvelopeRow[] {
  return leaves.map((c) => {
    const allocated = allocations[c.id] ?? 0;
    const spent = spentByCategory[c.id] ?? 0;
    return { categoryId: c.id, allocated, spent, remaining: sub(allocated, spent) };
  });
}

/**
 * Net spend (expenses + loan interest/fees − refunds) in [start, end] limited to categories whose kind is in `kinds`.
 * Pending expenses count (D8). Transfers, contributions and principal never count.
 */
export function spendInRange(
  txs: readonly SummaryTx[],
  kindOf: Readonly<Record<string, CategoryKind>>,
  kinds: ReadonlySet<CategoryKind>,
  start: PlainDate,
  end: PlainDate,
): Kobo {
  let total = 0;
  for (const t of txs) {
    if (t.voided || t.txnDate < start || t.txnDate > end) continue;
    for (const s of t.splits) {
      const k = kindOf[s.categoryId];
      if (!k || !kinds.has(k)) continue;
      if (t.type === "expense") total = add(total, s.amountMinor);
      else if (t.type === "refund") total = sub(total, s.amountMinor);
      else if (t.type === "repayment" && (s.component === "interest" || s.component === "fee")) total = add(total, s.amountMinor);
    }
  }
  return total;
}

export interface DiscretionaryInput {
  leaves: readonly BudgetCategory[];
  allocations: Readonly<Record<string, Kobo>>;
  spentByCategory: Readonly<Record<string, Kobo>>;
  /** monthlyLimit − discretionary spent this month, if a monthly limit is set. */
  monthlyLimitRemaining?: Kobo | null;
}

/** Remaining discretionary money this month: Σ(allocated − spent) over discretionary leaves, capped by the monthly limit, floored at 0. */
export function discretionaryRemaining(i: DiscretionaryInput): Kobo {
  let total = 0;
  for (const c of i.leaves) {
    if (c.kind !== "discretionary") continue;
    total = add(total, sub(i.allocations[c.id] ?? 0, i.spentByCategory[c.id] ?? 0));
  }
  if (i.monthlyLimitRemaining != null) total = Math.min(total, i.monthlyLimitRemaining);
  return max0(total);
}

export interface DailyAllowanceInput {
  /** Remaining discretionary money AFTER today's spending so far. */
  discretionaryRemaining: Kobo;
  /** Discretionary spent today so far. */
  spentToday: Kobo;
  /** Days left in the month including today. */
  daysLeftInclusive: number;
  excludedDays?: number;
  dailyLimit?: Kobo | null;
}

export interface DailyAllowance {
  /** What today's budget is: remaining-at-start-of-day ÷ eligible days, capped by the daily limit. */
  allowance: Kobo;
  /** What's still free to spend today. */
  leftToday: Kobo;
}

/**
 * Spec §5.1 daily allowance. Computed from the start-of-day pool so that spending today does not shrink
 * today's own allowance twice: pool = remaining + spentToday; allowance = floor(pool / eligibleDays) (D6, D19).
 */
export function dailyAllowance(i: DailyAllowanceInput): DailyAllowance {
  const eligibleDays = Math.max(1, i.daysLeftInclusive - (i.excludedDays ?? 0));
  const pool = add(i.discretionaryRemaining, i.spentToday);
  let allowance = floorDiv(pool, eligibleDays);
  if (i.dailyLimit != null) allowance = Math.min(allowance, i.dailyLimit);
  return { allowance, leftToday: max0(sub(allowance, i.spentToday)) };
}

/** Spec §5.1 weekly allowance: the lower of the weekly limit's remainder and the remaining discretionary money. */
export function weeklyAllowance(i: { discretionaryRemaining: Kobo; weeklyLimit?: Kobo | null; spentThisWeek: Kobo }): Kobo {
  if (i.weeklyLimit == null) return i.discretionaryRemaining;
  return Math.min(max0(sub(i.weeklyLimit, i.spentThisWeek)), i.discretionaryRemaining);
}
