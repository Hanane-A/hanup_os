import { describe, expect, it } from "vitest";
import {
  BOOST_RULES,
  currentStreak,
  daysBetween,
  isShiftDay,
  previousRecord,
  scoreDay,
  type DayScore,
} from "./score";

const base = {
  day: "2026-11-27",
  completedTaskPriorities: [] as number[],
  focusMinutes: 0,
  commercialActions: 0,
  reviewFilled: false,
  shiftDay: false,
};

describe("scoreDay", () => {
  it("compte 15 points pour une priorité haute et 10 sinon", () => {
    const s = scoreDay({ ...base, completedTaskPriorities: [1, 2, 3, 4] });
    expect(s.breakdown.tasks).toBe(15 + 15 + 10 + 10);
  });

  it("donne 1 point par tranche de 5 minutes de focus, plafonné à 60", () => {
    expect(scoreDay({ ...base, focusMinutes: 59 }).breakdown.focus).toBe(11);
    expect(scoreDay({ ...base, focusMinutes: 600 }).breakdown.focus).toBe(BOOST_RULES.focusPointsCap);
  });

  it("additionne actions commerciales et bilan", () => {
    const s = scoreDay({ ...base, commercialActions: 3, reviewFilled: true });
    expect(s.breakdown.commercial).toBe(15);
    expect(s.breakdown.review).toBe(10);
    expect(s.points).toBe(25);
  });

  it("gagne à 50 points en jour normal et à 30 en jour de shift", () => {
    const day = { ...base, completedTaskPriorities: [3, 3, 3] }; // 30 points
    expect(scoreDay(day).won).toBe(false);
    expect(scoreDay({ ...day, shiftDay: true }).won).toBe(true);
    expect(scoreDay({ ...day, completedTaskPriorities: [3, 3, 3, 3, 3] }).won).toBe(true);
  });
});

function scored(day: string, points: number, threshold = 50): DayScore {
  return {
    day,
    points,
    threshold,
    won: points >= threshold,
    shiftDay: threshold === 30,
    breakdown: { tasks: points, focus: 0, commercial: 0, review: 0 },
  };
}

describe("currentStreak", () => {
  const map = (list: DayScore[]) => new Map(list.map((s) => [s.day, s]));

  it("compte les jours gagnés consécutifs jusqu'à aujourd'hui", () => {
    const m = map([scored("2026-11-25", 60), scored("2026-11-26", 55), scored("2026-11-27", 70)]);
    expect(currentStreak(m, "2026-11-27")).toBe(3);
  });

  it("ne casse pas la série si aujourd'hui n'est pas encore gagné", () => {
    const m = map([scored("2026-11-25", 60), scored("2026-11-26", 55), scored("2026-11-27", 10)]);
    expect(currentStreak(m, "2026-11-27")).toBe(2);
  });

  it("s'arrête au premier jour perdu", () => {
    const m = map([scored("2026-11-24", 60), scored("2026-11-25", 20), scored("2026-11-26", 55)]);
    expect(currentStreak(m, "2026-11-27")).toBe(1);
  });
});

describe("previousRecord", () => {
  it("ignore le jour courant", () => {
    const list = [scored("2026-11-25", 80), scored("2026-11-26", 40), scored("2026-11-27", 95)];
    expect(previousRecord(list, "2026-11-27")).toBe(80);
  });
});

describe("isShiftDay", () => {
  const rules = [{ weekday: 5, validFrom: "2026-11-01", validUntil: null }]; // vendredi
  it("reconnaît un vendredi couvert par la règle", () => {
    expect(isShiftDay("2026-11-27", rules, new Set())).toBe(true);
  });
  it("ignore une règle pas encore valide", () => {
    expect(isShiftDay("2026-10-30", rules, new Set())).toBe(false);
  });
  it("reconnaît un événement de travail ponctuel", () => {
    expect(isShiftDay("2026-11-26", rules, new Set(["2026-11-26"]))).toBe(true);
  });
});

describe("daysBetween", () => {
  it("inclut les deux bornes", () => {
    expect(daysBetween("2026-11-25", "2026-11-27")).toEqual(["2026-11-25", "2026-11-26", "2026-11-27"]);
  });
});
