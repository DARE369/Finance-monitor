import { db } from "@/server/db";
import { ensureReady } from "@/server/bootstrap";
import { listAccountsWithBalances } from "@/server/ledger";
import { lagosDateOf } from "@/domain/dates/dates";
import { Money } from "@/components/money";
import { createAccountAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Accounts({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const owner = await ensureReady();
  const { accounts, netWorth } = await listAccountsWithBalances(db(), owner.id);
  const today = lagosDateOf(new Date());

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Accounts</h1>
      {error && <div className="err">{error}</div>}

      <section className="card">
        <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span>{a.name} <span className="text-xs" style={{ color: "var(--muted)" }}>{a.type}{a.class === "liability" ? " (you owe)" : ""}</span></span>
              <Money kobo={a.balances.settled} />
            </li>
          ))}
          {accounts.length === 0 && <li className="py-2" style={{ color: "var(--muted)" }}>No accounts yet.</li>}
        </ul>
        <div className="mt-3 flex justify-between border-t pt-3 text-sm" style={{ borderColor: "var(--line)" }}>
          <span>Net worth</span><Money kobo={netWorth} />
        </div>
      </section>

      <form action={createAccountAction} className="card grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Add an account</h2>
        <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" required className="input" placeholder="e.g. GTBank current" /></div>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" className="input" defaultValue="bank">
            <option value="bank">Bank</option><option value="cash">Cash</option><option value="savings">Savings</option>
            <option value="wallet">Digital wallet</option><option value="credit">Credit (you owe)</option><option value="loan">Loan (you owe)</option>
          </select>
        </div>
        <div><label className="label" htmlFor="opening">Balance (₦) — for credit/loan, the amount owed</label><input id="opening" name="opening" inputMode="decimal" className="input" placeholder="0.00" /></div>
        <div><label className="label" htmlFor="date">Balance as of</label><input id="date" name="date" type="date" required defaultValue={today} className="input" /></div>
        <div className="sm:col-span-2"><button className="btn" type="submit">Add account</button></div>
      </form>
    </div>
  );
}
