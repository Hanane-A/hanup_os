// Calculs d'argent : purs, sans React ni Supabase, testés dans money.test.ts.
// Convention : montants en centimes ; positif = entrée, négatif = sortie.

export type AccountInput = {
  id: string;
  openingBalanceCents: number;
  openingDate: string; // AAAA-MM-JJ
  status: string; // active | planned | archived
  scope: string; // personal | hanup
};

export type TransactionInput = {
  accountId: string;
  occurredOn: string; // AAAA-MM-JJ
  amountCents: number;
  kind: string; // normal | transfer
  scope: string;
  categoryId: string | null;
  incomeSourceId: string | null;
};

// "12,50" · "12.5" · "1 234,56" · "1.234,56" → 1250 · 1250 · 123456 · 123456
// Renvoie un montant positif en centimes, ou null si la saisie n'est pas un montant valide.
export function parseEuros(input: string): number | null {
  let s = input.trim().replace(/[\s  €]/g, "").replace(/^[+-]/, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    // le dernier séparateur est le séparateur décimal, l'autre sert aux milliers
    const decimal = lastComma > lastDot ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    s = s.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma >= 0) {
    s = s.replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 ? cents : null;
}

// Solde d'un compte : solde de départ + opérations datées à partir de la date de départ.
// Les opérations plus anciennes (historique importé) ne changent pas le solde.
export function accountBalance(account: AccountInput, transactions: TransactionInput[]): number {
  return transactions.reduce(
    (sum, tx) =>
      tx.accountId === account.id && tx.occurredOn >= account.openingDate ? sum + tx.amountCents : sum,
    account.openingBalanceCents
  );
}

export function cashPosition(accounts: AccountInput[], transactions: TransactionInput[]) {
  let total = 0;
  let personal = 0;
  let hanup = 0;
  for (const account of accounts) {
    if (account.status !== "active") continue;
    const balance = accountBalance(account, transactions);
    total += balance;
    if (account.scope === "hanup") hanup += balance;
    else personal += balance;
  }
  return { total, personal, hanup };
}

export function inMonth(day: string, month: string): boolean {
  return day.slice(0, 7) === month;
}

// Totaux d'un mois (AAAA-MM). Les virements entre mes comptes sont exclus.
export function monthTotals(transactions: TransactionInput[], month: string, scope?: "personal" | "hanup") {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.kind !== "normal" || !inMonth(tx.occurredOn, month)) continue;
    if (scope && tx.scope !== scope) continue;
    if (tx.amountCents > 0) income += tx.amountCents;
    else expense += -tx.amountCents;
  }
  return { income, expense, net: income - expense };
}

// Dépenses du mois par catégorie, triées de la plus grosse à la plus petite.
export function expensesByCategory(transactions: TransactionInput[], month: string) {
  const totals = new Map<string | null, number>();
  for (const tx of transactions) {
    if (tx.kind !== "normal" || tx.amountCents >= 0 || !inMonth(tx.occurredOn, month)) continue;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) - tx.amountCents);
  }
  return [...totals.entries()]
    .map(([categoryId, cents]) => ({ categoryId, cents }))
    .sort((a, b) => b.cents - a.cents);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function formatMonthLabel(month: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(month + "-01T00:00:00Z")
  );
}
