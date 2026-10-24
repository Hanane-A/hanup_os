import { describe, expect, it } from "vitest";
import {
  buildProtectedIntervals,
  validateBlockEdit,
  type BlockRange,
} from "./block-edit";
import type { RuleInput } from "./recurrence";

// Lundi 26 octobre 2026, heures en UTC (= heure de Paris moins 1 h)
const t = (h: number, m = 0) => Date.UTC(2026, 9, 26, h, m);
const NOW = t(0);

const block = (id: string, h1: number, h2: number): BlockRange => ({
  id,
  start: t(h1),
  end: t(h2),
});

describe("validateBlockEdit", () => {
  it("accepte un déplacement valide sans conflit", () => {
    const r = validateBlockEdit(block("A", 8, 9), [block("A", 6, 7)], [], NOW);
    expect(r).toEqual({ errors: [], warnings: [] });
  });

  it("refuse une fin avant le début", () => {
    const r = validateBlockEdit(block("A", 10, 9), [], [], NOW);
    expect(r.errors).toHaveLength(1);
  });

  it("refuse un bloc trop court", () => {
    const r = validateBlockEdit(
      { id: "A", start: t(8), end: t(8, 10) },
      [],
      [],
      NOW
    );
    expect(r.errors[0]).toContain("minimum");
  });

  it("refuse un bloc trop long", () => {
    const r = validateBlockEdit(block("A", 6, 15), [], [], NOW);
    expect(r.errors[0]).toContain("maximum");
  });

  it("refuse un bloc placé dans le passé", () => {
    const r = validateBlockEdit(block("A", 8, 9), [], [], t(12));
    expect(r.errors[0]).toContain("passé");
  });

  it("refuse un chevauchement avec un autre bloc", () => {
    const r = validateBlockEdit(
      block("A", 8, 10),
      [block("B", 9, 11)],
      [],
      NOW
    );
    expect(r.errors[0]).toContain("chevauche");
  });

  it("accepte deux blocs qui se touchent et ignore l'ancienne position du bloc", () => {
    const r = validateBlockEdit(
      block("A", 9, 10),
      [block("A", 9, 10), block("B", 10, 11)],
      [],
      NOW
    );
    expect(r.errors).toEqual([]);
  });

  it("avertit quand le créneau empiète sur une plage protégée", () => {
    const r = validateBlockEdit(
      block("A", 8, 10),
      [],
      [{ start: t(9), end: t(12) }],
      NOW
    );
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(1);
  });
});

describe("buildProtectedIntervals", () => {
  it("garde les plages protégées et les événements confirmés, pas les autres", () => {
    const rule = (over: Partial<RuleInput>): RuleInput => ({
      weekday: 1,
      start_time: "09:00",
      end_time: "12:00",
      valid_from: "2026-01-01",
      valid_until: null,
      rule_type: "school",
      timezone: "Europe/Paris",
      ...over,
    });
    const result = buildProtectedIntervals(
      [
        rule({}),
        rule({ rule_type: "available", start_time: "18:00", end_time: "22:00" }),
      ],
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
      "2026-10-26",
      "Europe/Paris"
    );
    expect(result).toEqual([
      { start: t(8), end: t(11) },
      { start: t(13), end: t(14) },
    ]);
  });
});
