import { describe, expect, it } from "vitest";
import { durationMinutes } from "./intervals";
import { expandRules, zonedToUtc, type RuleInput } from "./recurrence";

const TZ = "Europe/Paris";

const rule = (over: Partial<RuleInput>): RuleInput => ({
  weekday: 1,
  start_time: "09:00:00",
  end_time: "17:00:00",
  valid_from: "2026-01-01",
  valid_until: null,
  rule_type: "school",
  timezone: TZ,
  ...over,
});

describe("zonedToUtc", () => {
  it("applique UTC+1 en hiver", () => {
    expect(zonedToUtc(2026, 10, 26, 9, 0, TZ)).toBe(Date.UTC(2026, 9, 26, 8, 0));
  });

  it("applique UTC+2 en été", () => {
    expect(zonedToUtc(2026, 7, 1, 9, 0, TZ)).toBe(Date.UTC(2026, 6, 1, 7, 0));
  });
});

describe("expandRules", () => {
  it("place un cours du lundi à la bonne heure (hiver)", () => {
    const [occ] = expandRules([rule({})], "2026-10-26", TZ);
    expect(occ.interval.start).toBe(Date.UTC(2026, 9, 26, 8, 0));
    expect(occ.interval.end).toBe(Date.UTC(2026, 9, 26, 16, 0));
  });

  it("dure 9 h la nuit du passage à l'heure d'hiver (25 octobre 2026)", () => {
    const occ = expandRules(
      [rule({ weekday: 6, start_time: "23:00", end_time: "07:00", rule_type: "sleep" })],
      "2026-10-19",
      TZ
    );
    expect(occ).toHaveLength(1);
    expect(durationMinutes(occ[0].interval)).toBe(540);
  });

  it("dure 7 h la nuit du passage à l'heure d'été (29 mars 2026)", () => {
    const occ = expandRules(
      [rule({ weekday: 6, start_time: "23:00", end_time: "07:00", rule_type: "sleep" })],
      "2026-03-23",
      TZ
    );
    expect(occ).toHaveLength(1);
    expect(durationMinutes(occ[0].interval)).toBe(420);
  });

  it("reprend le sommeil de la veille et coupe celui de dimanche soir", () => {
    const occ = expandRules(
      [rule({ weekday: 7, start_time: "23:00", end_time: "07:00", rule_type: "sleep" })],
      "2026-10-26",
      TZ
    );
    expect(occ.map((o) => durationMinutes(o.interval))).toEqual([420, 60]);
  });

  it("ignore une règle expirée avant la semaine", () => {
    const occ = expandRules([rule({ valid_until: "2026-10-25" })], "2026-10-26", TZ);
    expect(occ).toEqual([]);
  });

  it("ignore une règle qui commence après la semaine", () => {
    const occ = expandRules([rule({ valid_from: "2026-11-01" })], "2026-10-26", TZ);
    expect(occ).toEqual([]);
  });
});
