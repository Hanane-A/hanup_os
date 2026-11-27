import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatEuros, formatHours } from "@/lib/format";
import { formatMonthLabel, shiftMonth } from "@/lib/finance/money";
import { loadFinance } from "@/lib/finance/load";
import { revenueReport, shiftMinutes } from "@/lib/finance/revenue";
import { addDays } from "@/lib/planning/recurrence";
import { getAppContext } from "@/lib/workspace";

const DEPENDENCE_ALERT = 0.6;

export default async function RevenusPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { mois } = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const finance = await loadFinance(ctx);
  if (!finance.ready) {
    return (
      <div className="space-y-4">
        <h1>Revenus</h1>
        <MigrationNotice />
      </div>
    );
  }
  const tz = workspace.timezone;
  const today = dayKey(currentTimeMs(), tz);
  const currentMonth = today.slice(0, 7);
  const month = mois && /^\d{4}-\d{2}$/.test(mois) && mois <= currentMonth ? mois : currentMonth;
  const monthStart = month + "-01";
  const monthEnd = addDays(shiftMonth(month, 1) + "-01", -1);
  const upTo = month === currentMonth ? today : monthEnd;
  const sinceIso = new Date(Date.parse(monthStart + "T00:00:00Z") - 86400000).toISOString();
  const untilIso = new Date(Date.parse(monthEnd + "T00:00:00Z") + 2 * 86400000).toISOString();

  // Heures : créneaux de travail, événements de travail, focus par produit.
  const [rulesRes, eventsRes, sessionsRes, tasksRes] = await Promise.all([
    supabase
      .from("availability_rules")
      .select("weekday, start_time, end_time, valid_from, valid_until")
      .eq("user_id", user.id)
      .eq("rule_type", "work"),
    supabase
      .from("calendar_events")
      .select("start_at, end_at")
      .eq("user_id", user.id)
      .eq("event_type", "work")
      .eq("status", "confirmed")
      .gte("start_at", sinceIso)
      .lt("start_at", untilIso),
    supabase
      .from("focus_sessions")
      .select("task_id, started_at, ended_at")
      .eq("user_id", user.id)
      .not("ended_at", "is", null)
      .gte("started_at", sinceIso)
      .lt("started_at", untilIso),
    supabase.from("tasks").select("id, product_id").eq("owner_user_id", user.id).not("product_id", "is", null),
  ]);

  const eventMinutesByDay = new Map<string, number>();
  for (const event of eventsRes.data ?? []) {
    const start = new Date(event.start_at).getTime();
    const day = dayKey(start, tz);
    if (day < monthStart || day > upTo) continue;
    const minutes = Math.round((new Date(event.end_at).getTime() - start) / 60000);
    eventMinutesByDay.set(day, (eventMinutesByDay.get(day) ?? 0) + minutes);
  }
  const shift = shiftMinutes(
    month,
    upTo,
    (rulesRes.data ?? []).map((r) => ({
      weekday: r.weekday,
      startTime: r.start_time,
      endTime: r.end_time,
      validFrom: r.valid_from,
      validUntil: r.valid_until,
    })),
    eventMinutesByDay
  );

  const productOfTask = new Map((tasksRes.data ?? []).map((t) => [t.id as string, t.product_id as string]));
  const productMinutes = new Map<string, number>();
  for (const session of sessionsRes.data ?? []) {
    const start = new Date(session.started_at).getTime();
    const day = dayKey(start, tz);
    if (day < monthStart || day > monthEnd || !session.task_id || !session.ended_at) continue;
    const product = productOfTask.get(session.task_id);
    if (!product) continue;
    productMinutes.set(product, (productMinutes.get(product) ?? 0) + Math.round((new Date(session.ended_at).getTime() - start) / 60000));
  }

  const report = revenueReport({
    transactions: finance.transactions,
    sources: finance.sources,
    month,
    shiftMinutesInMonth: shift,
    productMinutesInMonth: productMinutes,
  });
  const previousActivity = report.activityHistory[4];
  const maxHistory = Math.max(1, ...report.rows.flatMap((r) => r.history));
  const visibleRows = report.rows.filter((r) => r.status !== "sleeping" || r.history.some((v) => v > 0));
  const sleeping = report.rows.filter((r) => !visibleRows.includes(r));
  const monthShort = (m: string) =>
    new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "short" }).format(new Date(m + "-01T00:00:00Z"));

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>Revenus</h1>
        <nav aria-label="Mois" className="mono flex items-center gap-1 text-[13px]">
          <Link href={"/revenus?mois=" + shiftMonth(month, -1)} className="grid min-h-[44px] min-w-[44px] place-items-center rounded border border-[#232326]">
            ←
          </Link>
          <span className="min-w-[9.5rem] text-center capitalize">{formatMonthLabel(month)}</span>
          <Link
            href={"/revenus" + (shiftMonth(month, 1) < currentMonth ? "?mois=" + shiftMonth(month, 1) : "")}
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

      <section
        aria-label="Indicateurs"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#232326] bg-[#232326] md:grid-cols-3 xl:grid-cols-5"
      >
        <Tile
          label="Revenus d'activité"
          value={formatEuros(report.activityTotal)}
          tone="up"
          note={delta(report.activityTotal - previousActivity)}
          big
        />
        <Tile label="Aides" value={formatEuros(report.aidTotal)} note="APL · hors activité" />
        <Tile
          label="Job : € / heure"
          value={report.jobPerHour ? formatEuros(report.jobPerHour) : "—"}
          note={shift > 0 ? formatHours(shift) + " de shift" + (month === currentMonth ? " à ce jour" : "") : "aucun créneau Restaurant"}
        />
        <Tile
          label="Dépendance"
          value={report.dependence ? Math.round(report.dependence.share * 100) + " %" : "—"}
          tone={report.dependence && report.dependence.share > DEPENDENCE_ALERT ? "warn" : undefined}
          note={report.dependence ? report.dependence.name : "aucun revenu d'activité"}
        />
        <Tile
          label="À classer"
          value={formatEuros(report.unclassified)}
          tone={report.unclassified > 0 ? "warn" : undefined}
          note={report.unclassified > 0 ? "entrées sans source" : "tout est classé"}
        />
      </section>

      {report.dependence && report.dependence.share > DEPENDENCE_ALERT && (
        <p className="mono rounded border border-[#4a3608] bg-[#1a1408] px-4 py-3 text-[12px] text-[#ffb020]">
          ! {Math.round(report.dependence.share * 100)} % de tes revenus d&apos;activité viennent de « {report.dependence.name} ». Si
          cette source s&apos;arrête, tu perds l&apos;essentiel. Objectif : faire monter une deuxième source.
        </p>
      )}

      <section className="panel overflow-x-auto p-4">
        <h2 className="label mb-3">Par source · <span className="capitalize">{formatMonthLabel(month)}</span></h2>
        <table className="mono w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-left">
              <th className="label pb-2 font-normal">Source</th>
              <th className="label pb-2 text-right font-normal">Mois</th>
              <th className="label pb-2 text-right font-normal">Δ M−1</th>
              <th className="label pb-2 text-right font-normal">Part</th>
              <th className="label pb-2 text-right font-normal">Heures</th>
              <th className="label pb-2 text-right font-normal">€ / h</th>
              <th className="label pb-2 pl-6 font-normal">6 mois</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const d = row.cents - row.previousCents;
              return (
                <tr key={row.id ?? "none"} className="border-t border-[#17171a]">
                  <td className="py-2.5">
                    {row.name}
                    {!row.countsAsActivity && <span className="ml-2 text-[11px] text-[#8f8f89]">aide</span>}
                  </td>
                  <td className={"py-2.5 text-right " + (row.cents > 0 ? "" : "text-[#55554f]")}>{formatEuros(row.cents)}</td>
                  <td className={"py-2.5 text-right " + (d > 0 ? "text-[#00d678]" : d < 0 ? "text-[#ff5a5f]" : "text-[#55554f]")}>
                    {d === 0 ? "—" : (d > 0 ? "+" : "−") + formatEuros(Math.abs(d))}
                  </td>
                  <td className="py-2.5 text-right text-[#b5b5ae]">{row.share === null ? "—" : Math.round(row.share * 100) + " %"}</td>
                  <td className="py-2.5 text-right text-[#8f8f89]">{row.minutes === null ? "—" : formatHours(row.minutes)}</td>
                  <td className="py-2.5 text-right">{row.centsPerHour === null ? "—" : formatEuros(row.centsPerHour)}</td>
                  <td className="py-2.5 pl-6">
                    <div className="flex h-6 items-end gap-1" aria-label={"Historique 6 mois de " + row.name}>
                      {row.history.map((value, i) => (
                        <div
                          key={i}
                          title={monthShort(report.months[i]) + " : " + formatEuros(value)}
                          className={"w-3 rounded-sm " + (i === 5 ? "bg-[#00d678]" : "bg-[#3a3a3f]")}
                          style={{ height: value > 0 ? Math.max(8, Math.round((value / maxHistory) * 100)) + "%" : "2px" }}
                        />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sleeping.length > 0 && (
          <p className="mono mt-3 text-[11px] text-[#55554f]">En sommeil, sans revenu : {sleeping.map((s) => s.name).join(", ")}.</p>
        )}
        <p className="mono mt-3 text-[11px] text-[#8f8f89]">
          € / h du job : heures de tes créneaux Restaurant et événements de travail. € / h HANUP : temps de focus sur les tâches du produit.
          Les entrées à classer se rangent dans le <Link href={"/tresor?mois=" + month} className="underline">Trésor</Link>.
        </p>
      </section>

      <section className="panel p-4">
        <h2 className="label mb-3">Revenus d&apos;activité · 6 mois</h2>
        <div className="grid grid-cols-6 items-end gap-3">
          {report.activityHistory.map((value, i) => {
            const max = Math.max(1, ...report.activityHistory);
            return (
              <div key={report.months[i]} className="flex flex-col items-center gap-2">
                <span className="mono text-[11px] text-[#b5b5ae]">{value > 0 ? Math.round(value / 100) + " €" : "—"}</span>
                <div className="flex h-32 w-full items-end">
                  <div
                    className={"w-full rounded-sm " + (i === 5 ? "bg-[#00d678]" : "bg-[#3a3a3f]")}
                    style={{ height: value > 0 ? Math.max(4, Math.round((value / max) * 100)) + "%" : "2px" }}
                  />
                </div>
                <span className="mono text-[11px] capitalize text-[#8f8f89]">{monthShort(report.months[i])}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function delta(value: number) {
  if (value === 0) return "= mois précédent";
  return (value > 0 ? "▲ +" : "▼ −") + formatEuros(Math.abs(value)) + " vs M−1";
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
  tone?: "up" | "down" | "warn";
  note?: string;
  big?: boolean;
}) {
  const color = tone === "up" ? " text-[#00d678]" : tone === "down" ? " text-[#ff5a5f]" : tone === "warn" ? " text-[#ffb020]" : "";
  return (
    <div className="bg-[#111113] p-4">
      <div className="label">{label}</div>
      <div className={"mono mt-2 " + (big ? "text-2xl" : "text-xl") + color}>{value}</div>
      {note && <div className="mono mt-1 text-[11px] text-[#8f8f89]">{note}</div>}
    </div>
  );
}
