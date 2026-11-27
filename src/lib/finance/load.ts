// Chargement des données d'argent côté serveur (Trésor, Cockpit, Revenus).
import type { AppContext } from "@/lib/workspace";
import { isMissingRelation } from "@/lib/supabase/errors";
import type { AccountInput, TransactionInput } from "@/lib/finance/money";

export type FinanceAccount = AccountInput & {
  name: string;
  institution: string | null;
  kind: string;
  lowBalanceAlertCents: number | null;
};

export type FinanceTransaction = TransactionInput & {
  id: string;
  label: string;
  notes: string | null;
  source: string;
};

export type Category = { id: string; name: string; direction: string };
export type IncomeSource = {
  id: string;
  name: string;
  kind: string;
  productId: string | null;
  countsAsActivity: boolean;
  hoursSource: string;
  status: string;
};

export type FinanceData = {
  ready: boolean; // false si la migration 008 n'est pas appliquée
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  categories: Category[];
  sources: IncomeSource[];
};

const PAGE = 1000; // limite de lignes renvoyées par Supabase à chaque requête

export async function loadFinance(ctx: AppContext): Promise<FinanceData> {
  const { supabase, user, workspace } = ctx;
  const empty: FinanceData = { ready: false, accounts: [], transactions: [], categories: [], sources: [] };

  let accountsRes = await supabase
    .from("finance_accounts")
    .select("id, name, institution, kind, scope, opening_balance_cents, opening_date, status, low_balance_alert_cents")
    .eq("user_id", user.id)
    .order("created_at");
  if (isMissingRelation(accountsRes.error)) return empty;

  // Première ouverture : on crée les comptes, catégories et sources de départ.
  if (!accountsRes.error && (accountsRes.data ?? []).length === 0) {
    await supabase.rpc("seed_finance_defaults", { p_workspace: workspace.id });
    accountsRes = await supabase
      .from("finance_accounts")
      .select("id, name, institution, kind, scope, opening_balance_cents, opening_date, status, low_balance_alert_cents")
      .eq("user_id", user.id)
      .order("created_at");
  }

  const [categoriesRes, sourcesRes] = await Promise.all([
    supabase
      .from("transaction_categories")
      .select("id, name, direction")
      .eq("user_id", user.id)
      .order("sort_order")
      .order("name"),
    supabase
      .from("income_sources")
      .select("id, name, kind, product_id, counts_as_activity, hours_source, status")
      .eq("user_id", user.id)
      .order("sort_order")
      .order("name"),
  ]);

  // Toutes les opérations, page par page (au-delà de 1000 lignes, Supabase coupe).
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, account_id, occurred_on, amount_cents, label, category_id, income_source_id, scope, kind, notes, source")
      .eq("user_id", user.id)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error || !data) break;
    rows.push(...data);
    if (data.length < PAGE) break;
  }

  return {
    ready: true,
    accounts: (accountsRes.data ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      institution: a.institution,
      kind: a.kind,
      scope: a.scope,
      status: a.status,
      openingBalanceCents: Number(a.opening_balance_cents),
      openingDate: a.opening_date,
      lowBalanceAlertCents: a.low_balance_alert_cents === null ? null : Number(a.low_balance_alert_cents),
    })),
    transactions: rows.map((t) => ({
      id: t.id as string,
      accountId: t.account_id as string,
      occurredOn: t.occurred_on as string,
      amountCents: Number(t.amount_cents),
      label: t.label as string,
      categoryId: (t.category_id as string | null) ?? null,
      incomeSourceId: (t.income_source_id as string | null) ?? null,
      scope: t.scope as string,
      kind: t.kind as string,
      notes: (t.notes as string | null) ?? null,
      source: t.source as string,
    })),
    categories: (categoriesRes.data ?? []).map((c) => ({ id: c.id, name: c.name, direction: c.direction })),
    sources: (sourcesRes.data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      productId: s.product_id,
      countsAsActivity: s.counts_as_activity,
      hoursSource: s.hours_source,
      status: s.status,
    })),
  };
}
