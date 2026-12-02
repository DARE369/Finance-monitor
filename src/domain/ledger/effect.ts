/**
 * Balance effect of ledger transactions. See docs/02-transaction-state-model.md §3.
 *
 * Every transaction is expressed as "legs". `flow: "out"` means value leaves the user's hands;
 * for an asset account that lowers its balance, for a liability account it raises the amount owed.
 * `flow: "in"` is the reverse.
 */
import { add, assertKobo, sub, type Kobo } from "../money/money";
import type { PlainDate } from "../dates/dates";

export type TxType = "income" | "expense" | "transfer" | "refund" | "repayment" | "contribution" | "adjustment";
export type TxStatus = "pending" | "settled" | "reviewed";
export type AccountClass = "asset" | "liability";
export type Flow = "in" | "out";

export interface LedgerTx {
  id: string;
  type: TxType;
  status: TxStatus;
  txnDate: PlainDate;
  amountMinor: Kobo; // always > 0
  accountId: string;
  counterpartyAccountId?: string | null;
  /** Required for `adjustment` only. */
  direction?: Flow | null;
  /** For `repayment`: portion that reduces the liability on the counterparty account. */
  principalMinor?: Kobo | null;
  voided: boolean;
}

export interface Leg {
  accountId: string;
  flow: Flow;
  amount: Kobo;
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

export function legsOf(tx: LedgerTx): Leg[] {
  const a = assertKobo(tx.amountMinor, "amountMinor");
  if (a <= 0) throw new LedgerError(`transaction ${tx.id}: amount must be > 0`);
  switch (tx.type) {
    case "income":
    case "refund":
      return [{ accountId: tx.accountId, flow: "in", amount: a }];
    case "expense":
      return [{ accountId: tx.accountId, flow: "out", amount: a }];
    case "transfer": {
      if (!tx.counterpartyAccountId) throw new LedgerError(`transfer ${tx.id}: counterparty account required`);
      if (tx.counterpartyAccountId === tx.accountId) throw new LedgerError(`transfer ${tx.id}: source and destination must differ`);
      return [
        { accountId: tx.accountId, flow: "out", amount: a },
        { accountId: tx.counterpartyAccountId, flow: "in", amount: a },
      ];
    }
    case "repayment": {
      if (!tx.counterpartyAccountId) throw new LedgerError(`repayment ${tx.id}: liability account required`);
      const principal = tx.principalMinor ?? a;
      assertKobo(principal, "principalMinor");
      if (principal < 0 || principal > a) throw new LedgerError(`repayment ${tx.id}: principal must be within 0..amount`);
      const legs: Leg[] = [{ accountId: tx.accountId, flow: "out", amount: a }];
      if (principal > 0) legs.push({ accountId: tx.counterpartyAccountId, flow: "in", amount: principal });
      return legs;
    }
    case "contribution": {
      const legs: Leg[] = [{ accountId: tx.accountId, flow: "out", amount: a }];
      if (tx.counterpartyAccountId) legs.push({ accountId: tx.counterpartyAccountId, flow: "in", amount: a });
      return legs;
    }
    case "adjustment": {
      if (tx.direction !== "in" && tx.direction !== "out") throw new LedgerError(`adjustment ${tx.id}: direction required`);
      return [{ accountId: tx.accountId, flow: tx.direction, amount: a }];
    }
  }
}

/** Signed change to an account's *balance* (assets: funds held; liabilities: amount owed). */
export function legDelta(leg: Leg, accountClass: AccountClass): Kobo {
  const towardsMoreBalance = accountClass === "asset" ? leg.flow === "in" : leg.flow === "out";
  return towardsMoreBalance ? leg.amount : -leg.amount;
}

export interface AccountMeta {
  id: string;
  class: AccountClass;
  openingBalanceMinor: Kobo;
  openingBalanceDate: PlainDate;
}

export interface Balances {
  /** Opening plus settled/reviewed movements. */
  settled: Kobo;
  /** Settled minus pending outflows. Pending inflows are never counted (D8). */
  available: Kobo;
}

/** Balance of one account from the ledger. Voided rows and rows before the opening date are ignored. */
export function accountBalances(account: AccountMeta, txs: readonly LedgerTx[]): Balances {
  let settled = assertKobo(account.openingBalanceMinor, "openingBalanceMinor");
  let available = settled;
  for (const tx of txs) {
    if (tx.voided || tx.txnDate < account.openingBalanceDate) continue;
    for (const leg of legsOf(tx)) {
      if (leg.accountId !== account.id) continue;
      const delta = legDelta(leg, account.class);
      if (tx.status === "pending") {
        // Only pending outflows from an asset account reduce what is available. Pending inflows are
        // ignored, and pending activity on liability accounts does not change "available".
        if (account.class === "asset" && leg.flow === "out") available = add(available, delta);
      } else {
        settled = add(settled, delta);
        available = add(available, delta);
      }
    }
  }
  return { settled, available };
}

/** Net worth = Σ asset balances − Σ liability balances (settled). */
export function netWorth(accounts: readonly AccountMeta[], txs: readonly LedgerTx[]): Kobo {
  let total = 0;
  for (const acc of accounts) {
    const { settled } = accountBalances(acc, txs);
    total = acc.class === "asset" ? add(total, settled) : sub(total, settled);
  }
  return total;
}
