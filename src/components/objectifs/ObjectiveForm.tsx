"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { HORIZONS } from "@/lib/crm";
import { isMissingColumn } from "@/lib/supabase/errors";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function ObjectiveForm({
  workspaceId,
  userId,
  products,
}: {
  workspaceId: string;
  userId: string;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [horizon, setHorizon] = useState("weekly");
  const [metric, setMetric] = useState("");
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState("");
  const [productId, setProductId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [collective, setCollective] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const row = {
      workspace_id: workspaceId,
      owner_user_id: collective ? null : userId,
      created_by: userId,
      title: title.trim(),
      horizon,
      metric_name: metric.trim() || null,
      target_value: target === "" ? null : Number(target),
      unit: unit.trim() || null,
      product_id: productId || null,
      period_start: start || null,
      period_end: end || null,
    };
    let { error } = await createClient().from("objectives").insert(row);
    if (error && isMissingColumn(error)) {
      if (collective) {
        setLoading(false);
        setError("Un objectif collectif demande la migration 007.");
        return;
      }
      const legacy: Record<string, unknown> = { ...row };
      delete legacy.created_by;
      error = (await createClient().from("objectives").insert(legacy)).error;
    }
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setTitle("");
    setMetric("");
    setTarget("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">
        Objectif
        <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Horizon
        <select value={horizon} onChange={(e) => setHorizon(e.target.value)} className={inputClass}>
          {HORIZONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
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
        Indicateur
        <input value={metric} onChange={(e) => setMetric(e.target.value)} className={inputClass} placeholder="Démonstrations" />
      </label>
      <label className="text-sm font-medium">
        Cible
        <input type="number" min={0} step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Unité
        <input value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Début
        <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Fin
        <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={collective} onChange={(e) => setCollective(e.target.checked)} />
        Objectif collectif de l&apos;espace
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-2">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50 sm:col-span-2">
        {loading ? "Enregistrement..." : "Ajouter l'objectif"}
      </button>
    </form>
  );
}
