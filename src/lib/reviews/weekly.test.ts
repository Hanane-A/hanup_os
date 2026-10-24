import { describe, expect, it } from "vitest";
import { weeklyNotes } from "./weekly";

const base = {
  tasksCompleted: 3,
  tasksOpen: 1,
  unplacedCount: 0,
  overload: false,
  postponed: 0,
  focusMinutes: 120,
  plannedMinutes: 180,
  actualMinutes: 150,
  won: 0,
  lost: 0,
};

describe("weeklyNotes", () => {
  it("sépare les faits des suggestions et ne parle pas d'échec", () => {
    const notes = weeklyNotes({ ...base, unplacedCount: 2, actualMinutes: 40, plannedMinutes: 200 });
    expect(notes.some((n) => n.kind === "fact")).toBe(true);
    expect(notes.some((n) => n.kind === "suggestion")).toBe(true);
    expect(notes.map((n) => n.text).join(" ").toLowerCase()).not.toMatch(/échec/);
  });

  it("ne transforme pas une semaine calme en problème", () => {
    const notes = weeklyNotes({
      ...base,
      tasksCompleted: 1,
      tasksOpen: 0,
      plannedMinutes: 30,
      actualMinutes: 20,
    });
    expect(notes.map((n) => n.text).join(" ").toLowerCase()).not.toMatch(/échec|insuffisant/);
  });
});
