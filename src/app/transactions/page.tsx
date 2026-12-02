import { db } from "@/server/db";
import { ensureReady } from "@/server/bootstrap";
import { listAccountsWithBalances, listTransactions } from "@/server/ledger";
import { lagosDateOf } from "@/domain/dates/dates";
import { Money } from "@/components/money";
import { createTransactionAction, voidTransactionAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Transactions({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const owner = await ensureReady();
  const [{ accounts }, txs, categories] = await Promise.all([
    listAccountsWithBalances(db(), owner.id),
    listTransactions(db(), owner.id, 100),
    db().category.findMany({ where: { userId: owner.id, isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const today = lagosDateOf(new Date());
  const parents = categories.filter((c) => !c.parentId);
  const catOptions = (
    <>
      {parents.map((p) => (
        <optgroup key={p.id} label={p.name}>
          {categories.filter((c) => c.parentId === p.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </>
  );

  if (accounts.length === 0) {
    return <div className="card">Add an account first (Accounts page), then you can record transactions.</div>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Transactions</h1>
      {error && <div className="err">{error}</div>}

      <form action={createTransactionAction} className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Quick add</h2>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" className="input" defaultValue="expense">
            <option value="expense">Expense</option><option value="income">Income</option>
            <option value="transfer">Transfer between accounts</option><option value="refund">Refund</option>
          </select>
        </div>
        <div><label className="label" htmlFor="amount">Amount (₦)</label><input id="amount" name="amount" required inputMode="decimal" className="input" placeholder="0.00" /></div>
        <div><label className="label" htmlFor="date">Date</label><input id="date" name="date" type="date" required defaultValue={today} className="input" /></div>
        <div>
          <label className="label" htmlFor="account">Account (from)</label>
          <select id="account" name="account" className="input">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="toAccount">To account (transfers only)</label>
          <select id="toAccount" name="toAccount" className="input">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" className="input" defaultValue="settled"><option value="settled">Settled</option><option value="pending">Pending</option></select>
        </div>
        <div>
          <label className="label" htmlFor="category">Category (expense / refund)</label>
          <select id="category" name="category" className="input">{catOptions}</select>
        </div>
        <div>
          <label className="label" htmlFor="category2">Split: second category (optional)</label>
          <select id="category2" name="category2" className="input"><option value="">— none —</option>{catOptions}</select>
        </div>
        <div><label className="label" htmlFor="amount2">Split: amount for 2nd category (₦)</label><input id="amount2" name="amount2" inputMode="decimal" className="input" placeholder="0.00" /></div>
        <div className="sm:col-span-3"><label className="label" htmlFor="description">Note</label><input id="description" name="description" className="input" maxLength={200} /></div>
        <div className="sm:col-span-3"><button className="btn" type="submit">Save</button></div>
      </form>

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left" style={{ color: "var(--muted)" }}><th className="py-1">Date</th><th>What</th><th>Account</th><th className="text-right">Amount</th><th /></tr></thead>
          <tbody>
            {txs.map((t) => (
              <tr key={t.id} className="border-t align-top" style={{ borderColor: "var(--line)" }}>
                <td className="py-2 whitespace-nowrap">{t.txnDate}{t.status === "pending" && <span className="ml-1 text-xs" style={{ color: "var(--muted)" }}>(pending)</span>}</td>
                <td>{t.description || t.categories.join(" + ") || t.type}<div className="text-xs" style={{ color: "var(--muted)" }}>{t.type}{t.categories.length > 0 && t.description ? ` · ${t.categories.join(" + ")}` : ""}</div></td>
                <td>{t.accountName}{t.counterpartyName ? ` → ${t.counterpartyName}` : ""}</td>
                <td className="text-right"><Money kobo={t.type === "expense" ? -t.amountMinor : t.amountMinor} /></td>
                <td className="pl-2">
                  <form action={voidTransactionAction} className="flex gap-1">
                    <input type="hidden" name="id" value={t.id} />
                    <input name="reason" required placeholder="void reason" className="input" style={{ width: "8rem", padding: "0.2rem 0.4rem" }} />
                    <button className="btn-quiet" type="submit">Void</button>
                  </form>
                </td>
              </tr>
            ))}
            {txs.length === 0 && <tr><td colSpan={5} className="py-3" style={{ color: "var(--muted)" }}>Nothing recorded yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
