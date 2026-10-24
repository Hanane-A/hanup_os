import { mergeIntervals, type Interval } from "./intervals";
import { expandRules, type RuleInput } from "./recurrence";
import type { EventInput } from "./free-time";

export const MIN_EDIT_MINUTES = 15;
export const MAX_EDIT_MINUTES = 480;

export type BlockRange = { id: string; start: number; end: number };

export type EditCheck = { errors: string[]; warnings: string[] };

/**
 * Plages protégées de la semaine : tout ce qui n'est pas "available"
 * (école, travail, transport, repas, sommeil, sport, repos, personnel)
 * et les événements confirmés.
 */
export function buildProtectedIntervals(
  rules: RuleInput[],
  events: EventInput[],
  weekStart: string,
  timeZone: string
): Interval[] {
  const fromRules = expandRules(rules, weekStart, timeZone)
    .filter((o) => o.ruleType !== "available")
    .map((o) => o.interval);
  const fromEvents = events
    .filter((e) => e.status === "confirmed")
    .map((e) => ({
      start: new Date(e.start_at).getTime(),
      end: new Date(e.end_at).getTime(),
    }))
    .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end));
  return mergeIntervals([...fromRules, ...fromEvents]);
}

export function validateBlockEdit(
  edit: BlockRange,
  allBlocks: BlockRange[],
  protectedIntervals: Interval[],
  now: number
): EditCheck {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(edit.start) || !Number.isFinite(edit.end)) {
    return { errors: ["Date ou heure invalide."], warnings };
  }
  if (edit.end <= edit.start) {
    errors.push("L'heure de fin doit être après l'heure de début.");
    return { errors, warnings };
  }

  const minutes = (edit.end - edit.start) / 60000;
  if (minutes < MIN_EDIT_MINUTES) {
    errors.push("Un bloc dure au minimum " + MIN_EDIT_MINUTES + " minutes.");
  }
  if (minutes > MAX_EDIT_MINUTES) {
    errors.push("Un bloc dure au maximum " + MAX_EDIT_MINUTES + " minutes.");
  }
  if (edit.start < now) {
    errors.push("Un bloc ne peut pas être placé dans le passé.");
  }

  const overlapsOther = allBlocks.some(
    (b) => b.id !== edit.id && edit.start < b.end && edit.end > b.start
  );
  if (overlapsOther) {
    errors.push("Ce bloc chevauche un autre bloc planifié.");
  }

  const overlapsProtected = protectedIntervals.some(
    (p) => edit.start < p.end && edit.end > p.start
  );
  if (overlapsProtected) {
    warnings.push(
      "Ce créneau empiète sur une plage protégée (cours, travail, transport, repas, sommeil ou événement)."
    );
  }

  return { errors, warnings };
}
