import Link from "next/link";
import AutoSubmitForm from "@/components/ui/AutoSubmitForm";
import OpportunityRow from "@/components/crm/OpportunityRow";
import ProspectForm from "@/components/crm/ProspectForm";
import ProspectImport from "@/components/crm/ProspectImport";
import SubscriptionForm from "@/components/crm/SubscriptionForm";
import MigrationNotice from "@/components/MigrationNotice";
import { STAGES, stageLabel, subscriptionLabel } from "@/lib/crm";
import { formatEuros } from "@/lib/format";
import { pipelineSnapshot, revenueKpis, type SubscriptionInput } from "@/lib/kpi/formulas";
import { periodFrom } from "@/lib/kpi/periods";
import { isMissingColumn, isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";
import { currentTimeMs } from "@/lib/clock";
import { dayKey } from "@/lib/format";

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string; product?: string; account?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const today = dayKey(currentTimeMs(), workspace.timezone);
  const period = periodFrom("month", today, workspace.timezone);

  const [accountsRes, opportunitiesRes, activitiesRes, productsRes, subscriptionsRes, contactsRes] =
    await Promise.all([
      supabase.from("accounts").select("id, name, kind").order("name"),
      supabase.from("opportunities").select("id, title, stage, account_id, product_id, created_at, source, qualification, next_action_at").order("updated_at", { ascending: false }),
      supabase.from("commercial_activities").select("id, opportunity_id, activity_type, summary, happened_at, next_action").order("happened_at", { ascending: false }),
      supabase.from("products").select("id, name, slug").eq("status", "active").order("name"),
      supabase.from("subscriptions").select("id, account_id, product_id, status, amount_cents, discount_cents, currency, billing_interval, started_at, cancelled_at"),
      supabase.from("contacts").select("id, account_id, name, email"),
    ]);

  if (isMissingColumn(opportunitiesRes.error) || isMissingColumn(subscriptionsRes.error)) {
    const [legacyOpportunities, legacySubscriptions] = await Promise.all([
      isMissingColumn(opportunitiesRes.error)
        ? supabase.from("opportunities").select("id, title, stage, account_id, product_id, created_at").order("updated_at", { ascending: false })
        : Promise.resolve(opportunitiesRes),
      isMissingColumn(subscriptionsRes.error)
        ? supabase.from("subscriptions").select("id, account_id, product_id, status, amount_cents, currency, billing_interval, started_at, cancelled_at")
        : Promise.resolve(subscriptionsRes),
    ]);
    if (isMissingColumn(opportunitiesRes.error)) {
      opportunitiesRes.data = legacyOpportunities.error
        ? null
        : (legacyOpportunities.data ?? []).map((row) => ({
            ...row,
            source: null,
            qualification: null,
            next_action_at: null,
          }));
      opportunitiesRes.error = legacyOpportunities.error;
    }
    if (isMissingColumn(subscriptionsRes.error)) {
      subscriptionsRes.data = legacySubscriptions.error
        ? null
        : (legacySubscriptions.data ?? []).map((row) => ({ ...row, discount_cents: 0 }));
      subscriptionsRes.error = legacySubscriptions.error;
    }
  }

  if (isMissingRelation(accountsRes.error) || isMissingRelation(opportunitiesRes.error)) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">CRM commercial</h1>
        <MigrationNotice />
      </div>
    );
  }

  const accounts = accountsRes.data ?? [];
  const products = productsRes.data ?? [];
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const productName = new Map(products.map((product) => [product.id, product.name]));
  const q = (params.q ?? "").trim().toLowerCase();
  const opportunities = (opportunitiesRes.data ?? []).filter((row) => {
    if (params.stage && row.stage !== params.stage) return false;
    if (params.product && row.product_id !== params.product) return false;
    if (!q) return true;
    return (
      row.title.toLowerCase().includes(q) ||
      (accountName.get(row.account_id) ?? "").toLowerCase().includes(q)
    );
  });
  const activities = activitiesRes.data ?? [];
  const subscriptions: SubscriptionInput[] = (subscriptionsRes.data ?? []).map((row) => ({
    accountId: row.account_id,
    productId: row.product_id,
    status: row.status,
    amountCents: row.amount_cents,
    discountCents: row.discount_cents,
    currency: row.currency,
    billingInterval: row.billing_interval,
    startedAt: row.started_at,
    cancelledAt: row.cancelled_at,
  }));
  const revenue = revenueKpis(subscriptions, [], period);
  const pipeline = pipelineSnapshot(
    (opportunitiesRes.data ?? []).map((row) => ({
      id: row.id,
      accountId: row.account_id,
      productId: row.product_id,
      stage: row.stage,
      createdAt: row.created_at,
      wonAt: null,
      lostAt: null,
      ownerUserId: user.id,
    }))
  );

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow">Commercial</p>
        <h1 className="mt-1">CRM</h1>
        <p className="mt-1 text-sm text-[#5c6b80]">
          {revenue.payingCustomers} client{revenue.payingCustomers > 1 ? "s" : ""} payant{revenue.payingCustomers > 1 ? "s" : ""} · MRR saisi {formatEuros(revenue.mrrCents)}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        {STAGES.map((stage, index) => (
          <Link href={"/crm?stage=" + stage.value} key={stage.value} className="block min-w-0 rounded border border-gray-200 bg-white p-3" style={{ borderTop: "4px solid " + ["#6b8cff", "#00d678", "#ffb020", "#ff6a4d", "#ff5c9a"][index % 5] }}>
            <div className="text-2xl font-semibold">{pipeline[stage.value] ?? 0}</div>
            <div className="text-xs font-medium leading-snug text-[#5c6b80]">{stage.label}</div>
          </Link>
        ))}
      </div>

      <AutoSubmitForm className="flex flex-wrap gap-2">
        <input name="q" defaultValue={params.q ?? ""} placeholder="Rechercher" className="rounded border border-gray-300 px-3 py-2" />
        <select name="stage" defaultValue={params.stage ?? ""} className="rounded border border-gray-300 px-3 py-2">
          <option value="">Toutes les étapes</option>
          {Object.keys(pipeline).concat(["identifie", "a_contacter", "contacte", "reponse", "qualifie", "rdv", "demo", "essai", "gagne", "perdu"]).filter((value, index, list) => list.indexOf(value) === index).map((stage) => (
            <option key={stage} value={stage}>
              {stageLabel(stage)} ({pipeline[stage] ?? 0})
            </option>
          ))}
        </select>
        <select name="product" defaultValue={params.product ?? ""} className="rounded border border-gray-300 px-3 py-2">
          <option value="">Tous les produits</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
        <button className="rounded border border-gray-300 px-3 py-2">Chercher</button>
      </AutoSubmitForm>

      <details className="panel p-4">
        <summary className="cursor-pointer font-semibold">+ Ajouter un prospect</summary>
        <div className="mt-4">
          <ProspectForm workspaceId={workspace.id} userId={user.id} products={products} />
        </div>
      </details>

      {opportunities.length === 0 ? (
        <p className="text-gray-600">Aucune opportunité ne correspond. Ajoute un prospect pour commencer.</p>
      ) : (
        <ul className="divide-y rounded border border-gray-200 bg-white">
          {opportunities.map((opportunity) => (
            <OpportunityRow
              key={opportunity.id}
              workspaceId={workspace.id}
              userId={user.id}
              timeZone={workspace.timezone}
              opportunity={{
                id: opportunity.id,
                title: opportunity.title,
                stage: opportunity.stage,
                account_id: opportunity.account_id,
                account_name: accountName.get(opportunity.account_id) ?? "Compte",
                product_id: opportunity.product_id,
                product_name: opportunity.product_id ? productName.get(opportunity.product_id) ?? null : null,
                source: opportunity.source ?? null,
                qualification: opportunity.qualification ?? null,
                next_action_at: opportunity.next_action_at ?? null,
              }}
              activities={activities.filter((activity) => activity.opportunity_id === opportunity.id)}
            />
          ))}
        </ul>
      )}


      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Abonnements</h2>
        {(subscriptionsRes.data ?? []).length === 0 ? (
          <p className="text-sm text-gray-600">Aucun abonnement saisi.</p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white text-sm">
            {(subscriptionsRes.data ?? []).map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                <span>
                  {accountName.get(row.account_id) ?? "Compte"} · {row.product_id ? productName.get(row.product_id) : "Sans produit"}
                </span>
                <span>
                  {subscriptionLabel(row.status)} · {formatEuros(row.amount_cents)} / {row.billing_interval === "year" ? "an" : "mois"}
                  {row.discount_cents > 0 ? " · remise " + formatEuros(row.discount_cents) : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded border border-gray-200 bg-white p-4">
          <SubscriptionForm
            workspaceId={workspace.id}
            accounts={accounts}
            products={products}
            defaultAccount={params.account ?? ""}
            defaultProduct={params.product && accounts.some(() => true) ? params.product ?? "" : ""}
          />
        </div>
        <p className="text-sm text-gray-600">
          Un client est un compte qui a une opportunité gagnée ou un abonnement payant. Le même compte n&apos;est pas compté deux fois.
        </p>
      </section>

      <details className="panel p-4">
        <summary className="cursor-pointer font-semibold">Importer des prospects (CSV)</summary>
        <div className="mt-4">
          <ProspectImport
            workspaceId={workspace.id}
            userId={user.id}
            products={products}
            existingNames={accounts.map((account) => account.name)}
          />
        </div>
      </details>

      {contactsRes.data && contactsRes.data.length > 0 && (
        <p className="text-sm text-gray-600">
          {contactsRes.data.length} interlocuteur{contactsRes.data.length > 1 ? "s" : ""} rattaché{contactsRes.data.length > 1 ? "s" : ""} à un compte.{" "}
          <Link href="/performance" className="underline">Voir les indicateurs</Link>
        </p>
      )}
    </div>
  );
}
