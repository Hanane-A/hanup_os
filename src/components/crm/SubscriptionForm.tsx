"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SUBSCRIPTION_STATUSES } from "@/lib/crm";
import { isMissingColumn } from "@/lib/supabase/errors";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function SubscriptionForm({
  workspaceId,
  accounts,
  products,
  defaultAccount,
  defaultProduct,
}: {
  workspaceId: string;
  accounts: { id: string; name: string }[];
  products: { id: string; name: string }[];
  defaultAccount: string;
  defaultProduct: string;
}) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(defaultAccount);
  const [productId, setProductId] = useState(defaultProduct);
  const [status, setStatus] = useState("trial");
  const [amount, setAmount] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [source, setSource] = useState("");
  const [interval, setInterval] = useState("month");
  const [started, setStarted] = useState(new Date().toISOString().slice(0, 10));
  const [cancelled, setCancelled] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if ((status === "cancelled" || status === "expired") && !cancelled) {
      setError("Une fin d'abonnement a besoin d'une date.");
      return;
    }
    const cents = Math.round(Number(amount) * 100);
    const discountCents = Math.round(Number(discount) * 100);
    if (!Number.isFinite(cents) || cents < 0 || !Number.isFinite(discountCents) || discountCents < 0) {
      setError("Montant invalide.");
      return;
    }
    setLoading(true);
    setError(null);
    const row = {
      workspace_id: workspaceId,
      account_id: accountId,
      product_id: productId || null,
      status,
      amount_cents: cents,
      discount_cents: discountCents,
      source: source.trim() || null,
      billing_interval: interval,
      started_at: started,
      cancelled_at: status === "cancelled" || status === "expired" ? cancelled : null,
    };
    let { error } = await createClient().from("subscriptions").insert(row);
    if (error && isMissingColumn(error)) {
      if (discountCents > 0 || source.trim() || status === "paused" || status === "expired") {
        setLoading(false);
        setError("Remise, origine, pause et expiration demandent la migration 007.");
        return;
      }
      const legacy: Record<string, unknown> = { ...row };
      delete legacy.discount_cents;
      delete legacy.source;
      error = (await createClient().from("subscriptions").insert(legacy)).error;
    }
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <p className="text-sm text-gray-600 sm:col-span-2">
        Montant récurrent saisi. Ce n&apos;est pas un encaissement : aucun paiement n&apos;est connecté.
      </p>
      <label className="text-sm font-medium">
        Client
        <select required value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputClass}>
          <option value="">Choisir</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Produit
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputClass}>
          <option value="">Aucun</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Statut
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
          {SUBSCRIPTION_STATUSES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Montant par période (€)
        <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Remise par période (€)
        <input type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Origine
        <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Période
        <select value={interval} onChange={(e) => setInterval(e.target.value)} className={inputClass}>
          <option value="month">Mois</option>
          <option value="year">Année</option>
        </select>
      </label>
      <label className="text-sm font-medium">
        Début
        <input type="date" required value={started} onChange={(e) => setStarted(e.target.value)} className={inputClass} />
      </label>
      {(status === "cancelled" || status === "expired") && (
        <label className="text-sm font-medium">
          Date de résiliation
          <input type="date" required value={cancelled} onChange={(e) => setCancelled(e.target.value)} className={inputClass} />
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-2">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading || !accountId} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer l'abonnement"}
      </button>
    </form>
  );
}
