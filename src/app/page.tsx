import Link from "next/link";
import { db } from "@/server/db";
import { ensureReady } from "@/server/bootstrap";
import { listAccountsWithBalances, listTransactions, monthSummary } from "@/server/ledger";
import { lagosDateOf } from "@/domain/dates/dates";
import { Money } from "@/components/money";

export const dynamic = "force-dynamic";

export default async function Overview() {
  const owner = await ensureReady();
  const today = lagosDateOf(new Date());
  const [{ accounts, netWorth }, month, recent] = await Promise.all([
    listAccountsWithBalances(db(), owner.id),
    monthSummary(db(), owner.id, today),
    listTransactions(db(), owner.id, 5),
  ]);

  if (accounts.length === 0) {
    return (
      <div className="card">
        <h1 className="text-xl font-semibold">Welcome</h1>
        <p className="mt-2" style={{ color: "var(--muted)" }}>Start by adding your accounts with their current balances.</p>
        <Link href="/accounts" className="btn mt-4 inline-block">Add your first account</Link>
      </div>
    );
  }

  const assets = accounts.filter((a) => a.class === "asset");
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card"><div className="label">Net worth</div><Money kobo={netWorth} className="text-2xl font-semibold" /></div>
        <div className="card"><div className="label">Income this month</div><Money kobo={month.income} className="text-2xl font-semibold" /></div>
        <div className="card"><div className="label">Spent this month</div><Money kobo={month.spent} className="text-2xl font-semibold" /></div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Accounts</h2>
        <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span>{a.name} <span className="text-xs" style={{ color: "var(--muted)" }}>{a.type}</span></span>
              <span className="text-right">
                <Money kobo={a.balances.settled} />
                {a.balances.available !== a.balances.settled && (
                  <span className="block text-xs" style={{ color: "var(--muted)" }}>available <Money kobo={a.balances.available} /></span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {assets.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>No asset accounts yet.</p>}
      </section>

      <section className="card">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent</h2><Link href="/transactions" className="text-sm underline">All transactions</Link></div>
        {recent.length === 0 ? <p style={{ color: "var(--muted)" }}>Nothing recorded yet.</p> : (
          <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
            {recent.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-2 text-sm">
                <span>{t.txnDate} · {t.description || t.categories.join(", ") || t.type}</span>
                <Money kobo={t.type === "expense" ? -t.amountMinor : t.amountMinor} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
