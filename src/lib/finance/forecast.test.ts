import { describe, expect, it } from "vitest";
import type { TransactionInput } from "./money";
import {
  budgetStatus,
  detectRecurring,
  forecast,
  monthlyEquivalent,
  nextMonthlyDate,
  occurrences,
  type RecurringItem,
} from "./forecast";

const item = (over: Partial<RecurringItem> = {}): RecurringItem => ({
  id: "r",
  label: "Loyer",
  amountCents: -40000,
  frequency: "monthly",
  nextDate: "2026-01-31",
  active: true,
  ...over,
});

describe("occurrences", () => {
  it("ramène le 31 au dernier jour des mois courts", () => {
    expect(occurrences(item(), "2026-01-01", "2026-04-30")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
  it("gère les fréquences hebdomadaire et annuelle", () => {
    expect(occurrences(item({ frequency: "weekly", nextDate: "2026-11-02" }), "2026-11-27", "2026-12-15")).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    expect(occurrences(item({ frequency: "yearly", nextDate: "2026-03-01" }), "2026-11-27", "2027-12-31")).toEqual(["2027-03-01"]);
  });
  it("ignore une récurrence désactivée", () => {
    expect(occurrences(item({ active: false }), "2026-01-01", "2026-12-31")).toEqual([]);
  });
  it("calcule l'équivalent mensuel", () => {
    expect(monthlyEquivalent(item({ frequency: "yearly", amountCents: -12000 }))).toBe(-1000);
  });
});

describe("forecast", () => {
  it("trouve le point bas et le solde à 30 jours", () => {
    const f = forecast(
      50000,
      [item({ nextDate: "2026-12-05" }), item({ label: "Salaire", amountCents: 74000, nextDate: "2026-12-10" })],
      "2026-11-27",
      30
    );
    expect(f.low).toEqual({ day: "2026-12-05", balance: 10000 });
    expect(f.at30).toBe(84000);
    expect(f.upcoming).toHaveLength(2);
  });
  it("ne compte pas une échéance du jour même", () => {
    expect(forecast(100, [item({ nextDate: "2026-11-27" })], "2026-11-27", 3).at30).toBe(100);
  });
});

const tx = (over: Partial<TransactionInput & { label: string }>): TransactionInput & { label: string } => ({
  accountId: "a",
  occurredOn: "2026-11-10",
  amountCents: -1000,
  kind: "normal",
  scope: "personal",
  categoryId: "c",
  incomeSourceId: null,
  label: "x",
  ...over,
});

describe("budgetStatus", () => {
  it("projette la dépense à la fin du mois", () => {
    const [line] = budgetStatus([{ categoryId: "c", limitCents: 10000 }], [tx({ amountCents: -6000 })], "2026-11", 15);
    expect(line.spentCents).toBe(6000);
    expect(line.projectedCents).toBe(12000);
    expect(line.status).toBe("warn");
  });
  it("signale un budget dépassé ou tenu", () => {
    expect(budgetStatus([{ categoryId: "c", limitCents: 5000 }], [tx({ amountCents: -6000 })], "2026-11", 30)[0].status).toBe("over");
    expect(budgetStatus([{ categoryId: "c", limitCents: 50000 }], [tx({ amountCents: -6000 })], "2026-11", 15)[0].status).toBe("ok");
  });
});

describe("detectRecurring", () => {
  it("repère un prélèvement mensuel et ignore les montants variables ou déjà suivis", () => {
    const found = detectRecurring(
      [
        tx({ label: "PRLV SEPA NETFLIX 123", amountCents: -1349, occurredOn: "2026-10-05" }),
        tx({ label: "PRLV SEPA NETFLIX 456", amountCents: -1349, occurredOn: "2026-11-05" }),
        tx({ label: "CB LIDL", amountCents: -2000, occurredOn: "2026-11-03" }),
        tx({ label: "CB LIDL", amountCents: -5000, occurredOn: "2026-10-03" }),
        tx({ label: "Spotify", amountCents: -1099, occurredOn: "2026-10-01" }),
        tx({ label: "Spotify", amountCents: -1099, occurredOn: "2026-11-01" }),
      ],
      ["Spotify"]
    );
    expect(found.map((s) => s.label)).toEqual(["PRLV SEPA NETFLIX 456"]);
    expect(found[0].dayOfMonth).toBe(5);
  });
});

describe("nextMonthlyDate", () => {
  it("donne la prochaine échéance, ramenée à la fin du mois si besoin", () => {
    expect(nextMonthlyDate(5, "2026-11-27")).toBe("2026-12-05");
    expect(nextMonthlyDate(31, "2026-11-27")).toBe("2026-11-30");
    expect(nextMonthlyDate(31, "2026-12-31")).toBe("2027-01-31");
  });
});
