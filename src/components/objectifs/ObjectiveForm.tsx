"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { HORIZONS } from "@/lib/crm";
import { isMissingColumn } from "@/lib/supabase/errors";
import { METRICS } from "@/lib/strategy/metrics";
import { parseEuros } from "@/lib/finance/money";

const AUTO_METRICS = METRICS.filter((m) => m.key !== "manual");

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function ObjectiveForm({
  workspaceId,
  userId,
  products,
  sources = [],
}: {
  workspaceId: string;
  userId: string;
  products: { id: string; name: string }[];
  sources?: { id: string; name: string }[];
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
  const [measure, setMeasure] = useState("manual");
  const [incomeSourceId, setIncomeSourceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const auto = measure !== "manual";
    let targetValue: number | null = target === "" ? null : Number(target.replace(",", "."));
    if (auto && measure === "income_cents" && target !== "") targetValue = parseEuros(target);
    if (auto && (!targetValue || targetValue <= 0)) {
      setError("Un objectif calculé automatiquement a besoin d'une cible.");
      return;
    }
    setLoading(true);
    setError(null);
    const metricFilter: Record<string, string> = {};
    if (auto && productId && measure !== "income_cents") metricFilter.productId = productId;
    if (auto && measure === "income_cents" && incomeSourceId) metricFilter.incomeSourceId = incomeSourceId;
    const autoLabel = AUTO_METRICS.find((m) => m.key === measure)?.label ?? null;
    const row = {
      workspace_id: workspaceId,
      owner_user_id: collective ? null : userId,
      created_by: userId,
      title: title.trim(),
      horizon,
      metric_name: auto ? autoLabel : metric.trim() || null,
      target_value: targetValue,
      unit: auto ? (measure === "income_cents" ? "€" : measure === "focus_minutes" ? "min" : null) : unit.trim() || null,
      ...(auto ? { metric_key: measure, metric_filter: metricFilter } : {}),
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
      <label className="text-sm font-medium sm:col-span-2">
        Mesure
        <select value={measure} onChange={(e) => setMeasure(e.target.value)} className={inputClass}>
          <option value="manual">Saisie à la main</option>
          {AUTO_METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              Automatique · {m.label}
            </option>
          ))}
        </select>
      </label>
      {measure === "manual" ? (
        <>
          <label className="text-sm font-medium">
            Indicateur
            <input value={metric} onChange={(e) => setMetric(e.target.value)} className={inputClass} placeholder="Démonstrations" />
          </label>
          <label className="text-sm font-medium">
            Unité
            <input value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass} />
          </label>
        </>
      ) : measure === "income_cents" ? (
        <label className="text-sm font-medium sm:col-span-2">
          Source de revenu
          <select value={incomeSourceId} onChange={(e) => setIncomeSourceId(e.target.value)} className={inputClass}>
            <option value="">Toutes</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="mono text-[11px] text-[#8f8f89] sm:col-span-2">
          Calculé depuis tes données réelles sur la période, filtré par le produit choisi s&apos;il y en a un.
        </p>
      )}
      <label className="text-sm font-medium">
        Cible {measure === "income_cents" ? "(€)" : measure === "focus_minutes" ? "(min)" : ""}
        <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} />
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
