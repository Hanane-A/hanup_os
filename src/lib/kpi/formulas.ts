import { inDates, inRange, type Period } from "./periods";

/**
 * Règles de calcul. Les dénominateurs sont décrits sur chaque fonction
 * et dans docs/KPI_DEFINITIONS.md.
 *
 * Ce module ne connaît ni la base ni l'interface. Il ne produit jamais
 * un chiffre d'affaires encaissé : les abonnements sont des montants saisis.
 */

export const KPI_WARNINGS = {
  incomplete_completion_dates:
    "Certaines tâches terminées n'ont pas de date de clôture : elles sont exclues du taux.",
  conversion_excludes_open:
    "Le taux de conversion ne compte que les opportunités gagnées et perdues sur la période. Celles encore ouvertes sont exclues.",
  churn_reconstructed:
    "Le churn reconstitue le stock avec les abonnements encore présents et les résiliations de la période. Ce n'est pas un snapshot historique.",
  cac_missing:
    "Aucun coût d'acquisition en euros sur la période : le CAC n'est pas calculé.",
  cost_not_prorated:
    "Un coût chevauche la période : il est compté en entier, sans prorata.",
  trial_amount_ignored:
    "Un essai a un montant saisi. Il est exclu du MRR.",
  currency_ignored:
    "Des montants dans une autre devise que l'euro sont exclus des totaux.",
  focus_prefer_manual:
    "Un jour a à la fois un temps focus saisi et des sessions chronométrées. Seul le temps saisi est compté.",
} as const;

export type KpiWarning = keyof typeof KPI_WARNINGS;

export type TaskInput = {
  status: string;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export type Productivity = {
  completed: number;
  postponed: number;
  overdue: number;
  completionRate: number | null;
  denominator: number;
  warnings: KpiWarning[];
};

const OPEN = new Set(["todo", "in_progress", "postponed"]);

/** Tâches encore ouvertes dont l'échéance est déjà passée à l'instant donné. */
export function overdueNow(tasks: TaskInput[], asOfMs: number): number {
  return tasks.filter((task) => {
    if (!OPEN.has(task.status) || !task.dueAt) return false;
    const due = Date.parse(task.dueAt);
    return Number.isFinite(due) && due < asOfMs;
  }).length;
}

/**
 * Taux de réalisation = terminées dans la période / (terminées + encore ouvertes
 * dont l'échéance tombe dans la période, ou sans échéance et créées dans la période).
 * Les annulées sont hors dénominateur. Les reportées encore ouvertes y restent.
 */
export function productivityKpis(tasks: TaskInput[], period: Period): Productivity {
  let completed = 0;
  let postponed = 0;
  let overdue = 0;
  let openInScope = 0;
  let missingDates = false;

  for (const task of tasks) {
    if (task.status === "cancelled") continue;
    if (task.status === "done" && !task.completedAt) missingDates = true;
    if (task.status === "done" && inRange(task.completedAt, period)) completed += 1;
    if (task.status === "postponed" && inRange(task.updatedAt, period)) postponed += 1;

    const open = OPEN.has(task.status);
    const dueInPeriod = inRange(task.dueAt, period);
    if (open && dueInPeriod) {
      overdue += 1;
      openInScope += 1;
    } else if (open && !task.dueAt && inRange(task.createdAt, period)) {
      openInScope += 1;
    }
  }

  const denominator = completed + openInScope;
  return {
    completed,
    postponed,
    overdue,
    completionRate: denominator === 0 ? null : completed / denominator,
    denominator,
    warnings: missingDates ? ["incomplete_completion_dates"] : [],
  };
}

export type ReviewInput = {
  userId: string;
  reviewDate: string;
  plannedMinutes: number;
  actualMinutes: number;
  focusMinutes: number;
};

export type SessionInput = {
  userId: string;
  day: string;
  minutes: number;
};

export function timeComparison(reviews: ReviewInput[], period: Period) {
  const rows = reviews.filter((r) => inDates(r.reviewDate, period));
  if (rows.length === 0) {
    return { planned: null as number | null, actual: null as number | null, reviews: 0 };
  }
  return {
    planned: rows.reduce((s, r) => s + r.plannedMinutes, 0),
    actual: rows.reduce((s, r) => s + r.actualMinutes, 0),
    reviews: rows.length,
  };
}

/** Le temps manuel d'un bilan prime sur les sessions du même jour et du même utilisateur. */
export function focusMinutes(
  reviews: ReviewInput[],
  sessions: SessionInput[],
  period: Period
) {
  const covered = new Set(
    reviews
      .filter((r) => inDates(r.reviewDate, period))
      .map((r) => r.userId + "|" + r.reviewDate)
  );
  let minutes = reviews
    .filter((r) => inDates(r.reviewDate, period))
    .reduce((s, r) => s + r.focusMinutes, 0);
  let overlap = false;
  for (const session of sessions) {
    if (!inDates(session.day, period) || session.minutes <= 0) continue;
    if (covered.has(session.userId + "|" + session.day)) {
      overlap = true;
      continue;
    }
    minutes += session.minutes;
  }
  return {
    minutes,
    warnings: overlap ? (["focus_prefer_manual"] as KpiWarning[]) : [],
  };
}

export type ActivityInput = {
  accountId: string;
  type: string;
  happenedAt: string;
  userId: string;
  productId: string | null;
};

export type OpportunityInput = {
  id: string;
  accountId: string;
  productId: string | null;
  stage: string;
  createdAt: string;
  wonAt: string | null;
  lostAt: string | null;
  ownerUserId: string;
};

export type Commercial = {
  identified: number;
  interactions: number;
  uniqueAccounts: number;
  contacts: number;
  responses: number;
  meetings: number;
  demos: number;
  trials: number;
  won: number;
  lost: number;
  conversionRate: number | null;
  salesCycleDays: number | null;
  warnings: KpiWarning[];
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

/**
 * Conversion = gagnées / (gagnées + perdues) sur la période, d'après won_at et lost_at.
 * Les opportunités encore ouvertes ne sont pas au dénominateur.
 * Contacts = comptes distincts ayant eu un contact, un rendez-vous, une démo ou un essai.
 * Interactions = nombre d'activités, y compris plusieurs sur le même compte.
 */
export function commercialKpis(
  activities: ActivityInput[],
  opportunities: OpportunityInput[],
  period: Period
): Commercial {
  const inPeriod = activities.filter((a) => inRange(a.happenedAt, period));
  const contacted = new Set(
    inPeriod
      .filter((a) =>
        ["contact", "call", "email", "message", "follow_up", "meeting", "demo", "trial"].includes(a.type)
      )
      .map((a) => a.accountId)
  );
  const won = opportunities.filter((o) => inRange(o.wonAt, period));
  const lost = opportunities.filter((o) => inRange(o.lostAt, period));
  const cycles = won
    .map((o) => (Date.parse(o.wonAt!) - Date.parse(o.createdAt)) / 86_400_000)
    .filter((d) => Number.isFinite(d) && d >= 0);
  const closed = won.length + lost.length;
  const openLeft = opportunities.some(
    (o) => o.stage !== "gagne" && o.stage !== "perdu"
  );
  return {
    identified: opportunities.filter((o) => inRange(o.createdAt, period)).length,
    interactions: inPeriod.length,
    uniqueAccounts: new Set(inPeriod.map((a) => a.accountId)).size,
    contacts: contacted.size,
    responses: inPeriod.filter((a) => a.type === "response").length,
    meetings: inPeriod.filter((a) => a.type === "meeting").length,
    demos: inPeriod.filter((a) => a.type === "demo").length,
    trials: inPeriod.filter((a) => a.type === "trial").length,
    won: won.length,
    lost: lost.length,
    conversionRate: closed === 0 ? null : won.length / closed,
    salesCycleDays: median(cycles),
    warnings: openLeft && closed > 0 ? ["conversion_excludes_open"] : [],
  };
}

export function pipelineSnapshot(opportunities: OpportunityInput[]) {
  const counts: Record<string, number> = {};
  for (const opportunity of opportunities) {
    counts[opportunity.stage] = (counts[opportunity.stage] ?? 0) + 1;
  }
  return counts;
}

export type SubscriptionInput = {
  accountId: string;
  productId: string | null;
  status: string;
  amountCents: number;
  discountCents?: number;
  currency: string;
  billingInterval: string;
  startedAt: string;
  cancelledAt: string | null;
};

export type CostInput = {
  productId: string | null;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  currency: string;
};

export function monthlyRecurringCents(sub: SubscriptionInput): number {
  if (sub.currency !== "EUR") return 0;
  if (sub.status !== "active" && sub.status !== "past_due") return 0;
  const net = Math.max(0, sub.amountCents - (sub.discountCents ?? 0));
  if (sub.billingInterval === "year") return Math.round(net / 12);
  return net;
}

export type Revenue = {
  payingCustomers: number;
  activeSubscriptions: number;
  pastDue: number;
  trials: number;
  suspended: number;
  mrrCents: number;
  newSubscriptions: number;
  cancellations: number;
  churnRate: number | null;
  cacCents: number | null;
  warnings: KpiWarning[];
  /** Toujours vrai : la V1 n'a pas de source de paiement. */
  collectedRevenueKnown: false;
};

/**
 * MRR = somme des mensualités des abonnements active et past_due, en euros.
 * Annuel = montant / 12, arrondi à l'euro centime.
 * Essai, suspendu et résilié = 0, même si un montant est saisi.
 * Churn = résiliations de la période / (abonnements active + past_due + résiliations de la période).
 * CAC = coûts en euros qui chevauchent la période / nouveaux abonnements payants démarrés dans la période.
 * Sans coût saisi, le CAC est null.
 */
export function revenueKpis(
  subscriptions: SubscriptionInput[],
  costs: CostInput[],
  period: Period
): Revenue {
  const warnings = new Set<KpiWarning>();
  let mrrCents = 0;
  let pastDue = 0;
  let trials = 0;
  let suspended = 0;
  let cancellations = 0;
  let newSubscriptions = 0;
  const payingAccounts = new Set<string>();
  let activeSubscriptions = 0;

  for (const sub of subscriptions) {
    if (sub.currency !== "EUR" && sub.amountCents > 0) warnings.add("currency_ignored");
    if (sub.status === "trial") {
      trials += 1;
      if (sub.amountCents > 0) warnings.add("trial_amount_ignored");
    }
    if (sub.status === "past_due") pastDue += 1;
    if (sub.status === "suspended" || sub.status === "paused") suspended += 1;
    if (sub.status === "active") {
      activeSubscriptions += 1;
      payingAccounts.add(sub.accountId);
    }
    mrrCents += monthlyRecurringCents(sub);

    const started = inDates(sub.startedAt, period);
    const payingStatus =
      sub.status === "active" ||
      sub.status === "past_due" ||
      sub.status === "suspended" ||
      sub.status === "paused" ||
      sub.status === "cancelled";
    if (started && payingStatus && sub.status !== "trial") newSubscriptions += 1;
    if (sub.status === "cancelled" && inDates(sub.cancelledAt, period)) cancellations += 1;
  }

  const churnBase = activeSubscriptions + pastDue + cancellations;
  if (cancellations > 0) warnings.add("churn_reconstructed");

  let costCents = 0;
  let sawCost = false;
  for (const cost of costs) {
    const overlaps = cost.periodStart < period.endDate && cost.periodEnd >= period.startDate;
    if (!overlaps) continue;
    if (cost.currency !== "EUR") {
      warnings.add("currency_ignored");
      continue;
    }
    sawCost = true;
    costCents += cost.amountCents;
    if (cost.periodStart < period.startDate || cost.periodEnd >= period.endDate) {
      warnings.add("cost_not_prorated");
    }
  }

  let cacCents: number | null = null;
  if (!sawCost) warnings.add("cac_missing");
  else if (newSubscriptions > 0) cacCents = Math.round(costCents / newSubscriptions);

  return {
    payingCustomers: payingAccounts.size,
    activeSubscriptions,
    pastDue,
    trials,
    suspended,
    mrrCents,
    newSubscriptions,
    cancellations,
    churnRate: churnBase === 0 ? null : cancellations / churnBase,
    cacCents,
    warnings: [...warnings],
    collectedRevenueKnown: false,
  };
}

export type ProductEventInput = {
  productId: string;
  eventKey: string;
  occurredOn: string;
  quantity: number;
};

export function sumProductEvents(events: ProductEventInput[], period: Period) {
  const totals = new Map<string, number>();
  for (const event of events) {
    if (!inDates(event.occurredOn, period)) continue;
    const key = event.productId + "|" + event.eventKey;
    totals.set(key, (totals.get(key) ?? 0) + event.quantity);
  }
  return totals;
}

export type Realization = {
  eligible: number;
  completed: number;
  onTime: number;
  late: number;
  postponed: number;
  partial: number;
  cancelled: number;
  rate: number | null;
};

/**
 * Taux de réalisation de la spec : tâches terminées / tâches prévues éligibles.
 * Annulées et reportées sont hors dénominateur, et comptées à part.
 * À temps : terminée sans échéance, ou clôturée au plus tard à l'échéance.
 * Partielle : encore en cours, donc pas comptée comme terminée.
 */
export function realizationKpis(
  tasks: (TaskInput & { id: string })[],
  plannedIds: string[]
): Realization {
  const planned = new Set(plannedIds);
  const result: Realization = {
    eligible: 0,
    completed: 0,
    onTime: 0,
    late: 0,
    postponed: 0,
    partial: 0,
    cancelled: 0,
    rate: null,
  };
  for (const task of tasks) {
    if (!planned.has(task.id)) continue;
    if (task.status === "cancelled") {
      result.cancelled += 1;
      continue;
    }
    if (task.status === "postponed") {
      result.postponed += 1;
      continue;
    }
    if (task.status === "in_progress") result.partial += 1;
    result.eligible += 1;
    if (task.status !== "done") continue;
    result.completed += 1;
    const due = task.dueAt ? Date.parse(task.dueAt) : null;
    const doneAt = task.completedAt ? Date.parse(task.completedAt) : null;
    if (due !== null && doneAt !== null && doneAt > due) result.late += 1;
    else result.onTime += 1;
  }
  result.rate = result.eligible === 0 ? null : result.completed / result.eligible;
  return result;
}

/**
 * Respect des engagements : minutes des blocs réalisés / minutes prévues.
 * Un bloc ignoré ou sauté est hors dénominateur. Un bloc déplacé reste prévu.
 */
export function engagementRate(
  blocks: { minutes: number; state: "done" | "planned" | "excluded" }[]
): number | null {
  let eligible = 0;
  let done = 0;
  for (const block of blocks) {
    if (block.state === "excluded" || block.minutes <= 0) continue;
    eligible += block.minutes;
    if (block.state === "done") done += block.minutes;
  }
  return eligible === 0 ? null : done / eligible;
}
