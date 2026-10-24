import { describe, expect, it } from "vitest";
import {
  commercialKpis,
  engagementRate,
  focusMinutes,
  monthlyRecurringCents,
  overdueNow,
  productivityKpis,
  realizationKpis,
  revenueKpis,
  type OpportunityInput,
  type SubscriptionInput,
  type TaskInput,
} from "./formulas";
import { periodFrom } from "./periods";

const period = periodFrom("week", "2026-10-26", "Europe/Paris");

const task = (over: Partial<TaskInput>): TaskInput => ({
  status: "todo",
  dueAt: null,
  createdAt: "2026-10-26T08:00:00.000Z",
  updatedAt: "2026-10-26T08:00:00.000Z",
  completedAt: null,
  ...over,
});

describe("productivityKpis", () => {
  it("calcule le taux sans compter les annulées", () => {
    const r = productivityKpis(
      [
        task({ status: "done", completedAt: "2026-10-26T10:00:00.000Z" }),
        task({ status: "todo", dueAt: "2026-10-27T10:00:00.000Z" }),
        task({ status: "cancelled", dueAt: "2026-10-27T10:00:00.000Z" }),
      ],
      period
    );
    expect(r.completed).toBe(1);
    expect(r.denominator).toBe(2);
    expect(r.completionRate).toBe(0.5);
  });

  it("exclut une tâche terminée sans date et le signale", () => {
    const r = productivityKpis(
      [task({ status: "done", completedAt: null, updatedAt: "2026-10-26T10:00:00.000Z" })],
      period
    );
    expect(r.completed).toBe(0);
    expect(r.warnings).toContain("incomplete_completion_dates");
  });

  it("compte le retard actuel, pas seulement celui de la période", () => {
    expect(
      overdueNow(
        [task({ status: "todo", dueAt: "2026-10-01T08:00:00.000Z" })],
        Date.parse("2026-10-26T12:00:00.000Z")
      )
    ).toBe(1);
  });
});

describe("focusMinutes", () => {
  it("ne compte pas deux fois le manuel et le chronomètre", () => {
    const r = focusMinutes(
      [
        {
          userId: "u",
          reviewDate: "2026-10-26",
          plannedMinutes: 60,
          actualMinutes: 50,
          focusMinutes: 40,
        },
      ],
      [{ userId: "u", day: "2026-10-26", minutes: 30 }],
      period
    );
    expect(r.minutes).toBe(40);
    expect(r.warnings).toContain("focus_prefer_manual");
  });
});

describe("commercialKpis", () => {
  const opp = (over: Partial<OpportunityInput>): OpportunityInput => ({
    id: "o",
    accountId: "a",
    productId: null,
    stage: "contacte",
    createdAt: "2026-10-01T08:00:00.000Z",
    wonAt: null,
    lostAt: null,
    ownerUserId: "u",
    ...over,
  });

  it("distingue les comptes uniques des interactions", () => {
    const r = commercialKpis(
      [
        { accountId: "a", type: "contact", happenedAt: "2026-10-26T09:00:00.000Z", userId: "u", productId: null },
        { accountId: "a", type: "contact", happenedAt: "2026-10-26T11:00:00.000Z", userId: "u", productId: null },
        { accountId: "b", type: "response", happenedAt: "2026-10-27T11:00:00.000Z", userId: "u", productId: null },
      ],
      [],
      period
    );
    expect(r.interactions).toBe(3);
    expect(r.uniqueAccounts).toBe(2);
    expect(r.contacts).toBe(1);
    expect(r.responses).toBe(1);
  });

  it("ne calcule pas la conversion avec les opportunités ouvertes", () => {
    const r = commercialKpis(
      [],
      [
        opp({ id: "1", stage: "gagne", wonAt: "2026-10-26T12:00:00.000Z" }),
        opp({ id: "2", stage: "perdu", lostAt: "2026-10-27T12:00:00.000Z" }),
        opp({ id: "3", stage: "demo" }),
      ],
      period
    );
    expect(r.conversionRate).toBe(0.5);
    expect(r.warnings).toContain("conversion_excludes_open");
    expect(r.salesCycleDays).not.toBeNull();
  });
});

describe("revenueKpis", () => {
  const sub = (over: Partial<SubscriptionInput>): SubscriptionInput => ({
    accountId: "a",
    productId: "p",
    status: "active",
    amountCents: 3000,
    currency: "EUR",
    billingInterval: "month",
    startedAt: "2026-09-01",
    cancelledAt: null,
    ...over,
  });

  it("exclut l'essai du MRR et divise l'annuel par 12", () => {
    expect(monthlyRecurringCents(sub({ status: "trial", amountCents: 5000 }))).toBe(0);
    expect(monthlyRecurringCents(sub({ billingInterval: "year", amountCents: 12000 }))).toBe(1000);
    const r = revenueKpis(
      [
        sub({}),
        sub({ accountId: "b", status: "trial", amountCents: 4000 }),
        sub({ accountId: "c", billingInterval: "year", amountCents: 12000 }),
      ],
      [],
      period
    );
    expect(r.mrrCents).toBe(4000);
    expect(r.payingCustomers).toBe(2);
    expect(r.trials).toBe(1);
    expect(r.warnings).toContain("trial_amount_ignored");
    expect(r.cacCents).toBeNull();
    expect(r.collectedRevenueKnown).toBe(false);
    expect(
      monthlyRecurringCents(sub({ amountCents: 3000, discountCents: 500 }))
    ).toBe(2500);
  });

  it("calcule le churn et le CAC sans les présenter comme un encaissement", () => {
    const r = revenueKpis(
      [
        sub({ accountId: "a" }),
        sub({
          accountId: "b",
          status: "cancelled",
          cancelledAt: "2026-10-28",
          startedAt: "2026-10-26",
          amountCents: 2000,
        }),
      ],
      [
        {
          productId: "p",
          periodStart: "2026-10-01",
          periodEnd: "2026-10-31",
          amountCents: 10000,
          currency: "EUR",
        },
      ],
      period
    );
    expect(r.cancellations).toBe(1);
    expect(r.churnRate).toBeCloseTo(1 / 2);
    expect(r.cacCents).toBe(10000);
    expect(r.warnings).toContain("churn_reconstructed");
    expect(r.warnings).toContain("cost_not_prorated");
  });
});

describe("realizationKpis", () => {
  it("exclut annulées et reportées, et sépare à temps et en retard", () => {
    const tasks = [
      task({ status: "done", dueAt: "2026-10-27T18:00:00.000Z", completedAt: "2026-10-27T10:00:00.000Z" }),
      task({ status: "done", dueAt: "2026-10-27T08:00:00.000Z", completedAt: "2026-10-27T12:00:00.000Z" }),
      task({ status: "postponed", dueAt: "2026-10-28T08:00:00.000Z" }),
      task({ status: "cancelled", dueAt: "2026-10-28T08:00:00.000Z" }),
      task({ status: "in_progress", dueAt: "2026-10-28T08:00:00.000Z" }),
    ].map((item, index) => ({ ...item, id: ["a", "b", "c", "d", "e"][index] }));
    const r = realizationKpis(tasks, ["a", "b", "c", "d", "e"]);
    expect(r.completed).toBe(2);
    expect(r.onTime).toBe(1);
    expect(r.late).toBe(1);
    expect(r.postponed).toBe(1);
    expect(r.cancelled).toBe(1);
    expect(r.partial).toBe(1);
    expect(r.eligible).toBe(3);
    expect(r.rate).toBeCloseTo(2 / 3);
  });

  it("ne pénalise pas un bloc sauté dans le respect des engagements", () => {
    expect(
      engagementRate([
        { minutes: 60, state: "done" },
        { minutes: 30, state: "planned" },
        { minutes: 120, state: "excluded" },
      ])
    ).toBeCloseTo(60 / 90);
  });
});
