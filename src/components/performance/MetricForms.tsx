"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

type Definition = { key: string; label: string };
type Product = { id: string; name: string; kpi_definitions: Definition[] };

export function RecordEventForm({
  workspaceId,
  userId,
  products,
}: {
  workspaceId: string;
  userId: string;
  products: Product[];
}) {
  const router = useRouter();
  const withKeys = products.filter((product) => product.kpi_definitions.length > 0);
  const [productId, setProductId] = useState(withKeys[0]?.id ?? "");
  const product = withKeys.find((item) => item.id === productId);
  const [eventKey, setEventKey] = useState(product?.kpi_definitions[0]?.key ?? "");
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (withKeys.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        Aucun produit n&apos;a d&apos;indicateurs spécifiques. Ajoute les données initiales ou renseigne les définitions du produit.
      </p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error: insertError } = await createClient().from("product_events").insert({
      workspace_id: workspaceId,
      product_id: productId,
      event_key: eventKey,
      occurred_on: day,
      quantity,
      recorded_by: userId,
    });
    setLoading(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
      <label className="text-sm font-medium">
        Produit
        <select
          value={productId}
          onChange={(e) => {
            const next = withKeys.find((item) => item.id === e.target.value);
            setProductId(e.target.value);
            setEventKey(next?.kpi_definitions[0]?.key ?? "");
          }}
          className={inputClass}
        >
          {withKeys.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Indicateur
        <select value={eventKey} onChange={(e) => setEventKey(e.target.value)} className={inputClass}>
          {(product?.kpi_definitions ?? []).map((definition) => (
            <option key={definition.key} value={definition.key}>
              {definition.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Date
        <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Quantité
        <input type="number" min={1} max={10000} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm text-red-600 sm:col-span-4">{error}</p>}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Ajouter"}
      </button>
    </form>
  );
}

export function CostForm({
  workspaceId,
  products,
}: {
  workspaceId: string;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [productId, setProductId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(cents) || cents < 0) {
      setError("Montant invalide.");
      return;
    }
    setLoading(true);
    setError(null);
    const { error: insertError } = await createClient().from("acquisition_costs").insert({
      workspace_id: workspaceId,
      product_id: productId || null,
      period_start: start,
      period_end: end,
      amount_cents: cents,
    });
    setLoading(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setAmount("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
      <label className="text-sm font-medium">
        Produit
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputClass}>
          <option value="">Tous</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Début
        <input type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Fin
        <input type="date" required value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Coût (€)
        <input type="number" min={0} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm text-red-600 sm:col-span-4">{error}</p>}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer le coût"}
      </button>
    </form>
  );
}
