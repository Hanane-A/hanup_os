import MigrationNotice from "@/components/MigrationNotice";
import ExperimentActions from "@/components/strategies/ExperimentActions";
import ExperimentForm from "@/components/strategies/ExperimentForm";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatHours } from "@/lib/format";
import { loadExperiments, loadMetricData } from "@/lib/strategy/load";
import { computeMetric, evaluate, formatMetricValue, metricLabel, successRate, type ExperimentState } from "@/lib/strategy/metrics";
import { getAppContext } from "@/lib/workspace";

const STATE_LABEL: Record<ExperimentState, { text: string; className: string }> = {
  reached: { text: "OBJECTIF ATTEINT", className: "bg-[#00d678] text-[#04140b]" },
  on_track: { text: "EN BONNE VOIE", className: "border border-[#0f3d27] text-[#00d678]" },
  behind: { text: "EN RETARD", className: "border border-[#4a1c1e] text-[#ff5a5f]" },
  due: { text: "VERDICT ATTENDU", className: "bg-[#ffb020] text-[#1a1408]" },
  upcoming: { text: "À VENIR", className: "border border-[#2c2c30] text-[#8f8f89]" },
};

const VERDICT_LABEL: Record<string, { text: string; className: string }> = {
  continue: { text: "Continuer", className: "text-[#00d678]" },
  adjust: { text: "Ajuster", className: "text-[#ffb020]" },
  stop: { text: "Arrêter", className: "text-[#ff5a5f]" },
};

const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7);

export default async function StrategiesPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { experiments, checkins, ready } = await loadExperiments(ctx);
  if (!ready) {
    return (
      <div className="space-y-4">
        <h1>Stratégies</h1>
        <MigrationNotice />
      </div>
    );
  }
  const { supabase, user, workspace } = ctx;
  const today = dayKey(currentTimeMs(), workspace.timezone);
  const active = experiments.filter((e) => e.status === "active");
  const closed = experiments.filter((e) => e.status === "closed");

  const [productsRes, sourcesRes] = await Promise.all([
    supabase.from("products").select("id, name").eq("status", "active").order("name"),
    supabase.from("income_sources").select("id, name").eq("user_id", user.id).neq("status", "archived").order("sort_order"),
  ]);
  const products = productsRes.data ?? [];
  const productName = new Map(products.map((p) => [p.id as string, p.name as string]));
  const sources = sourcesRes.error ? [] : sourcesRes.data ?? [];

  const from = active.reduce((min, e) => (e.startDate < min ? e.startDate : min), today);
  const data = active.length ? await loadMetricData(ctx, from, today) : null;

  const cards = active.map((e) => {
    const end = e.endDate < today ? e.endDate : today;
    const manual = (checkins.get(e.id) ?? [])
      .filter((c) => c.value !== null)
      .map((c) => ({ day: c.day, value: c.value as number }));
    const value = data ? computeMetric(e.metricKey, e.metricFilter, e.startDate, end, data, manual) : 0;
    const evaluation = evaluate(value, e.targetValue, e.startDate, e.endDate, today);
    const spentMinutes =
      data && e.productId ? computeMetric("focus_minutes", { productId: e.productId }, e.startDate, end, data) : null;
    return { e, value, evaluation, spentMinutes, notes: (checkins.get(e.id) ?? []).filter((c) => c.note).slice(-2) };
  });
  const dueCount = cards.filter((c) => c.evaluation.state === "due").length;
  const rate = successRate(closed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>Stratégies</h1>
        <ExperimentForm
          workspaceId={workspace.id}
          userId={user.id}
          products={products.map((p) => ({ id: p.id, name: p.name }))}
          sources={sources.map((s) => ({ id: s.id, name: s.name }))}
          activeCount={active.length}
        />
      </header>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#232326] bg-[#232326] md:grid-cols-4">
        <Tile label="Actives" value={active.length + " / 3"} />
        <Tile label="Verdicts attendus" value={String(dueCount)} tone={dueCount > 0 ? "warn" : undefined} />
        <Tile label="Clôturées" value={String(closed.length)} />
        <Tile
          label="Taux de réussite"
          value={rate === null ? "—" : Math.round(rate * 100) + " %"}
          tone={rate !== null && rate >= 0.5 ? "up" : undefined}
          note="verdicts « continuer »"
        />
      </section>

      {active.length === 0 ? (
        <section className="panel space-y-2 p-5">
          <p className="text-sm">Aucune expérience en cours.</p>
          <p className="mono text-[12px] text-[#8f8f89]">
            Une expérience = une démarche testée avec un seuil de réussite et une date de verdict. Exemple : « Démarcher les salons en
            personne pour Desk : au moins 3 essais en 14 jours ». Trois au maximum en même temps, pour savoir ce qui a vraiment marché.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {cards.map(({ e, value, evaluation, spentMinutes, notes }) => {
            const state = STATE_LABEL[evaluation.state];
            const pct = Math.min(100, Math.round(evaluation.progress * 100));
            const barColor =
              evaluation.state === "reached" || evaluation.state === "on_track"
                ? "#00d678"
                : evaluation.state === "due"
                  ? "#ffb020"
                  : "#ff5a5f";
            return (
              <article key={e.id} className={"panel space-y-3 p-4 " + (evaluation.state === "due" ? "!border-[#4a3608]" : "")}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[15px] font-medium leading-snug">{e.title}</h2>
                  <span className={"mono shrink-0 rounded px-2 py-0.5 text-[10px] font-bold " + state.className}>{state.text}</span>
                </div>
                <p className="text-[13px] text-[#b5b5ae]">{e.hypothesis}</p>
                {e.actionPlan && <p className="mono text-[11px] text-[#8f8f89]">Action : {e.actionPlan}</p>}

                <div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="mono text-3xl">{formatMetricValue(e.metricKey, value)}</span>
                    <span className="mono pb-1 text-[12px] text-[#8f8f89]">/ {formatMetricValue(e.metricKey, e.targetValue)}</span>
                  </div>
                  <p className="mono text-[11px] text-[#8f8f89]">
                    {e.metricLabel ?? metricLabel(e.metricKey)}
                    {e.productId && productName.get(e.productId) ? " · " + productName.get(e.productId) : ""}
                  </p>
                  <div className="relative mt-2 h-2 rounded-sm bg-[#232326]">
                    <div className="h-2 rounded-sm" style={{ width: pct + "%", background: barColor }} />
                    <div
                      className="absolute -top-1 h-4 w-px bg-[#e8e8e3]"
                      style={{ left: Math.min(100, Math.round(evaluation.elapsed * 100)) + "%" }}
                      title="Temps écoulé"
                    />
                  </div>
                  <p className="mono mt-1 flex justify-between text-[11px] text-[#8f8f89]">
                    <span>
                      {shortDate(e.startDate)} → {shortDate(e.endDate)}
                    </span>
                    <span>
                      {evaluation.state === "due"
                        ? "terminée depuis " + -evaluation.daysLeft + " j"
                        : evaluation.daysLeft === 0
                          ? "verdict aujourd'hui"
                          : "J−" + evaluation.daysLeft}
                    </span>
                  </p>
                </div>

                {(e.budgetMinutes || spentMinutes) && (
                  <p className="mono text-[11px] text-[#8f8f89]">
                    Temps investi : {spentMinutes !== null ? formatHours(spentMinutes) : "—"}
                    {e.budgetMinutes ? " / " + formatHours(e.budgetMinutes) : ""}
                    {e.budgetMinutes && spentMinutes !== null && spentMinutes > e.budgetMinutes ? (
                      <span className="text-[#ff5a5f]"> · budget dépassé</span>
                    ) : null}
                  </p>
                )}
                {notes.length > 0 && (
                  <ul className="mono space-y-1 border-t border-[#1c1c1f] pt-2 text-[11px] text-[#b5b5ae]">
                    {notes.map((n, i) => (
                      <li key={i}>
                        <span className="text-[#8f8f89]">{shortDate(n.day)}</span> · {n.note}
                      </li>
                    ))}
                  </ul>
                )}

                <ExperimentActions
                  workspaceId={workspace.id}
                  userId={user.id}
                  experiment={{ id: e.id, title: e.title, metricKey: e.metricKey }}
                  currentValue={value}
                  suggestion={evaluation.suggestion}
                  due={evaluation.state === "due"}
                  subject={e.productId ? productName.get(e.productId) ?? "Stratégie" : "Stratégie"}
                />
              </article>
            );
          })}
        </div>
      )}

      <section className="panel overflow-x-auto p-4">
        <h2 className="label mb-3">Bibliothèque · ce qui a marché, ce qui n&apos;a pas marché</h2>
        {closed.length === 0 ? (
          <p className="mono text-[12px] text-[#8f8f89]">Les expériences tranchées s&apos;ajoutent ici, avec leur résultat et la raison du verdict.</p>
        ) : (
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="text-left">
                <th className="label pb-2 font-normal">Expérience</th>
                <th className="label pb-2 text-right font-normal">Résultat</th>
                <th className="label pb-2 pl-4 font-normal">Verdict</th>
                <th className="label pb-2 pl-4 font-normal">Pourquoi</th>
                <th className="label pb-2 text-right font-normal">Clôturée</th>
              </tr>
            </thead>
            <tbody>
              {closed.map((e) => {
                const v = VERDICT_LABEL[e.verdict ?? ""] ?? { text: e.verdict ?? "—", className: "" };
                const reached = e.finalValue !== null && e.finalValue >= e.targetValue;
                return (
                  <tr key={e.id} className="border-t border-[#17171a] align-top">
                    <td className="py-2.5">
                      {e.title}
                      <span className="mono block text-[11px] text-[#8f8f89]">{e.metricLabel ?? metricLabel(e.metricKey)}</span>
                    </td>
                    <td className={"mono py-2.5 text-right " + (reached ? "text-[#00d678]" : "")}>
                      {e.finalValue === null ? "—" : formatMetricValue(e.metricKey, e.finalValue)} / {formatMetricValue(e.metricKey, e.targetValue)}
                    </td>
                    <td className={"mono py-2.5 pl-4 " + v.className}>{v.text}</td>
                    <td className="py-2.5 pl-4 text-[#b5b5ae]">{e.verdictReason}</td>
                    <td className="mono py-2.5 text-right text-[12px] text-[#8f8f89]">
                      {e.closedAt ? shortDate(dayKey(new Date(e.closedAt).getTime(), workspace.timezone)) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value, tone, note }: { label: string; value: string; tone?: "up" | "warn"; note?: string }) {
  return (
    <div className="bg-[#111113] p-4">
      <div className="label">{label}</div>
      <div className={"mono mt-2 text-xl " + (tone === "up" ? "text-[#00d678]" : tone === "warn" ? "text-[#ffb020]" : "")}>{value}</div>
      {note && <div className="mono mt-1 text-[11px] text-[#8f8f89]">{note}</div>}
    </div>
  );
}
