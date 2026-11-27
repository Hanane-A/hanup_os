import { describe, expect, it } from "vitest";
import { computeMetric, evaluate, formatMetricValue, objectiveWindow, successRate, type MetricData } from "./metrics";

const data: MetricData = {
  activities: [
    { day: "2026-11-20", type: "meeting", productId: "desk" },
    { day: "2026-11-21", type: "message", productId: "pro" },
    { day: "2026-11-22", type: "note", productId: "desk" },
    { day: "2026-11-01", type: "call", productId: "desk" },
  ],
  opportunities: [
    { id: "o1", day: "2026-11-20", productId: "desk" },
    { id: "o2", day: "2026-11-21", productId: "desk" },
    { id: "o3", day: "2026-10-01", productId: "pro" },
  ],
  stageEvents: [
    { opportunityId: "o1", toStage: "essai", day: "2026-11-22" },
    { opportunityId: "o1", toStage: "essai", day: "2026-11-23" },
    { opportunityId: "o3", toStage: "essai", day: "2026-11-22" },
    { opportunityId: "o2", toStage: "gagne", day: "2026-11-25" },
  ],
  tasks: [
    { id: "t1", productId: "desk", doneDay: "2026-11-21" },
    { id: "t2", productId: null, doneDay: "2026-11-21" },
    { id: "t3", productId: "desk", doneDay: null },
  ],
  sessions: [
    { taskId: "t1", day: "2026-11-21", minutes: 45 },
    { taskId: "t2", day: "2026-11-21", minutes: 30 },
    { taskId: null, day: "2026-11-21", minutes: 20 },
  ],
  incomes: [
    { day: "2026-11-21", cents: 2000, incomeSourceId: "s1" },
    { day: "2026-11-22", cents: 500, incomeSourceId: "s2" },
  ],
};
const from = "2026-11-15";
const to = "2026-11-30";

describe("computeMetric", () => {
  it("compte les actions commerciales sans les notes ni les réponses", () => {
    expect(computeMetric("commercial_actions", {}, from, to, data)).toBe(2);
    expect(computeMetric("commercial_actions", { productId: "desk" }, from, to, data)).toBe(1);
    expect(computeMetric("commercial_actions", { activityTypes: ["message"] }, from, to, data)).toBe(1);
  });
  it("compte prospects, essais et clients gagnés par produit, une seule fois par opportunité", () => {
    expect(computeMetric("new_prospects", { productId: "desk" }, from, to, data)).toBe(2);
    expect(computeMetric("trials_started", {}, from, to, data)).toBe(2);
    expect(computeMetric("trials_started", { productId: "desk" }, from, to, data)).toBe(1);
    expect(computeMetric("deals_won", { productId: "desk" }, from, to, data)).toBe(1);
  });
  it("compte tâches et focus, filtrés par produit", () => {
    expect(computeMetric("tasks_done", { productId: "desk" }, from, to, data)).toBe(1);
    expect(computeMetric("focus_minutes", { productId: "desk" }, from, to, data)).toBe(45);
    expect(computeMetric("focus_minutes", {}, from, to, data)).toBe(95);
  });
  it("additionne les revenus d'une source", () => {
    expect(computeMetric("income_cents", { incomeSourceId: "s1" }, from, to, data)).toBe(2000);
  });
  it("prend la dernière valeur saisie jusqu'à la fin de période", () => {
    const manual = [
      { day: "2026-11-20", value: 22 },
      { day: "2026-11-25", value: 31 },
      { day: "2026-12-05", value: 99 },
    ];
    expect(computeMetric("manual", {}, from, to, data, manual)).toBe(31);
  });
});

describe("evaluate", () => {
  it("compare la progression au temps écoulé", () => {
    const e = evaluate(2, 3, "2026-11-20", "2026-12-03", "2026-11-27");
    expect(e.state).toBe("on_track");
    expect(e.daysLeft).toBe(6);
    expect(evaluate(0, 3, "2026-11-20", "2026-12-03", "2026-11-30").state).toBe("behind");
    expect(evaluate(3, 3, "2026-11-20", "2026-12-03", "2026-11-30").state).toBe("reached");
  });
  it("demande un verdict après la date de fin et propose une décision", () => {
    const e = evaluate(1, 3, "2026-11-20", "2026-12-03", "2026-12-04");
    expect(e.state).toBe("due");
    expect(e.suggestion).toBe("stop");
    expect(evaluate(2, 3, "2026-11-20", "2026-12-03", "2026-12-04").suggestion).toBe("adjust");
  });
});

describe("successRate et format", () => {
  it("calcule le taux de réussite", () => {
    expect(successRate([{ verdict: "continue" }, { verdict: "stop" }])).toBe(0.5);
    expect(successRate([])).toBeNull();
  });
  it("formate le temps en heures", () => {
    expect(formatMetricValue("focus_minutes", 95)).toBe("1 h 35");
  });
});


describe("objectiveWindow", () => {
  it("borne la période à aujourd'hui et part de la création sans date de début", () => {
    expect(objectiveWindow("2026-11-01", "2026-12-31", "2026-10-20", "2026-11-27")).toEqual({ from: "2026-11-01", to: "2026-11-27" });
    expect(objectiveWindow(null, "2026-11-15", "2026-11-03", "2026-11-27")).toEqual({ from: "2026-11-03", to: "2026-11-15" });
  });
});
