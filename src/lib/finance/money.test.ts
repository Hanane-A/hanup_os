import { describe, expect, it } from "vitest";
import {
  accountBalance,
  cashPosition,
  expensesByCategory,
  monthTotals,
  parseEuros,
  shiftMonth,
  type AccountInput,
  type TransactionInput,
} from "./money";

describe("parseEuros", () => {
  it("lit les formats français et anglais", () => {
    expect(parseEuros("12,50")).toBe(1250);
    expect(parseEuros("12.5")).toBe(1250);
    expect(parseEuros("1 234,56")).toBe(123456);
    expect(parseEuros("1.234,56")).toBe(123456);
    expect(parseEuros("1,234.56")).toBe(123456);
    expect(parseEuros("86,40 €")).toBe(8640);
    expect(parseEuros("-3")).toBe(300);
  });
  it("refuse ce qui n'est pas un montant", () => {
    expect(parseEuros("")).toBeNull();
    expect(parseEuros("abc")).toBeNull();
    expect(parseEuros("0")).toBeNull();
    expect(parseEuros("12,555")).toBeNull();
  });
});

const account = (over: Partial<AccountInput> = {}): AccountInput => ({
  id: "a1",
  openingBalanceCents: 100000,
  openingDate: "2026-11-15",
  status: "active",
  scope: "personal",
  ...over,
});

const tx = (over: Partial<TransactionInput>): TransactionInput => ({
  accountId: "a1",
  occurredOn: "2026-11-20",
  amountCents: -1000,
  kind: "normal",
  scope: "personal",
  categoryId: null,
  incomeSourceId: null,
  ...over,
});

describe("accountBalance", () => {
  it("ajoute seulement les opérations à partir de la date de départ", () => {
    const list = [
      tx({ occurredOn: "2026-11-10", amountCents: -5000 }), // avant le départ : ignorée
      tx({ occurredOn: "2026-11-15", amountCents: -2000 }),
      tx({ occurredOn: "2026-11-20", amountCents: 30000 }),
      tx({ accountId: "a2", amountCents: -99999 }),
    ];
    expect(accountBalance(account(), list)).toBe(100000 - 2000 + 30000);
  });
});

describe("cashPosition", () => {
  it("sépare perso et HANUP et ignore les comptes non actifs", () => {
    const accounts = [
      account(),
      account({ id: "a2", scope: "hanup", openingBalanceCents: 5000 }),
      account({ id: "a3", status: "planned", openingBalanceCents: 999 }),
    ];
    expect(cashPosition(accounts, [])).toEqual({ total: 105000, personal: 100000, hanup: 5000 });
  });
});

describe("monthTotals", () => {
  it("exclut les virements et les autres mois", () => {
    const list = [
      tx({ amountCents: 74200 }),
      tx({ amountCents: -8640 }),
      tx({ amountCents: -20000, kind: "transfer" }),
      tx({ amountCents: -1000, occurredOn: "2026-10-31" }),
    ];
    expect(monthTotals(list, "2026-11")).toEqual({ income: 74200, expense: 8640, net: 65560 });
  });
  it("filtre par périmètre", () => {
    const list = [tx({ amountCents: -1000, scope: "hanup" }), tx({ amountCents: -500 })];
    expect(monthTotals(list, "2026-11", "hanup").expense).toBe(1000);
  });
});

describe("expensesByCategory", () => {
  it("trie de la plus grosse catégorie à la plus petite", () => {
    const list = [
      tx({ categoryId: "c1", amountCents: -1000 }),
      tx({ categoryId: "c2", amountCents: -5000 }),
      tx({ categoryId: "c1", amountCents: -500 }),
      tx({ categoryId: "c2", amountCents: 9000 }), // entrée : ignorée
    ];
    expect(expensesByCategory(list, "2026-11")).toEqual([
      { categoryId: "c2", cents: 5000 },
      { categoryId: "c1", cents: 1500 },
    ]);
  });
});

describe("shiftMonth", () => {
  it("passe d'une année à l'autre", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});
