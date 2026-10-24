import { describe, expect, it } from "vitest";
import { totalMinutes } from "./intervals";
import { buildFreeIntervals, weekWindow } from "./free-time";
import type { RuleInput } from "./recurrence";

const TZ = "Europe/Paris";
const WEEK = "2026-10-26"; // lundi, heure d'hiver (UTC+1)
const t = (h: number, m = 0) => Date.UTC(2026, 9, 26, h, m);

const rule = (over: Partial<RuleInput>): RuleInput => ({
  weekday: 1,
  start_time: "09:00",
  end_time: "17:00",
  valid_from: "2026-01-01",
  valid_until: null,
  rule_type: "school",
  timezone: TZ,
  ...over,
});

describe("weekWindow", () => {
  it("couvre exactement 7 jours en heure d'hiver", () => {
    const w = weekWindow(WEEK, TZ);
    expect((w.end - w.start) / 60000).toBe(7 * 24 * 60);
  });
});

describe("buildFreeIntervals", () => {
  it("sans règle disponible, toute la semaine est libre hors plages protégées", () => {
    const free = buildFreeIntervals([rule({})], [], WEEK, TZ);
    expect(totalMinutes(free)).toBe(7 * 24 * 60 - 8 * 60);
  });

  it("avec une règle disponible, seules ces plages sont candidates", () => {
    const free = buildFreeIntervals(
      [rule({ rule_type: "available", start_time: "08:00", end_time: "18:00" })],
      [],
      WEEK,
      TZ
    );
    expect(free).toEqual([{ start: t(7), end: t(17) }]);
  });

  it("retire l'école des plages disponibles", () => {
    const free = buildFreeIntervals(
      [
        rule({ rule_type: "available", start_time: "08:00", end_time: "18:00" }),
        rule({ rule_type: "school", start_time: "09:00", end_time: "12:00" }),
      ],
      [],
      WEEK,
      TZ
    );
    expect(free).toEqual([
      { start: t(7), end: t(8) },
      { start: t(11), end: t(17) },
    ]);
  });

  it("retire les événements confirmés et ignore les annulés", () => {
    const rules = [
      rule({ rule_type: "available", start_time: "08:00", end_time: "18:00" }),
    ];
    const free = buildFreeIntervals(
      rules,
      [
        {
          start_at: "2026-10-26T13:00:00Z",
          end_at: "2026-10-26T14:00:00Z",
          status: "confirmed",
        },
        {
          start_at: "2026-10-26T15:00:00Z",
          end_at: "2026-10-26T16:00:00Z",
          status: "cancelled",
        },
      ],
      WEEK,
      TZ
    );
    expect(free).toEqual([
      { start: t(7), end: t(13) },
      { start: t(14), end: t(17) },
    ]);
  });

  it("n'est pas influencé par l'ordre des règles", () => {
    const a = rule({ rule_type: "available", start_time: "08:00", end_time: "18:00" });
    const b = rule({ rule_type: "school", start_time: "09:00", end_time: "12:00" });
    expect(buildFreeIntervals([a, b], [], WEEK, TZ)).toEqual(
      buildFreeIntervals([b, a], [], WEEK, TZ)
    );
  });
});
