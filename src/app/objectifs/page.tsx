import ObjectiveActions from "@/components/objectifs/ObjectiveActions";
import ObjectiveForm from "@/components/objectifs/ObjectiveForm";
import MigrationNotice from "@/components/MigrationNotice";
import { currentTimeMs } from "@/lib/clock";
import { horizonLabel } from "@/lib/crm";
import { dayKey } from "@/lib/format";
import { loadMetricData } from "@/lib/strategy/load";
import { computeMetric, formatMetricValue, objectiveWindow } from "@/lib/strategy/metrics";
import { isMissingColumn, isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7);

export default async function ObjectifsPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const today = dayKey(currentTimeMs(), workspace.timezone);
  const columns =
    "id, title, horizon, metric_name, target_value, current_value, unit, status, period_start, period_end, owner_user_id, created_at";
  let objectivesRes = await supabase
    .from("objectives")
    .select(columns + ", metric_key, metric_filter")
    .order("created_at", { ascending: false });
  if (isMissingColumn(objectivesRes.error)) {
    objectivesRes = await supabase.from("objectives").select(columns).order("created_at", { ascending: false });
  }
  const [productsRes, sourcesRes] = await Promise.all([
    supabase.from("products").select("id, name").eq("status", "active").order("name"),
    supabase.from("income_sources").select("id, name").eq("user_id", user.id).neq("status", "archived").order("sort_order"),
  ]);
  if (isMissingRelation(objectivesRes.error)) {
    return (
      <div className="space-y-4">
        <h1>Objectifs</h1>
        <MigrationNotice />
      </div>
    );
  }
  type Row = Record<string, unknown> & { id: string; status: string };
  const objectives = (objectivesRes.data ?? []) as unknown as Row[];
  const active = objectives.filter((o) => o.status === "active");
  const closed = objectives.filter((o) => o.status !== "active");

  // Valeurs calculées pour les objectifs reliés à une métrique.
  const autoActive = active.filter((o) => o.metric_key);
  const windows = new Map<string, { from: string; to: string }>(
    autoActive.map((o) => [
      o.id,
      objectiveWindow(
        (o.period_start as string | null) ?? null,
        (o.period_end as string | null) ?? null,
        dayKey(new Date(o.created_at as string).getTime(), workspace.timezone),
        today
      ),
    ])
  );
  const earliest = [...windows.values()].reduce((min, w) => (w.from < min ? w.from : min), today);
  const data = autoActive.length ? await loadMetricData(ctx, earliest, today) : null;
  const computed = new Map<string, number>();
  for (const o of autoActive) {
    const w = windows.get(o.id)!;
    computed.set(o.id, data ? computeMetric(o.metric_key as string, (o.metric_filter as object) ?? {}, w.from, w.to, data) : 0);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header>
        <h1>Objectifs</h1>
        <p className="mono mt-1 text-[12px] text-[#8f8f89]">
          Un objectif utile a une cible et une période. En mesure automatique, il avance tout seul avec tes vraies données.
        </p>
      </header>

      <section className="panel p-4">
        <h2 className="label mb-3">En cours · {active.length}</h2>
        {active.length === 0 ? (
          <p className="mono text-[12px] text-[#8f8f89]">Aucun objectif en cours.</p>
        ) : (
          <ul className="space-y-4">
            {active.map((o) => {
              const auto = Boolean(o.metric_key);
              const target = o.target_value === null ? null : Number(o.target_value);
              const current = auto ? computed.get(o.id) ?? 0 : Number(o.current_value);
              const pct = target && target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
              const reached = target !== null && current >= target;
              const fmt = (v: number) => (auto ? formatMetricValue(o.metric_key as string, v) : String(v) + (o.unit ? " " + o.unit : ""));
              const w = windows.get(o.id);
              return (
                <li key={o.id} className="space-y-2 border-b border-[#17171a] pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[15px]">
                      {o.title as string}
                      {auto && <span className="mono ml-2 rounded border border-[#0f3d27] px-1.5 text-[10px] text-[#00d678]">AUTO</span>}
                    </span>
                    <span className={"mono text-[13px] " + (reached ? "text-[#00d678]" : "")}>
                      {fmt(current)}
                      {target !== null ? " / " + fmt(target) : ""}
                    </span>
                  </div>
                  {target !== null && (
                    <div className="h-1.5 rounded-sm bg-[#232326]">
                      <div className="h-1.5 rounded-sm" style={{ width: pct + "%", background: reached ? "#00d678" : "#e8e8e3" }} />
                    </div>
                  )}
                  <p className="mono text-[11px] text-[#8f8f89]">
                    {horizonLabel(o.horizon as string)}
                    {o.owner_user_id ? "" : " · collectif"}
                    {o.metric_name ? " · " + (o.metric_name as string) : ""}
                    {auto && w ? " · du " + shortDate(w.from) + " au " + shortDate(w.to) : ""}
                    {!auto && o.period_end ? " · jusqu'au " + shortDate(o.period_end as string) : ""}
                  </p>
                  <ObjectiveActions id={o.id} current={current} target={target} status={o.status} auto={auto} autoReached={reached} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel p-4">
        <h2 className="label mb-3">Nouvel objectif</h2>
        <ObjectiveForm
          workspaceId={workspace.id}
          userId={user.id}
          products={productsRes.data ?? []}
          sources={sourcesRes.error ? [] : sourcesRes.data ?? []}
        />
      </section>

      {closed.length > 0 && (
        <section className="panel p-4">
          <h2 className="label mb-2">Archivés ou clos</h2>
          <ul className="mono space-y-1 text-[12px] text-[#8f8f89]">
            {closed.map((o) => (
              <li key={o.id}>
                {o.title as string} · {o.status === "achieved" ? "atteint" : o.status === "missed" ? "manqué" : "archivé"} ·{" "}
                {o.metric_key ? formatMetricValue(o.metric_key as string, Number(o.current_value)) : String(o.current_value)}
                {o.target_value !== null
                  ? " / " + (o.metric_key ? formatMetricValue(o.metric_key as string, Number(o.target_value)) : String(o.target_value))
                  : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
