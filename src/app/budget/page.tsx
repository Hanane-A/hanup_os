import MigrationNotice from "@/components/MigrationNotice";
import BudgetEditor from "@/components/budget/BudgetEditor";
import RecurringManager from "@/components/budget/RecurringManager";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatEuros } from "@/lib/format";
import {
  budgetStatus,
  detectRecurring,
  forecast,
  monthlyEquivalent,
  nextMonthlyDate,
  type RecurringItem,
} from "@/lib/finance/forecast";
import { cashPosition, expensesByCategory } from "@/lib/finance/money";
import { loadFinance } from "@/lib/finance/load";
import { addDays } from "@/lib/planning/recurrence";
import { getAppContext } from "@/lib/workspace";

const HORIZON = 90;

export default async function BudgetPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const finance = await loadFinance(ctx);
  if (!finance.ready) {
    return (
      <div className="space-y-4">
        <h1>Budget et prévision</h1>
        <MigrationNotice />
      </div>
    );
  }
  const { supabase, user, workspace } = ctx;
  const today = dayKey(currentTimeMs(), workspace.timezone);
  const month = today.slice(0, 7);
  const dayOfMonth = Number(today.slice(8, 10));

  const [recurringRes, budgetsRes] = await Promise.all([
    supabase
      .from("recurring_items")
      .select("id, label, amount_cents, frequency, next_date, active, account_id, category_id, income_source_id")
      .eq("user_id", user.id)
      .order("next_date"),
    supabase.from("budgets").select("category_id, monthly_limit_cents").eq("user_id", user.id),
  ]);

  const items = (recurringRes.data ?? []).map((r) => ({
    id: r.id as string,
    label: r.label as string,
    amountCents: Number(r.amount_cents),
    frequency: r.frequency as string,
    nextDate: r.next_date as string,
    active: r.active as boolean,
    accountId: r.account_id as string | null,
    categoryId: r.category_id as string | null,
    incomeSourceId: r.income_source_id as string | null,
  }));
  const recurring: RecurringItem[] = items;

  const cash = cashPosition(finance.accounts, finance.transactions);
  const f = forecast(cash.total, recurring, today, HORIZON);
  const netMonthly = recurring.reduce((sum, item) => sum + monthlyEquivalent(item), 0);

  // Récurrences détectées sur les 4 derniers mois, hors celles déjà suivies.
  const since = addDays(today, -120);
  const suggestions = detectRecurring(
    finance.transactions.filter((tx) => tx.occurredOn >= since),
    items.map((i) => i.label)
  ).map((s) => ({ ...s, nextDate: nextMonthlyDate(s.dayOfMonth, today) }));

  const expenseCategories = finance.categories.filter((c) => c.direction !== "income");
  const limits = new Map((budgetsRes.data ?? []).map((b) => [b.category_id as string, Number(b.monthly_limit_cents)]));
  const lines = budgetStatus(
    [...limits.entries()].map(([categoryId, limitCents]) => ({ categoryId, limitCents })),
    finance.transactions,
    month,
    dayOfMonth
  );
  const lineByCategory = new Map(lines.map((l) => [l.categoryId, l]));
  const spentByCategory = new Map(expensesByCategory(finance.transactions, month).map((r) => [r.categoryId, r.cents]));
  const orderedCategories = [...expenseCategories].sort((a, b) => {
    const rank = (id: string) => {
      const line = lineByCategory.get(id);
      if (line) return line.status === "over" ? 0 : line.status === "warn" ? 1 : 2;
      return spentByCategory.has(id) ? 3 : 4;
    };
    return rank(a.id) - rank(b.id) || (spentByCategory.get(b.id) ?? 0) - (spentByCategory.get(a.id) ?? 0);
  });
  const totalLimit = lines.reduce((s, l) => s + l.limitCents, 0);
  const totalSpentBudgeted = lines.reduce((s, l) => s + l.spentCents, 0);

  // Courbe de prévision
  const W = 900;
  const H = 220;
  const PAD = 28;
  const values = f.points.map((p) => p.balance);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const x = (i: number) => PAD + (i / HORIZON) * (W - PAD * 2);
  const y = (v: number) => PAD + ((max - v) / span) * (H - PAD * 2);
  const path = f.points.map((p, i) => (i === 0 ? "M" : "L") + x(i).toFixed(1) + " " + y(p.balance).toFixed(1)).join(" ");
  const lowIndex = f.points.findIndex((p) => p.day === f.low.day);
  const goesNegative = f.low.balance < 0;
  const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7);

  const accounts = finance.accounts.filter((a) => a.status === "active").map((a) => ({ id: a.id, name: a.name }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header>
        <h1>Budget et prévision</h1>
      </header>

      {goesNegative && (
        <p role="alert" className="mono rounded border border-[#4a1c1e] bg-[#1a0d0e] px-4 py-3 text-[12px] text-[#ff5a5f]">
          ! Ton solde prévu passe sous zéro le {shortDate(f.low.day)} ({formatEuros(f.low.balance)}). Décale une dépense ou prévois une entrée avant.
        </p>
      )}

      <section
        aria-label="Prévision"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#232326] bg-[#232326] md:grid-cols-3 xl:grid-cols-6"
      >
        <Tile label="Cash aujourd'hui" value={formatEuros(cash.total)} />
        <Tile label="Dans 30 jours" value={formatEuros(f.at30)} tone={f.at30 < 0 ? "down" : f.at30 >= cash.total ? "up" : undefined} />
        <Tile label="Dans 60 jours" value={formatEuros(f.at60)} tone={f.at60 < 0 ? "down" : f.at60 >= cash.total ? "up" : undefined} />
        <Tile label="Dans 90 jours" value={formatEuros(f.at90)} tone={f.at90 < 0 ? "down" : f.at90 >= cash.total ? "up" : undefined} />
        <Tile label="Point bas" value={formatEuros(f.low.balance)} tone={goesNegative ? "down" : undefined} note={"le " + shortDate(f.low.day)} />
        <Tile label="Récurrent net" value={(netMonthly >= 0 ? "+" : "−") + formatEuros(Math.abs(netMonthly))} tone={netMonthly >= 0 ? "up" : "down"} note="par mois" />
      </section>

      <section className="panel p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="label">Solde prévu · {HORIZON} jours</h2>
          <p className="mono text-[11px] text-[#8f8f89]">Seules les récurrences suivies ci-dessous sont projetées. Les dépenses ponctuelles ne le sont pas.</p>
        </div>
        <svg viewBox={"0 0 " + W + " " + H} className="mt-3 h-[220px] w-full" role="img" aria-label={"Solde prévu sur " + HORIZON + " jours, point bas " + formatEuros(f.low.balance)}>
          {min < 0 && <rect x={PAD} y={y(0)} width={W - PAD * 2} height={H - PAD - y(0)} fill="#ff5a5f" fillOpacity="0.06" />}
          <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke="#3a3a3f" strokeDasharray="4 4" />
          {[30, 60, 90].map((d) => (
            <g key={d}>
              <line x1={x(d)} x2={x(d)} y1={PAD} y2={H - PAD} stroke="#1c1c1f" />
              <text x={x(d)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8f8f89" fontFamily="var(--font-mono)">
                J+{d}
              </text>
            </g>
          ))}
          <text x={PAD} y={H - 8} fontSize="11" fill="#8f8f89" fontFamily="var(--font-mono)">
            aujourd&apos;hui
          </text>
          <path d={path} fill="none" stroke={goesNegative ? "#ff5a5f" : "#00d678"} strokeWidth="2" />
          <circle cx={x(lowIndex)} cy={y(f.low.balance)} r="4" fill={goesNegative ? "#ff5a5f" : "#e8e8e3"} />
          <text
            x={Math.min(x(lowIndex) + 8, W - PAD - 120)}
            y={Math.max(y(f.low.balance) - 8, PAD + 10)}
            fontSize="11"
            fill="#b5b5ae"
            fontFamily="var(--font-mono)"
          >
            point bas {shortDate(f.low.day)}
          </text>
        </svg>
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="panel space-y-3 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="label">Budgets · ce mois</h2>
            {totalLimit > 0 && (
              <span className="mono text-[12px] text-[#b5b5ae]">
                {formatEuros(totalSpentBudgeted)} / {formatEuros(totalLimit)}
              </span>
            )}
          </div>
          <ul className="space-y-3">
            {orderedCategories.map((category) => {
              const line = lineByCategory.get(category.id);
              const spent = spentByCategory.get(category.id) ?? 0;
              const color = !line ? "#3a3a3f" : line.status === "over" ? "#ff5a5f" : line.status === "warn" ? "#ffb020" : "#00d678";
              const pct = line ? Math.min(100, Math.round((spent / line.limitCents) * 100)) : 0;
              return (
                <li key={category.id} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span>{category.name}</span>
                    <span className="flex items-center gap-3">
                      <span className="mono">
                        {formatEuros(spent)}
                        {line && <span className="text-[#8f8f89]"> / {formatEuros(line.limitCents)}</span>}
                      </span>
                      <BudgetEditor workspaceId={workspace.id} userId={user.id} categoryId={category.id} limitCents={line?.limitCents ?? null} />
                    </span>
                  </div>
                  {line && (
                    <>
                      <div className="h-1.5 rounded-sm bg-[#232326]">
                        <div className="h-1.5 rounded-sm" style={{ width: pct + "%", background: color }} />
                      </div>
                      <p className="mono text-[11px]" style={{ color: line.status === "ok" ? "#8f8f89" : color }}>
                        {line.status === "over"
                          ? "Dépassé de " + formatEuros(line.spentCents - line.limitCents)
                          : line.projectedCents > line.limitCents
                            ? "À ce rythme : " + formatEuros(line.projectedCents) + " en fin de mois"
                            : "Reste " + formatEuros(line.limitCents - line.spentCents)}
                      </p>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="panel space-y-3 p-4 lg:col-span-5">
          <h2 className="label">Récurrences suivies</h2>
          <RecurringManager
            workspaceId={workspace.id}
            userId={user.id}
            items={items}
            suggestions={suggestions}
            accounts={accounts}
            categories={expenseCategories.map((c) => ({ id: c.id, name: c.name }))}
            sources={finance.sources.filter((s) => s.status !== "archived").map((s) => ({ id: s.id, name: s.name }))}
          />
          {f.upcoming.length > 0 && (
            <div className="space-y-1 border-t border-[#1c1c1f] pt-3">
              <p className="label">30 prochains jours</p>
              <ul className="mono space-y-1 text-[12px]">
                {f.upcoming
                  .filter((u) => u.day <= addDays(today, 30))
                  .map((u, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="text-[#8f8f89]">{shortDate(u.day)}</span>
                      <span className="min-w-0 flex-1 truncate">{u.label}</span>
                      <span className={u.amountCents > 0 ? "text-[#00d678]" : ""}>
                        {u.amountCents > 0 ? "+" : "−"}
                        {formatEuros(Math.abs(u.amountCents))}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Tile({ label, value, tone, note }: { label: string; value: string; tone?: "up" | "down"; note?: string }) {
  return (
    <div className="bg-[#111113] p-4">
      <div className="label">{label}</div>
      <div className={"mono mt-2 text-xl " + (tone === "up" ? "text-[#00d678]" : tone === "down" ? "text-[#ff5a5f]" : "")}>{value}</div>
      {note && <div className="mono mt-1 text-[11px] text-[#8f8f89]">{note}</div>}
    </div>
  );
}
