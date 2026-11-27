// Revenus par source, heures travaillées, € par heure, dépendance et autonomie.
// Logique pure, testée dans revenue.test.ts.

import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { inMonth, shiftMonth, type TransactionInput } from "@/lib/finance/money";

export type SourceInfo = {
  id: string;
  name: string;
  kind: string; // job | aid | business | content | freelance | other
  countsAsActivity: boolean;
  hoursSource: string; // shifts | product_time | none
  productId: string | null;
  status: string;
};

// Entrées d'argent du mois par source (null = à classer). Virements exclus.
export function incomeBySource(transactions: TransactionInput[], month: string): Map<string | null, number> {
  const totals = new Map<string | null, number>();
  for (const tx of transactions) {
    if (tx.kind !== "normal" || tx.amountCents <= 0 || !inMonth(tx.occurredOn, month)) continue;
    totals.set(tx.incomeSourceId, (totals.get(tx.incomeSourceId) ?? 0) + tx.amountCents);
  }
  return totals;
}

export type ShiftRule = {
  weekday: number;
  startTime: string; // HH:MM ou HH:MM:SS
  endTime: string;
  validFrom: string;
  validUntil: string | null;
};

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
};

// Minutes de shift du mois, jusqu'au jour `upTo` inclus (pour comparer avec l'argent déjà reçu).
// Un créneau qui passe minuit (18:00 → 01:00) compte jusqu'au lendemain.
// Un jour qui a un événement de travail ponctuel utilise l'événement à la place des créneaux récurrents.
export function shiftMinutes(
  month: string,
  upTo: string,
  rules: ShiftRule[],
  eventMinutesByDay: Map<string, number>
): number {
  let total = 0;
  const first = month + "-01";
  const last = addDays(shiftMonth(month, 1) + "-01", -1);
  const end = upTo < last ? upTo : last;
  for (let day = first; day <= end; day = addDays(day, 1)) {
    if (eventMinutesByDay.has(day)) {
      total += eventMinutesByDay.get(day)!;
      continue;
    }
    const weekday = weekdayOf(day);
    for (const rule of rules) {
      if (rule.weekday !== weekday || rule.validFrom > day || (rule.validUntil && rule.validUntil < day)) continue;
      let minutes = toMinutes(rule.endTime) - toMinutes(rule.startTime);
      if (minutes <= 0) minutes += 24 * 60;
      total += minutes;
    }
  }
  return total;
}

export type SourceRow = {
  id: string | null;
  name: string;
  kind: string;
  status: string;
  countsAsActivity: boolean;
  cents: number;
  previousCents: number;
  share: number | null; // part des revenus d'activité (null pour les aides)
  minutes: number | null; // null = pas de calcul horaire
  centsPerHour: number | null;
  history: number[]; // 6 derniers mois, du plus ancien au plus récent
};

export function revenueReport(args: {
  transactions: TransactionInput[];
  sources: SourceInfo[];
  month: string;
  shiftMinutesInMonth: number;
  productMinutesInMonth: Map<string, number>;
}) {
  const { transactions, sources, month } = args;
  const current = incomeBySource(transactions, month);
  const previous = incomeBySource(transactions, shiftMonth(month, -1));
  const months = [5, 4, 3, 2, 1, 0].map((n) => shiftMonth(month, -n));
  const byMonth = months.map((m) => incomeBySource(transactions, m));

  const activityTotal = sources
    .filter((s) => s.countsAsActivity)
    .reduce((sum, s) => sum + (current.get(s.id) ?? 0), 0);
  const aidTotal = sources.filter((s) => !s.countsAsActivity).reduce((sum, s) => sum + (current.get(s.id) ?? 0), 0);
  const unclassified = current.get(null) ?? 0;

  const rows: SourceRow[] = sources
    .filter((s) => s.status !== "archived")
    .map((s) => {
      const cents = current.get(s.id) ?? 0;
      let minutes: number | null = null;
      if (s.hoursSource === "shifts") minutes = args.shiftMinutesInMonth;
      else if (s.hoursSource === "product_time" && s.productId) minutes = args.productMinutesInMonth.get(s.productId) ?? 0;
      return {
        id: s.id,
        name: s.name,
        kind: s.kind,
        status: s.status,
        countsAsActivity: s.countsAsActivity,
        cents,
        previousCents: previous.get(s.id) ?? 0,
        share: s.countsAsActivity && activityTotal > 0 ? cents / activityTotal : null,
        minutes,
        centsPerHour: minutes && minutes > 0 ? Math.round((cents * 60) / minutes) : null,
        history: byMonth.map((m) => m.get(s.id) ?? 0),
      };
    })
    .sort((a, b) => b.cents - a.cents || b.history.reduce((x, y) => x + y, 0) - a.history.reduce((x, y) => x + y, 0));

  // Le job étudiant est souvent payé en deux lignes (salaire + pourboires) sur les mêmes heures :
  // on calcule aussi un € par heure combiné pour toutes les sources « job ».
  const jobCents = rows.filter((r) => r.kind === "job").reduce((sum, r) => sum + r.cents, 0);
  const jobPerHour =
    args.shiftMinutesInMonth > 0 && jobCents > 0 ? Math.round((jobCents * 60) / args.shiftMinutesInMonth) : null;

  const top = rows.filter((r) => r.countsAsActivity && r.cents > 0).sort((a, b) => b.cents - a.cents)[0];
  return {
    months,
    rows,
    activityTotal,
    aidTotal,
    unclassified,
    jobPerHour,
    dependence: top && activityTotal > 0 ? { name: top.name, share: top.cents / activityTotal } : null,
    activityHistory: months.map((_, i) =>
      sources.filter((s) => s.countsAsActivity).reduce((sum, s) => sum + (byMonth[i].get(s.id) ?? 0), 0)
    ),
  };
}

// Autonomie : nombre de mois tenables avec le cash actuel, au rythme moyen des dépenses
// des 3 derniers mois complets. null s'il n'y a pas encore de dépenses sur cette période.
export function runwayMonths(cashCents: number, transactions: TransactionInput[], currentMonth: string): number | null {
  const months = [1, 2, 3].map((n) => shiftMonth(currentMonth, -n));
  let spent = 0;
  let monthsWithData = 0;
  for (const m of months) {
    const monthSpent = transactions
      .filter((tx) => tx.kind === "normal" && tx.amountCents < 0 && inMonth(tx.occurredOn, m))
      .reduce((sum, tx) => sum - tx.amountCents, 0);
    if (monthSpent > 0) {
      spent += monthSpent;
      monthsWithData++;
    }
  }
  if (monthsWithData === 0 || spent === 0) return null;
  const monthly = spent / monthsWithData;
  return Math.max(0, cashCents) / monthly;
}
