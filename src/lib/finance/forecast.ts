// Prévision de trésorerie, budgets et détection des opérations récurrentes.
// Logique pure, testée dans forecast.test.ts.

import { addDays } from "@/lib/planning/recurrence";
import { inMonth, type TransactionInput } from "@/lib/finance/money";

export type RecurringItem = {
  id: string;
  label: string;
  amountCents: number; // positif = entrée, négatif = sortie
  frequency: string; // weekly | monthly | yearly
  nextDate: string;
  active: boolean;
};

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// Même jour du mois que la date de départ, ramené au dernier jour si le mois est plus court (31 → 30, 28…).
function addMonths(anchor: string, months: number): string {
  const [y, m, d] = anchor.split("-").map(Number);
  const total = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(d, daysInMonth(ny, nm));
  return ny + "-" + String(nm).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

// Dates d'échéance entre from et to inclus.
export function occurrences(item: RecurringItem, from: string, to: string): string[] {
  if (!item.active) return [];
  const out: string[] = [];
  for (let i = 0; i < 1000; i++) {
    const date =
      item.frequency === "weekly"
        ? addDays(item.nextDate, 7 * i)
        : item.frequency === "yearly"
          ? addMonths(item.nextDate, 12 * i)
          : addMonths(item.nextDate, i);
    if (date > to) break;
    if (date >= from) out.push(date);
  }
  return out;
}

// Valeur mensuelle équivalente d'une récurrence (52 semaines / 12 mois).
export function monthlyEquivalent(item: RecurringItem): number {
  if (!item.active) return 0;
  if (item.frequency === "weekly") return Math.round((item.amountCents * 52) / 12);
  if (item.frequency === "yearly") return Math.round(item.amountCents / 12);
  return item.amountCents;
}

export type ForecastPoint = { day: string; balance: number };

// Solde jour par jour à partir d'aujourd'hui, en n'ajoutant que les récurrences connues.
// Les échéances du jour même sont comptées à partir de demain : elles sont peut-être déjà passées sur le compte.
export function forecast(cashCents: number, items: RecurringItem[], today: string, days = 90) {
  const end = addDays(today, days);
  const byDay = new Map<string, number>();
  const upcoming: { day: string; label: string; amountCents: number }[] = [];
  for (const item of items) {
    for (const day of occurrences(item, addDays(today, 1), end)) {
      byDay.set(day, (byDay.get(day) ?? 0) + item.amountCents);
      upcoming.push({ day, label: item.label, amountCents: item.amountCents });
    }
  }
  const points: ForecastPoint[] = [{ day: today, balance: cashCents }];
  let balance = cashCents;
  let low = { day: today, balance: cashCents };
  for (let i = 1; i <= days; i++) {
    const day = addDays(today, i);
    balance += byDay.get(day) ?? 0;
    points.push({ day, balance });
    if (balance < low.balance) low = { day, balance };
  }
  upcoming.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.amountCents - b.amountCents));
  const at = (n: number) => points[Math.min(n, points.length - 1)].balance;
  return { points, low, at30: at(30), at60: at(60), at90: at(90), upcoming };
}

export type BudgetLine = {
  categoryId: string;
  limitCents: number;
  spentCents: number;
  projectedCents: number; // dépense projetée à la fin du mois au rythme actuel
  status: "ok" | "warn" | "over";
};

// État des budgets du mois. `dayOfMonth` = jour courant (ou dernier jour pour un mois passé).
export function budgetStatus(
  budgets: { categoryId: string; limitCents: number }[],
  transactions: TransactionInput[],
  month: string,
  dayOfMonth: number
): BudgetLine[] {
  const [y, m] = month.split("-").map(Number);
  const total = daysInMonth(y, m);
  return budgets.map((budget) => {
    const spent = transactions
      .filter(
        (tx) => tx.kind === "normal" && tx.amountCents < 0 && tx.categoryId === budget.categoryId && inMonth(tx.occurredOn, month)
      )
      .reduce((sum, tx) => sum - tx.amountCents, 0);
    const projected = dayOfMonth >= total ? spent : Math.round((spent / Math.max(1, dayOfMonth)) * total);
    const status: BudgetLine["status"] =
      spent > budget.limitCents ? "over" : spent >= budget.limitCents * 0.8 || projected > budget.limitCents ? "warn" : "ok";
    return { categoryId: budget.categoryId, limitCents: budget.limitCents, spentCents: spent, projectedCents: projected, status };
  });
}

// ---------- Détection des opérations récurrentes ----------
// Même libellé (sans chiffres ni dates) et montant proche (±10 %), dans au moins 2 mois différents.

const normLabel = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\d+/g, " ")
    .replace(/\b(cb|prlv|sepa|vir|virement|paiement|carte|du|le|la|de|x)\b/g, " ")
    .replace(/[^a-z]+/g, " ")
    .trim();

export type RecurringSuggestion = {
  label: string;
  amountCents: number;
  dayOfMonth: number;
  months: number;
  categoryId: string | null;
  incomeSourceId: string | null;
  lastDay: string;
};

export function detectRecurring(
  transactions: (TransactionInput & { label: string })[],
  existingLabels: string[]
): RecurringSuggestion[] {
  const known = new Set(existingLabels.map(normLabel));
  const groups = new Map<string, (TransactionInput & { label: string })[]>();
  for (const tx of transactions) {
    if (tx.kind !== "normal") continue;
    const key = normLabel(tx.label);
    if (key.length < 3 || known.has(key)) continue;
    const list = groups.get(key) ?? [];
    list.push(tx);
    groups.set(key, list);
  }
  const out: RecurringSuggestion[] = [];
  for (const list of groups.values()) {
    // on garde les opérations proches du montant le plus récent
    const sorted = [...list].sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : -1));
    const ref = sorted[0];
    const similar = sorted.filter(
      (tx) => Math.sign(tx.amountCents) === Math.sign(ref.amountCents) && Math.abs(tx.amountCents - ref.amountCents) <= Math.abs(ref.amountCents) * 0.1
    );
    const months = new Set(similar.map((tx) => tx.occurredOn.slice(0, 7)));
    if (months.size < 2) continue;
    out.push({
      label: ref.label,
      amountCents: ref.amountCents,
      dayOfMonth: Number(ref.occurredOn.slice(8, 10)),
      months: months.size,
      categoryId: ref.categoryId,
      incomeSourceId: ref.incomeSourceId,
      lastDay: ref.occurredOn,
    });
  }
  return out.sort((a, b) => b.months - a.months || Math.abs(b.amountCents) - Math.abs(a.amountCents));
}

// Prochaine date à partir d'un jour du mois (pour pré-remplir une suggestion).
export function nextMonthlyDate(dayOfMonth: number, today: string): string {
  const [y, m] = today.split("-").map(Number);
  const make = (yy: number, mm: number) =>
    yy + "-" + String(mm).padStart(2, "0") + "-" + String(Math.min(dayOfMonth, daysInMonth(yy, mm))).padStart(2, "0");
  const candidate = make(y, m);
  if (candidate > today) return candidate;
  return m === 12 ? make(y + 1, 1) : make(y, m + 1);
}
