// Mode boost : score quotidien, journées gagnées, série et record.
// Logique pure (sans React ni Supabase) pour pouvoir la tester.
// Règles validées par Hanane le 2026-11-27 (voir Drive : HANUP OS — Vision et feuille de route).

import { addDays, weekdayOf } from "@/lib/planning/recurrence";

export const BOOST_RULES = {
  version: "1.0.0",
  taskPoints: 10,
  highPriorityTaskPoints: 15, // priorité 1 (critique) ou 2 (haute)
  focusMinutesPerPoint: 5,
  focusPointsCap: 60,
  commercialActionPoints: 5,
  reviewPoints: 10,
  winThreshold: 50,
  shiftWinThreshold: 30, // jour avec un shift au job étudiant
} as const;

// Types d'activité CRM qui comptent comme une action de Hanane.
// « response » (le prospect répond) et « note » ne sont pas des actions.
export const COMMERCIAL_ACTION_TYPES = new Set([
  "contact",
  "call",
  "email",
  "message",
  "meeting",
  "demo",
  "trial",
  "follow_up",
]);

export type DayActivity = {
  day: string; // AAAA-MM-JJ
  completedTaskPriorities: number[];
  focusMinutes: number;
  commercialActions: number;
  reviewFilled: boolean;
  shiftDay: boolean;
};

export type DayScore = {
  day: string;
  points: number;
  threshold: number;
  won: boolean;
  shiftDay: boolean;
  breakdown: { tasks: number; focus: number; commercial: number; review: number };
};

export function scoreDay(input: DayActivity): DayScore {
  const r = BOOST_RULES;
  const tasks = input.completedTaskPriorities.reduce(
    (sum, priority) => sum + (priority <= 2 ? r.highPriorityTaskPoints : r.taskPoints),
    0
  );
  const focus = Math.min(
    r.focusPointsCap,
    Math.floor(Math.max(0, input.focusMinutes) / r.focusMinutesPerPoint)
  );
  const commercial = Math.max(0, input.commercialActions) * r.commercialActionPoints;
  const review = input.reviewFilled ? r.reviewPoints : 0;
  const points = tasks + focus + commercial + review;
  const threshold = input.shiftDay ? r.shiftWinThreshold : r.winThreshold;
  return {
    day: input.day,
    points,
    threshold,
    won: points >= threshold,
    shiftDay: input.shiftDay,
    breakdown: { tasks, focus, commercial, review },
  };
}

// Série de journées gagnées consécutives se terminant aujourd'hui.
// Une journée en cours pas encore gagnée ne casse pas la série : on compte alors à partir d'hier.
export function currentStreak(scoresByDay: Map<string, DayScore>, today: string): number {
  let day = scoresByDay.get(today)?.won ? today : addDays(today, -1);
  let streak = 0;
  while (scoresByDay.get(day)?.won) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

// Meilleur score avant aujourd'hui, pour savoir si le record du jour est battu.
export function previousRecord(scores: DayScore[], today: string): number {
  return scores.reduce((best, score) => (score.day < today && score.points > best ? score.points : best), 0);
}

export type ShiftRule = {
  weekday: number; // 1 = lundi … 7 = dimanche
  validFrom: string;
  validUntil: string | null;
};

// Un jour est « jour de shift » s'il a une règle récurrente de travail valide ce jour-là
// ou un événement de travail confirmé ce jour-là.
export function isShiftDay(day: string, rules: ShiftRule[], workEventDays: Set<string>): boolean {
  if (workEventDays.has(day)) return true;
  const weekday = weekdayOf(day);
  return rules.some(
    (rule) =>
      rule.weekday === weekday &&
      rule.validFrom <= day &&
      (rule.validUntil === null || rule.validUntil >= day)
  );
}

// Liste des jours de `from` à `to` inclus.
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) out.push(day);
  return out;
}
