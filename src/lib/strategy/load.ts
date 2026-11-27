// Chargement des données nécessaires aux métriques (expériences, objectifs), côté serveur.
import type { AppContext } from "@/lib/workspace";
import { dayKey } from "@/lib/format";
import type { MetricData } from "@/lib/strategy/metrics";

// Charge les données dont la date tombe entre from et to (AAAA-MM-JJ, jours locaux).
export async function loadMetricData(ctx: AppContext, from: string, to: string): Promise<MetricData> {
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  // marge d'un jour de chaque côté pour les fuseaux horaires
  const sinceIso = new Date(Date.parse(from + "T00:00:00Z") - 86400000).toISOString();
  const untilIso = new Date(Date.parse(to + "T00:00:00Z") + 2 * 86400000).toISOString();
  const day = (iso: string) => dayKey(new Date(iso).getTime(), tz);

  const [activitiesRes, oppsRes, eventsRes, tasksRes, sessionsRes, incomesRes] = await Promise.all([
    supabase
      .from("commercial_activities")
      .select("activity_type, happened_at, product_id")
      .eq("user_id", user.id)
      .gte("happened_at", sinceIso)
      .lt("happened_at", untilIso),
    supabase.from("opportunities").select("id, created_at, product_id"),
    supabase
      .from("opportunity_stage_events")
      .select("opportunity_id, to_stage, changed_at")
      .in("to_stage", ["essai", "gagne"])
      .gte("changed_at", sinceIso)
      .lt("changed_at", untilIso),
    supabase.from("tasks").select("id, product_id, status, completed_at").eq("owner_user_id", user.id),
    supabase
      .from("focus_sessions")
      .select("task_id, started_at, ended_at")
      .eq("user_id", user.id)
      .not("ended_at", "is", null)
      .gte("started_at", sinceIso)
      .lt("started_at", untilIso),
    supabase
      .from("transactions")
      .select("occurred_on, amount_cents, income_source_id, kind")
      .eq("user_id", user.id)
      .eq("kind", "normal")
      .gt("amount_cents", 0)
      .gte("occurred_on", from)
      .lte("occurred_on", to),
  ]);

  return {
    activities: (activitiesRes.data ?? []).map((a) => ({
      day: day(a.happened_at),
      type: a.activity_type,
      productId: a.product_id,
    })),
    opportunities: (oppsRes.data ?? []).map((o) => ({ id: o.id, day: day(o.created_at), productId: o.product_id })),
    stageEvents: (eventsRes.data ?? []).map((e) => ({
      opportunityId: e.opportunity_id,
      toStage: e.to_stage,
      day: day(e.changed_at),
    })),
    tasks: (tasksRes.data ?? []).map((t) => ({
      id: t.id,
      productId: t.product_id,
      doneDay: t.status === "done" && t.completed_at ? day(t.completed_at) : null,
    })),
    sessions: (sessionsRes.data ?? []).map((s) => ({
      taskId: s.task_id,
      day: day(s.started_at),
      minutes: Math.max(0, Math.round((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 60000)),
    })),
    incomes: (incomesRes.error ? [] : incomesRes.data ?? []).map((i) => ({
      day: i.occurred_on,
      cents: Number(i.amount_cents),
      incomeSourceId: i.income_source_id,
    })),
  };
}

export type Experiment = {
  id: string;
  title: string;
  productId: string | null;
  hypothesis: string;
  actionPlan: string | null;
  metricKey: string;
  metricFilter: { productId?: string | null; activityTypes?: string[]; incomeSourceId?: string | null };
  metricLabel: string | null;
  targetValue: number;
  startDate: string;
  endDate: string;
  budgetMinutes: number | null;
  budgetCents: number | null;
  status: string;
  verdict: string | null;
  verdictReason: string | null;
  finalValue: number | null;
  closedAt: string | null;
};

export async function loadExperiments(ctx: AppContext): Promise<{ ready: boolean; experiments: Experiment[]; checkins: Map<string, { day: string; value: number | null; note: string | null }[]> }> {
  const { supabase, user } = ctx;
  const res = await supabase
    .from("experiments")
    .select(
      "id, title, product_id, hypothesis, action_plan, metric_key, metric_filter, metric_label, target_value, start_date, end_date, budget_minutes, budget_cents, status, verdict, verdict_reason, final_value, closed_at"
    )
    .eq("owner_user_id", user.id)
    .order("created_at", { ascending: false });
  if (res.error) return { ready: false, experiments: [], checkins: new Map() };
  const experiments: Experiment[] = (res.data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    productId: e.product_id,
    hypothesis: e.hypothesis,
    actionPlan: e.action_plan,
    metricKey: e.metric_key,
    metricFilter: e.metric_filter ?? {},
    metricLabel: e.metric_label,
    targetValue: Number(e.target_value),
    startDate: e.start_date,
    endDate: e.end_date,
    budgetMinutes: e.budget_minutes,
    budgetCents: e.budget_cents === null ? null : Number(e.budget_cents),
    status: e.status,
    verdict: e.verdict,
    verdictReason: e.verdict_reason,
    finalValue: e.final_value === null ? null : Number(e.final_value),
    closedAt: e.closed_at,
  }));
  const checkins = new Map<string, { day: string; value: number | null; note: string | null }[]>();
  if (experiments.length) {
    const { data } = await supabase
      .from("experiment_checkins")
      .select("experiment_id, checkin_date, value, note")
      .in(
        "experiment_id",
        experiments.map((e) => e.id)
      )
      .order("checkin_date");
    for (const c of data ?? []) {
      const list = checkins.get(c.experiment_id) ?? [];
      list.push({ day: c.checkin_date, value: c.value === null ? null : Number(c.value), note: c.note });
      checkins.set(c.experiment_id, list);
    }
  }
  return { ready: true, experiments, checkins };
}
