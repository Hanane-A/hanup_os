import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import AccountList from "@/components/tresor/AccountList";
import TransactionForm from "@/components/tresor/TransactionForm";
import TransactionRow from "@/components/tresor/TransactionRow";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatEuros } from "@/lib/format";
import {
  accountBalance,
  cashPosition,
  expensesByCategory,
  formatMonthLabel,
  inMonth,
  monthTotals,
  shiftMonth,
} from "@/lib/finance/money";
import { loadFinance } from "@/lib/finance/load";
import { getAppContext } from "@/lib/workspace";

export default async function TresorPage({
  searchParams,
}: {
  searchParams: Promise<{ mois?: string; compte?: string }>;
}) {
  const { mois, compte } = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const finance = await loadFinance(ctx);
  if (!finance.ready) {
    return (
      <div className="space-y-4">
        <h1>Trésor</h1>
        <MigrationNotice />
      </div>
    );
  }

  const today = dayKey(currentTimeMs(), ctx.workspace.timezone);
  const currentMonth = today.slice(0, 7);
  const month = mois && /^\d{4}-\d{2}$/.test(mois) ? mois : currentMonth;
  const { accounts, transactions, categories, sources } = finance;

  const cash = cashPosition(accounts, transactions);
  const totals = monthTotals(transactions, month);
  const previous = monthTotals(transactions, shiftMonth(month, -1));
  const hanupTotals = monthTotals(transactions, month, "hanup");
  const byCategory = expensesByCategory(transactions, month);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const maxCategory = Math.max(1, ...byCategory.map((row) => row.cents));

  const monthRows = transactions.filter(
    (tx) => inMonth(tx.occurredOn, month) && (!compte || tx.accountId === compte)
  );
  const toClassify = monthRows.filter(
    (tx) => tx.kind === "normal" && (tx.amountCents > 0 ? !tx.incomeSourceId : !tx.categoryId)
  ).length;

  const activeAccounts = accounts
    .filter((a) => a.status === "active")
    .map((a) => ({ id: a.id, name: a.name, scope: a.scope }));
  const accountsWithBalance = accounts.map((a) => ({ ...a, balanceCents: accountBalance(a, transactions) }));
  const lowAlerts = accountsWithBalance.filter(
    (a) => a.status === "active" && a.lowBalanceAlertCents !== null && a.balanceCents < a.lowBalanceAlertCents
  );

  const link = (params: { mois?: string; compte?: string }) => {
    const q = new URLSearchParams();
    const m = params.mois ?? month;
    if (m !== currentMonth) q.set("mois", m);
    const c = params.compte === undefined ? compte : params.compte;
    if (c) q.set("compte", c);
    const s = q.toString();
    return "/tresor" + (s ? "?" + s : "");
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1>Trésor</h1>
          <Link href="/tresor/import" className="mono inline-flex min-h-[40px] items-center rounded border border-gray-300 px-3 text-[12px]">
            Importer un relevé
          </Link>
        </div>
        <nav aria-label="Mois" className="mono flex items-center gap-1 text-[13px]">
          <Link href={link({ mois: shiftMonth(month, -1) })} className="grid min-h-[44px] min-w-[44px] place-items-center rounded border border-[#232326]">
            ←
          </Link>
          <span className="min-w-[9.5rem] text-center capitalize">{formatMonthLabel(month)}</span>
          <Link
            href={link({ mois: shiftMonth(month, 1) })}
            aria-disabled={month >= currentMonth}
            className={
              "grid min-h-[44px] min-w-[44px] place-items-center rounded border border-[#232326] " +
              (month >= currentMonth ? "pointer-events-none opacity-30" : "")
            }
          >
            →
          </Link>
        </nav>
      </header>

      {lowAlerts.length > 0 && (
        <p role="alert" className="mono rounded border border-[#4a3608] bg-[#1a1408] px-4 py-3 text-[12px] text-[#ffb020]">
          ! {lowAlerts.map((a) => a.name + " sous " + formatEuros(a.lowBalanceAlertCents!)).join(" · ")}
        </p>
      )}

      <section
        aria-label="Indicateurs"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#232326] bg-[#232326] md:grid-cols-3 xl:grid-cols-6"
      >
        <Tile label="Cash total" value={formatEuros(cash.total)} tone={cash.total < 0 ? "down" : undefined} big />
        <Tile label="Perso" value={formatEuros(cash.personal)} />
        <Tile label="HANUP" value={formatEuros(cash.hanup)} note={"net du mois " + formatEuros(hanupTotals.net)} />
        <Tile label="Entrées" value={formatEuros(totals.income)} tone="up" note={vs(totals.income - previous.income)} />
        <Tile label="Sorties" value={formatEuros(totals.expense)} note={vs(totals.expense - previous.expense)} />
        <Tile label="Net du mois" value={formatEuros(totals.net)} tone={totals.net >= 0 ? "up" : "down"} />
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="panel space-y-3 p-4 lg:col-span-5">
          <h2 className="label">Comptes</h2>
          <AccountList workspaceId={ctx.workspace.id} userId={ctx.user.id} accounts={accountsWithBalance} />
        </section>

        <section className="panel space-y-3 p-4 lg:col-span-4">
          <h2 className="label">Nouvelle opération</h2>
          <TransactionForm
            workspaceId={ctx.workspace.id}
            userId={ctx.user.id}
            accounts={activeAccounts}
            categories={categories.filter((c) => c.direction !== "income")}
            sources={sources.filter((s) => s.status !== "archived")}
          />
        </section>

        <section className="panel space-y-3 p-4 lg:col-span-3">
          <h2 className="label">Dépenses par catégorie</h2>
          {byCategory.length === 0 ? (
            <p className="mono text-[12px] text-[#8f8f89]">Aucune dépense ce mois-ci.</p>
          ) : (
            <ul className="space-y-3">
              {byCategory.map((row) => (
                <li key={row.categoryId ?? "none"} className="space-y-1">
                  <div className="flex justify-between gap-2 text-[13px]">
                    <span className={row.categoryId ? "" : "text-[#ffb020]"}>
                      {row.categoryId ? categoryName.get(row.categoryId) ?? "Catégorie supprimée" : "À classer"}
                    </span>
                    <span className="mono">{formatEuros(row.cents)}</span>
                  </div>
                  <div className="h-1 rounded-sm bg-[#232326]">
                    <div className="h-1 rounded-sm bg-[#e8e8e3]" style={{ width: Math.round((row.cents / maxCategory) * 100) + "%" }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="label">
            Opérations · <span className="capitalize">{formatMonthLabel(month)}</span>
            {toClassify > 0 && <span className="text-[#ffb020]"> · {toClassify} à classer</span>}
          </h2>
          <div className="mono flex flex-wrap gap-1 text-[11px]">
            <Link
              href={link({ compte: "" })}
              className={"rounded border px-2 py-1 " + (!compte ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#8f8f89]")}
            >
              Tous
            </Link>
            {accounts
              .filter((a) => a.status !== "planned")
              .map((a) => (
                <Link
                  key={a.id}
                  href={link({ compte: a.id })}
                  className={"rounded border px-2 py-1 " + (compte === a.id ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#8f8f89]")}
                >
                  {a.name}
                </Link>
              ))}
          </div>
        </div>
        {monthRows.length === 0 ? (
          <p className="mono mt-3 text-[12px] text-[#8f8f89]">
            Aucune opération ce mois-ci. Ajoute-en une, ou importe ton relevé (étape suivante).
          </p>
        ) : (
          <ul className="mt-2">
            {monthRows.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                accountName={accountName.get(tx.accountId) ?? "Compte"}
                categories={categories.filter((c) => c.direction !== "income")}
                sources={sources}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function vs(delta: number) {
  if (delta === 0) return "= mois précédent";
  return (delta > 0 ? "+" : "−") + formatEuros(Math.abs(delta)) + " vs mois préc.";
}

function Tile({
  label,
  value,
  tone,
  note,
  big,
}: {
  label: string;
  value: string;
  tone?: "up" | "down";
  note?: string;
  big?: boolean;
}) {
  return (
    <div className="bg-[#111113] p-4">
      <div className="label">{label}</div>
      <div
        className={
          "mono mt-2 " + (big ? "text-2xl" : "text-xl") + (tone === "up" ? " text-[#00d678]" : tone === "down" ? " text-[#ff5a5f]" : "")
        }
      >
        {value}
      </div>
      {note && <div className="mono mt-1 text-[11px] text-[#8f8f89]">{note}</div>}
    </div>
  );
}
