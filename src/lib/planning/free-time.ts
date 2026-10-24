import { mergeIntervals, subtractIntervals, type Interval } from "./intervals";
import { addDays, expandRules, zonedToUtc, type RuleInput } from "./recurrence";

export type EventInput = {
  start_at: string; // ISO 8601
  end_at: string;
  status: string; // "confirmed" ou "cancelled"
};

export function weekWindow(weekStart: string, timeZone: string): Interval {
  const [y, m, d] = weekStart.split("-").map(Number);
  const [ey, em, ed] = addDays(weekStart, 7).split("-").map(Number);
  return {
    start: zonedToUtc(y, m, d, 0, 0, timeZone),
    end: zonedToUtc(ey, em, ed, 0, 0, timeZone),
  };
}

/**
 * Calcule les plages libres d'une semaine.
 * - Si des règles "available" existent, seules ces plages sont candidates.
 *   Sinon, toute la semaine est candidate.
 * - Tout le reste (école, travail, transport, repas, sommeil, sport, repos,
 *   contraintes personnelles) et les événements confirmés sont retirés.
 */
export function buildFreeIntervals(
  rules: RuleInput[],
  events: EventInput[],
  weekStart: string,
  timeZone: string
): Interval[] {
  const window = weekWindow(weekStart, timeZone);
  const occurrences = expandRules(rules, weekStart, timeZone);

  const availableSlots = occurrences
    .filter((o) => o.ruleType === "available")
    .map((o) => o.interval);
  const hasAvailable = rules.some((r) => r.rule_type === "available");

  const base: Interval[] = hasAvailable ? mergeIntervals(availableSlots) : [window];

  const blocked: Interval[] = [
    ...occurrences
      .filter((o) => o.ruleType !== "available")
      .map((o) => o.interval),
    ...events
      .filter((e) => e.status === "confirmed")
      .map((e) => ({
        start: new Date(e.start_at).getTime(),
        end: new Date(e.end_at).getTime(),
      }))
      .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end)),
  ];

  return subtractIntervals(base, blocked);
}
