export type WeeklyFacts = {
  tasksCompleted: number;
  tasksOpen: number;
  unplacedCount: number;
  overload: boolean;
  postponed: number;
  focusMinutes: number;
  plannedMinutes: number | null;
  actualMinutes: number | null;
  won: number;
  lost: number;
};

export type WeeklyNote = { kind: "fact" | "suggestion"; text: string };

/**
 * Les suggestions sont des pistes de réorganisation.
 * Une semaine moins chargée n'est pas décrite comme un échec.
 */
export function weeklyNotes(facts: WeeklyFacts): WeeklyNote[] {
  const notes: WeeklyNote[] = [];
  notes.push({
    kind: "fact",
    text:
      facts.tasksCompleted +
      " tâche" +
      (facts.tasksCompleted > 1 ? "s terminées" : " terminée") +
      ", " +
      facts.tasksOpen +
      " encore ouverte" +
      (facts.tasksOpen > 1 ? "s" : "") +
      ".",
  });
  if (facts.plannedMinutes !== null && facts.actualMinutes !== null) {
    notes.push({
      kind: "fact",
      text:
        "Temps saisi : " +
        facts.actualMinutes +
        " min réalisées pour " +
        facts.plannedMinutes +
        " min prévues.",
    });
  }
  if (facts.won > 0 || facts.lost > 0) {
    notes.push({
      kind: "fact",
      text: facts.won + " opportunité gagnée, " + facts.lost + " perdue.",
    });
  }

  if (facts.unplacedCount > 0) {
    notes.push({
      kind: "suggestion",
      text:
        facts.unplacedCount +
        " tâche" +
        (facts.unplacedCount > 1 ? "s n'ont" : " n'a") +
        " pas trouvé de place. Tu peux réduire une durée, reporter une échéance, ou ouvrir un créneau.",
    });
  }
  if (facts.overload) {
    notes.push({
      kind: "suggestion",
      text: "La charge dépassait la marge prévue pour les imprévus. Garde des trous volontaires la semaine prochaine.",
    });
  }
  if (
    facts.plannedMinutes !== null &&
    facts.actualMinutes !== null &&
    facts.plannedMinutes >= 60 &&
    facts.actualMinutes < facts.plannedMinutes * 0.5
  ) {
    notes.push({
      kind: "suggestion",
      text: "L'écart entre prévu et réalisé est large. Les durées estimées sont peut-être trop basses, ou la semaine trop pleine.",
    });
  }
  if (facts.postponed > facts.tasksCompleted && facts.postponed > 0) {
    notes.push({
      kind: "suggestion",
      text: "Plus de tâches ont été reportées que terminées. Le prochain planning peut en contenir moins.",
    });
  }
  if (
    notes.every((n) => n.kind === "fact") &&
    facts.tasksCompleted > 0 &&
    facts.unplacedCount === 0
  ) {
    notes.push({
      kind: "suggestion",
      text: "Le cadre de cette semaine a tenu. Tu peux le reconduire si les objectifs restent les mêmes.",
    });
  }
  return notes;
}
