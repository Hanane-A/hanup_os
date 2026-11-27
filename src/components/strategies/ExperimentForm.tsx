"use client";

// Création d'une expérience : hypothèse, action, métrique calculée, cible, durée, budget.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ACTIVITY_TYPES } from "@/lib/crm";
import { METRICS } from "@/lib/strategy/metrics";
import { parseEuros } from "@/lib/finance/money";

type Option = { id: string; name: string };

const ACTION_TYPES = ACTIVITY_TYPES.filter((t) => !["response", "note"].includes(t.value));
const DURATIONS = [7, 14, 21, 30];

function localDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export default function ExperimentForm({
  workspaceId,
  userId,
  products,
  sources,
  activeCount,
}: {
  workspaceId: string;
  userId: string;
  products: Option[];
  sources: Option[];
  activeCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [productId, setProductId] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [actionPlan, setActionPlan] = useState("");
  const [metricKey, setMetricKey] = useState("commercial_actions");
  const [activityTypes, setActivityTypes] = useState<string[]>([]);
  const [incomeSourceId, setIncomeSourceId] = useState("");
  const [manualLabel, setManualLabel] = useState("");
  const [target, setTarget] = useState("");
  const [startDate, setStartDate] = useState(localDay());
  const [duration, setDuration] = useState(14);
  const [budgetHours, setBudgetHours] = useState("");
  const [budgetEuros, setBudgetEuros] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const metric = METRICS.find((m) => m.key === metricKey)!;
  const usesProduct = (metric.filters as readonly string[]).includes("product");
  const full = activeCount >= 3;

  if (!open) {
    return (
      <button
        type="button"
        disabled={full}
        onClick={() => setOpen(true)}
        className="min-h-[44px] rounded bg-gray-900 px-4 text-sm disabled:opacity-40"
        title={full ? "Tranche une expérience avant d'en lancer une autre" : undefined}
      >
        {full ? "3 / 3 actives" : "+ Nouvelle expérience"}
      </button>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const targetNumber =
      metricKey === "income_cents" ? parseEuros(target) : Number(target.replace(",", "."));
    if (!title.trim() || !hypothesis.trim()) {
      setError("Donne un titre et une hypothèse.");
      return;
    }
    if (!targetNumber || targetNumber <= 0) {
      setError("Indique une cible supérieure à 0.");
      return;
    }
    const minutes = budgetHours.trim() ? Math.round(Number(budgetHours.replace(",", ".")) * 60) : null;
    const cents = budgetEuros.trim() ? parseEuros(budgetEuros) : null;
    setBusy(true);
    setError(null);
    const filter: Record<string, unknown> = {};
    if (usesProduct && productId) filter.productId = productId;
    if (metricKey === "commercial_actions" && activityTypes.length) filter.activityTypes = activityTypes;
    if (metricKey === "income_cents" && incomeSourceId) filter.incomeSourceId = incomeSourceId;
    const end = new Date(startDate + "T12:00:00");
    end.setDate(end.getDate() + duration - 1);
    const endDate = end.toISOString().slice(0, 10);
    const { error } = await createClient()
      .from("experiments")
      .insert({
        workspace_id: workspaceId,
        owner_user_id: userId,
        title: title.trim(),
        product_id: productId || null,
        hypothesis: hypothesis.trim(),
        action_plan: actionPlan.trim() || null,
        metric_key: metricKey,
        metric_filter: filter,
        metric_label: metricKey === "manual" ? manualLabel.trim() || null : null,
        target_value: targetNumber,
        start_date: startDate,
        end_date: endDate,
        budget_minutes: minutes && minutes > 0 ? minutes : null,
        budget_cents: cents,
      });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setOpen(false);
    setTitle("");
    setHypothesis("");
    setActionPlan("");
    setTarget("");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="panel w-full space-y-3 p-4">
      <h2 className="label">Nouvelle expérience</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          Titre
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. : démarchage des salons en personne" className="mt-1 w-full" />
        </label>
        <label className="block text-sm sm:col-span-2">
          Hypothèse (ce que tu crois)
          <input
            value={hypothesis}
            onChange={(e) => setHypothesis(e.target.value)}
            placeholder="Ex. : la visite en personne convertit mieux que les messages Instagram"
            className="mt-1 w-full"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Action (ce que tu vas faire)
          <input value={actionPlan} onChange={(e) => setActionPlan(e.target.value)} placeholder="Ex. : visiter 20 salons avec une démo sur téléphone" className="mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Produit
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full">
            <option value="">Aucun / tous</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Métrique de réussite
          <select value={metricKey} onChange={(e) => setMetricKey(e.target.value)} className="mt-1 w-full">
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {metricKey === "commercial_actions" && (
        <fieldset>
          <legend className="text-sm">Types comptés (aucun choisi = tous)</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {ACTION_TYPES.map((t) => {
              const on = activityTypes.includes(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setActivityTypes(on ? activityTypes.filter((v) => v !== t.value) : [...activityTypes, t.value])}
                  className={"mono min-h-[36px] rounded border px-2 text-[12px] " + (on ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#b5b5ae]")}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {metricKey === "income_cents" && (
        <label className="block text-sm">
          Source de revenu
          <select value={incomeSourceId} onChange={(e) => setIncomeSourceId(e.target.value)} className="mt-1 w-full">
            <option value="">Toutes</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {metricKey === "manual" && (
        <label className="block text-sm">
          Ce que tu mesures
          <input value={manualLabel} onChange={(e) => setManualLabel(e.target.value)} placeholder="Ex. : abonnés gagnés sur Instagram HANUP Pro" className="mt-1 w-full" />
        </label>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          Seuil de réussite {metricKey === "income_cents" ? "(€)" : metricKey === "focus_minutes" ? "(min)" : ""}
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Ex. : 3" className="mono mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Début
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full" />
        </label>
        <fieldset>
          <legend className="text-sm">Durée</legend>
          <div className="mt-1 flex gap-1">
            {DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={duration === d}
                onClick={() => setDuration(d)}
                className={"mono min-h-[40px] flex-1 rounded border text-[12px] " + (duration === d ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#b5b5ae]")}
              >
                {d} j
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm">
          Budget temps (h, facultatif)
          <input inputMode="decimal" value={budgetHours} onChange={(e) => setBudgetHours(e.target.value)} className="mono mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Budget argent (€, facultatif)
          <input inputMode="decimal" value={budgetEuros} onChange={(e) => setBudgetEuros(e.target.value)} className="mono mt-1 w-full" />
        </label>
      </div>
      {metricKey === "manual" && (
        <p className="mono text-[11px] text-[#8f8f89]">Métrique saisie : tu ajouteras la valeur à chaque point d&apos;étape.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded bg-gray-900 text-sm disabled:opacity-50">
          Lancer l&apos;expérience
        </button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-[48px] rounded border border-gray-300 px-4 text-sm">
          Annuler
        </button>
      </div>
    </form>
  );
}
