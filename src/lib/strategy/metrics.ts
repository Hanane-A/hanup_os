// Métriques des expériences et des objectifs, calculées depuis les vraies données.
// Logique pure, testée dans metrics.test.ts. Les dates sont déjà ramenées au jour local (AAAA-MM-JJ).

export const METRICS = [
  { key: "commercial_actions", label: "Actions commerciales", unit: "", filters: ["product", "activityTypes"] },
  { key: "new_prospects", label: "Nouveaux prospects", unit: "", filters: ["product"] },
  { key: "trials_started", label: "Essais lancés", unit: "", filters: ["product"] },
  { key: "deals_won", label: "Clients gagnés", unit: "", filters: ["product"] },
  { key: "tasks_done", label: "Tâches terminées", unit: "", filters: ["product"] },
  { key: "focus_minutes", label: "Temps de focus", unit: "min", filters: ["product"] },
  { key: "income_cents", label: "Revenus encaissés", unit: "€", filters: ["incomeSource"] },
  { key: "manual", label: "Valeur saisie (abonnés, vues…)", unit: "", filters: [] },
] as const;

export type MetricKey = (typeof METRICS)[number]["key"];

export type MetricFilter = {
  productId?: string | null;
  activityTypes?: string[];
  incomeSourceId?: string | null;
};

export type MetricData = {
  activities: { day: string; type: string; productId: string | null }[];
  opportunities: { id: string; day: string; productId: string | null }[];
  stageEvents: { opportunityId: string; toStage: string; day: string }[];
  tasks: { id: string; productId: string | null; doneDay: string | null }[];
  sessions: { taskId: string | null; day: string; minutes: number }[];
  incomes: { day: string; cents: number; incomeSourceId: string | null }[];
};

const inRange = (day: string, from: string, to: string) => day >= from && day <= to;
const productOk = (filter: MetricFilter, productId: string | null) => !filter.productId || filter.productId === productId;

export function computeMetric(
  key: string,
  filter: MetricFilter,
  from: string,
  to: string,
  data: MetricData,
  manualValues: { day: string; value: number }[] = []
): number {
  switch (key) {
    case "commercial_actions":
      return data.activities.filter(
        (a) =>
          inRange(a.day, from, to) &&
          productOk(filter, a.productId) &&
          (filter.activityTypes && filter.activityTypes.length
            ? filter.activityTypes.includes(a.type)
            : !["response", "note"].includes(a.type))
      ).length;
    case "new_prospects":
      return data.opportunities.filter((o) => inRange(o.day, from, to) && productOk(filter, o.productId)).length;
    case "trials_started":
    case "deals_won": {
      const stage = key === "trials_started" ? "essai" : "gagne";
      const productOf = new Map(data.opportunities.map((o) => [o.id, o.productId]));
      const seen = new Set<string>();
      for (const e of data.stageEvents) {
        if (e.toStage !== stage || !inRange(e.day, from, to)) continue;
        if (!productOk(filter, productOf.get(e.opportunityId) ?? null)) continue;
        seen.add(e.opportunityId); // une opportunité ne compte qu'une fois
      }
      return seen.size;
    }
    case "tasks_done":
      return data.tasks.filter((t) => t.doneDay && inRange(t.doneDay, from, to) && productOk(filter, t.productId)).length;
    case "focus_minutes": {
      const productOfTask = new Map(data.tasks.map((t) => [t.id, t.productId]));
      return data.sessions
        .filter(
          (s) =>
            inRange(s.day, from, to) &&
            (!filter.productId || (s.taskId !== null && productOfTask.get(s.taskId) === filter.productId))
        )
        .reduce((sum, s) => sum + s.minutes, 0);
    }
    case "income_cents":
      return data.incomes
        .filter((i) => inRange(i.day, from, to) && (!filter.incomeSourceId || i.incomeSourceId === filter.incomeSourceId))
        .reduce((sum, i) => sum + i.cents, 0);
    case "manual": {
      const values = manualValues.filter((v) => v.day <= to).sort((a, b) => (a.day < b.day ? -1 : 1));
      return values.length ? values[values.length - 1].value : 0;
    }
    default:
      return 0;
  }
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

export type ExperimentState = "reached" | "on_track" | "behind" | "due" | "upcoming";

// Où en est une expérience active : progression comparée au temps écoulé.
export function evaluate(
  value: number,
  target: number,
  startDate: string,
  endDate: string,
  today: string
): { progress: number; elapsed: number; daysLeft: number; state: ExperimentState; suggestion: "continue" | "adjust" | "stop" } {
  const total = Math.max(1, daysBetween(startDate, endDate) + 1);
  const done = Math.min(total, Math.max(0, daysBetween(startDate, today) + 1));
  const progress = target > 0 ? value / target : 0;
  const elapsed = done / total;
  const daysLeft = daysBetween(today, endDate);
  let state: ExperimentState;
  if (today < startDate) state = "upcoming";
  else if (today > endDate) state = "due";
  else if (progress >= 1) state = "reached";
  else state = progress >= elapsed * 0.8 ? "on_track" : "behind";
  const suggestion = progress >= 1 ? "continue" : progress >= 0.6 ? "adjust" : "stop";
  return { progress, elapsed, daysLeft, state, suggestion };
}

// Taux de réussite : expériences clôturées avec « continuer » sur l'ensemble des clôturées.
export function successRate(closed: { verdict: string | null }[]): number | null {
  if (closed.length === 0) return null;
  return closed.filter((e) => e.verdict === "continue").length / closed.length;
}

export function formatMetricValue(key: string, value: number): string {
  if (key === "income_cents")
    return (value / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  if (key === "focus_minutes") {
    const h = Math.floor(value / 60);
    const m = Math.round(value % 60);
    return h ? h + " h" + (m ? " " + String(m).padStart(2, "0") : "") : m + " min";
  }
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
}

export function metricLabel(key: string): string {
  return METRICS.find((m) => m.key === key)?.label ?? key;
}

// Période de calcul d'un objectif relié à une métrique :
// du début de période (ou de sa création) jusqu'à la fin de période, sans dépasser aujourd'hui.
export function objectiveWindow(
  periodStart: string | null,
  periodEnd: string | null,
  createdDay: string,
  today: string
): { from: string; to: string } {
  const from = periodStart ?? createdDay;
  const to = periodEnd && periodEnd < today ? periodEnd : today;
  return { from, to: to < from ? from : to };
}
