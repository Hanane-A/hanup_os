import { describe, expect, it } from "vitest";
import type { TransactionInput } from "./money";
import { revenueReport, runwayMonths, shiftMinutes, type SourceInfo } from "./revenue";

const fridayEvening = [{ weekday: 5, startTime: "18:00:00", endTime: "23:00:00", validFrom: "2026-01-01", validUntil: null }];

describe("shiftMinutes", () => {
  it("compte les 4 vendredis de novembre 2026", () => {
    expect(shiftMinutes("2026-11", "2026-11-30", fridayEvening, new Map())).toBe(4 * 300);
  });
  it("s'arrête au jour demandé", () => {
    expect(shiftMinutes("2026-11", "2026-11-20", fridayEvening, new Map())).toBe(3 * 300);
  });
  it("gère un créneau qui passe minuit", () => {
    const late = [{ ...fridayEvening[0], startTime: "20:00", endTime: "01:00" }];
    expect(shiftMinutes("2026-11", "2026-11-06", late, new Map())).toBe(300);
  });
  it("un événement de travail remplace le créneau récurrent du jour", () => {
    expect(shiftMinutes("2026-11", "2026-11-30", fridayEvening, new Map([["2026-11-13", 120]]))).toBe(3 * 300 + 120);
  });
});

const tx = (over: Partial<TransactionInput>): TransactionInput => ({
  accountId: "a",
  occurredOn: "2026-11-10",
  amountCents: 1000,
  kind: "normal",
  scope: "personal",
  categoryId: null,
  incomeSourceId: null,
  ...over,
});

const sources: SourceInfo[] = [
  { id: "job", name: "Job étudiant", kind: "job", countsAsActivity: true, hoursSource: "shifts", productId: null, status: "active" },
  { id: "tips", name: "Pourboires", kind: "job", countsAsActivity: true, hoursSource: "shifts", productId: null, status: "active" },
  { id: "apl", name: "APL", kind: "aid", countsAsActivity: false, hoursSource: "none", productId: null, status: "active" },
  { id: "desk", name: "HANUP Desk", kind: "business", countsAsActivity: true, hoursSource: "product_time", productId: "p1", status: "active" },
];

describe("revenueReport", () => {
  const transactions = [
    tx({ incomeSourceId: "job", amountCents: 74200 }),
    tx({ incomeSourceId: "tips", amountCents: 9600 }),
    tx({ incomeSourceId: "apl", amountCents: 28000 }),
    tx({ incomeSourceId: "desk", amountCents: 2000 }),
    tx({ amountCents: 500 }),
    tx({ incomeSourceId: "job", amountCents: 70000, occurredOn: "2026-10-05" }),
    tx({ amountCents: -5000, kind: "transfer" }),
  ];
  const report = revenueReport({
    transactions,
    sources,
    month: "2026-11",
    shiftMinutesInMonth: 1200,
    productMinutesInMonth: new Map([["p1", 240]]),
  });

  it("sépare activité, aides et non classé", () => {
    expect(report.activityTotal).toBe(85800);
    expect(report.aidTotal).toBe(28000);
    expect(report.unclassified).toBe(500);
  });
  it("calcule le € par heure de chaque source", () => {
    expect(report.rows.find((r) => r.id === "job")?.centsPerHour).toBe(3710);
    expect(report.rows.find((r) => r.id === "desk")?.centsPerHour).toBe(500);
    expect(report.jobPerHour).toBe(4190);
  });
  it("n'inclut pas les aides dans la dépendance", () => {
    expect(report.rows.find((r) => r.id === "apl")?.share).toBeNull();
    expect(report.dependence?.name).toBe("Job étudiant");
  });
  it("garde l'historique sur 6 mois", () => {
    expect(report.rows.find((r) => r.id === "job")?.history).toEqual([0, 0, 0, 0, 70000, 74200]);
  });
});

describe("runwayMonths", () => {
  it("divise le cash par la dépense moyenne des 3 derniers mois complets", () => {
    const spend = [
      tx({ amountCents: -60000, occurredOn: "2026-10-03" }),
      tx({ amountCents: -30000, occurredOn: "2026-09-03" }),
      tx({ amountCents: -99999, occurredOn: "2026-11-03" }), // mois en cours : ignoré
    ];
    expect(runwayMonths(90000, spend, "2026-11")).toBe(2);
  });
  it("renvoie null sans historique de dépenses", () => {
    expect(runwayMonths(1000, [], "2026-11")).toBeNull();
  });
});
