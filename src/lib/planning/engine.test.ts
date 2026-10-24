import { describe, expect, it } from "vitest";
import { MINUTE_MS, type Interval } from "./intervals";
import {
  ENGINE_VERSION,
  planTasks,
  type EngineConfig,
  type EngineTask,
} from "./engine";

// Lundi 26 octobre 2026, heures en UTC (= heure de Paris moins 1 h)
const t = (h: number, m = 0) => Date.UTC(2026, 9, 26, h, m);
const slot = (h1: number, h2: number): Interval => ({
  start: t(h1),
  end: t(h2),
});

const cfg: EngineConfig = {
  timeZone: "Europe/Paris",
  now: t(0),
  minBlockMinutes: 30,
  maxBlockMinutes: 120,
  transitionMinutes: 10,
  dailyWorkCapMinutes: 480,
  maxLoadRatio: 0.8,
};

let counter = 0;
const task = (over: Partial<EngineTask>): EngineTask => ({
  id: "task-" + ++counter,
  title: "Tâche",
  priority: 3,
  estimatedMinutes: 60,
  dueAt: null,
  createdAt: counter,
  ...over,
});

describe("planTasks", () => {
  it("place une tâche au début de la plage libre", () => {
    const a = task({ id: "A", estimatedMinutes: 60 });
    const r = planTasks([a], [slot(8, 16)], cfg);
    expect(r.engineVersion).toBe(ENGINE_VERSION);
    expect(r.blocks).toEqual([{ taskId: "A", start: t(8), end: t(9) }]);
    expect(r.unplaced).toEqual([]);
  });

  it("place la tâche la plus prioritaire en premier, avec une transition", () => {
    const a = task({ id: "A", priority: 3 });
    const b = task({ id: "B", priority: 1 });
    const r = planTasks([a, b], [slot(8, 16)], cfg);
    expect(r.blocks[0]).toEqual({ taskId: "B", start: t(8), end: t(9) });
    expect(r.blocks[1]).toEqual({ taskId: "A", start: t(9, 10), end: t(10, 10) });
  });

  it("donne le même résultat quel que soit l'ordre des tâches en entrée", () => {
    const a = task({ id: "A", priority: 2 });
    const b = task({ id: "B", priority: 2 });
    const c = task({ id: "C", priority: 1 });
    const r1 = planTasks([a, b, c], [slot(8, 16)], cfg);
    const r2 = planTasks([c, b, a], [slot(8, 16)], cfg);
    const r3 = planTasks([a, b, c], [slot(8, 16)], cfg);
    expect(r2).toEqual(r1);
    expect(r3).toEqual(r1);
  });

  it("à priorité égale, place d'abord l'échéance la plus proche", () => {
    const a = task({ id: "A", dueAt: t(20) });
    const b = task({ id: "B", dueAt: t(12) });
    const r = planTasks([a, b], [slot(8, 16)], cfg);
    expect(r.blocks[0].taskId).toBe("B");
    expect(r.blocks[1].taskId).toBe("A");
  });

  it("découpe une longue tâche en plusieurs blocs", () => {
    const a = task({ id: "A", estimatedMinutes: 240 });
    const r = planTasks([a], [slot(8, 16)], cfg);
    expect(r.blocks).toEqual([
      { taskId: "A", start: t(8), end: t(10) },
      { taskId: "A", start: t(10, 10), end: t(12, 10) },
    ]);
    expect(r.unplaced).toEqual([]);
  });

  it("ne crée aucun chevauchement et reste dans les plages libres", () => {
    const slots = [slot(8, 12), slot(14, 18)];
    const tasks = [
      task({ id: "A", estimatedMinutes: 150, priority: 1 }),
      task({ id: "B", estimatedMinutes: 90, priority: 2 }),
      task({ id: "C", estimatedMinutes: 200, priority: 3 }),
      task({ id: "D", estimatedMinutes: 45, priority: 4 }),
    ];
    const r = planTasks(tasks, slots, cfg);
    const sorted = [...r.blocks].sort((x, y) => x.start - y.start);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].start).toBeGreaterThanOrEqual(sorted[i - 1].end);
    }
    for (const b of r.blocks) {
      expect(slots.some((s) => b.start >= s.start && b.end <= s.end)).toBe(true);
    }
  });

  it("signale une tâche partiellement placée quand le temps manque", () => {
    const a = task({ id: "A", estimatedMinutes: 180 });
    const r = planTasks([a], [slot(8, 10)], cfg);
    expect(r.blocks).toEqual([{ taskId: "A", start: t(8), end: t(10) }]);
    expect(r.unplaced).toHaveLength(1);
    expect(r.unplaced[0]).toMatchObject({
      taskId: "A",
      placedMinutes: 120,
      remainingMinutes: 60,
      reason: "insufficient_time",
    });
  });

  it("refuse de placer une tâche dont l'échéance précède tout temps libre", () => {
    const a = task({ id: "A", dueAt: t(7) });
    const r = planTasks([a], [slot(8, 16)], cfg);
    expect(r.blocks).toEqual([]);
    expect(r.unplaced[0].reason).toBe("deadline_incompatible");
  });

  it("respecte la capacité de travail quotidienne", () => {
    const a = task({ id: "A", estimatedMinutes: 240 });
    const r = planTasks([a], [slot(8, 16)], { ...cfg, dailyWorkCapMinutes: 120 });
    expect(r.blocks).toEqual([{ taskId: "A", start: t(8), end: t(10) }]);
    expect(r.unplaced[0]).toMatchObject({
      placedMinutes: 120,
      remainingMinutes: 120,
      reason: "daily_capacity_exceeded",
    });
  });

  it("ne place rien avant l'instant présent", () => {
    const a = task({ id: "A", estimatedMinutes: 60 });
    const r = planTasks([a], [slot(8, 16)], { ...cfg, now: t(12) });
    expect(r.blocks).toEqual([{ taskId: "A", start: t(12), end: t(13) }]);
  });

  it("rejette une tâche à durée invalide sans bloquer les autres", () => {
    const bad = task({ id: "BAD", estimatedMinutes: 0 });
    const ok = task({ id: "OK", estimatedMinutes: 60 });
    const r = planTasks([bad, ok], [slot(8, 16)], cfg);
    expect(r.blocks.map((b) => b.taskId)).toEqual(["OK"]);
    expect(r.unplaced[0]).toMatchObject({ taskId: "BAD", reason: "invalid_task" });
  });

  it("avertit d'une surcharge quand la marge pour les imprévus est entamée", () => {
    const a = task({ id: "A", estimatedMinutes: 100 });
    const r = planTasks([a], [slot(8, 10)], cfg);
    expect(r.load.freeMinutes).toBe(120);
    expect(r.load.requestedMinutes).toBe(100);
    expect(r.load.placedMinutes).toBe(100);
    expect(r.warnings.map((w) => w.code)).toEqual(["overload"]);
  });

  it("ne modifie pas les données d'entrée", () => {
    const tasks = [task({ id: "A" }), task({ id: "B", priority: 1 })];
    const slots = [slot(8, 16)];
    const tasksCopy = JSON.parse(JSON.stringify(tasks));
    const slotsCopy = JSON.parse(JSON.stringify(slots));
    planTasks(tasks, slots, cfg);
    expect(tasks).toEqual(tasksCopy);
    expect(slots).toEqual(slotsCopy);
  });

  it("recopie un bloc verrouillé sans le déplacer et place le reste après", () => {
    const a = task({ id: "A", estimatedMinutes: 120 });
    const locked = [{ taskId: "A", start: t(8), end: t(9) }];
    const r = planTasks([a], [slot(8, 16)], { ...cfg, now: t(9) }, locked);
    const kept = r.blocks.find((b) => b.preserved);
    expect(kept).toEqual({ taskId: "A", start: t(8), end: t(9), preserved: true });
    const fresh = r.blocks.filter((b) => !b.preserved);
    expect(fresh).toEqual([{ taskId: "A", start: t(9, 10), end: t(10, 10) }]);
    expect(r.unplaced).toEqual([]);
    expect(fresh[0].start).toBeGreaterThanOrEqual(kept!.end);
  });

  it("ne replace pas une tâche déjà entièrement couverte par un bloc verrouillé", () => {
    const a = task({ id: "A", estimatedMinutes: 60 });
    const r = planTasks(
      [a],
      [slot(8, 16)],
      cfg,
      [{ taskId: "A", start: t(8), end: t(9) }]
    );
    expect(r.blocks).toEqual([
      { taskId: "A", start: t(8), end: t(9), preserved: true },
    ]);
    expect(r.unplaced).toEqual([]);
  });

  it("signale un chevauchement entre blocs verrouillés", () => {
    const r = planTasks(
      [],
      [slot(8, 16)],
      cfg,
      [
        { taskId: "A", start: t(8), end: t(10) },
        { taskId: "B", start: t(9), end: t(11) },
      ]
    );
    expect(r.warnings.map((w) => w.code)).toContain("locked_conflict");
  });

  it("retourne un résultat vide sans tâche", () => {
    const r = planTasks([], [slot(8, 16)], cfg);
    expect(r.blocks).toEqual([]);
    expect(r.unplaced).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.load.freeMinutes).toBe((16 - 8) * 60);
    expect(MINUTE_MS).toBe(60000);
  });
});
