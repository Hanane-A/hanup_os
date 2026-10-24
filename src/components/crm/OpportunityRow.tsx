"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ACTIVITY_TYPES, STAGES, activityLabel } from "@/lib/crm";
import { formatWhen } from "@/lib/format";
import { isMissingColumn } from "@/lib/supabase/errors";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    "T" +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

type Activity = {
  id: string;
  activity_type: string;
  summary: string;
  happened_at: string;
  next_action: string | null;
};

export default function OpportunityRow({
  workspaceId,
  userId,
  opportunity,
  activities,
  timeZone,
}: {
  workspaceId: string;
  userId: string;
  opportunity: {
    id: string;
    title: string;
    stage: string;
    account_id: string;
    account_name: string;
    product_id: string | null;
    product_name: string | null;
    source: string | null;
    qualification: string | null;
    next_action_at: string | null;
  };
  activities: Activity[];
  timeZone: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(opportunity.title);
  const [stage, setStage] = useState(opportunity.stage);
  const [source, setSource] = useState(opportunity.source ?? "");
  const [qualification, setQualification] = useState(opportunity.qualification ?? "");
  const [nextAt, setNextAt] = useState(toLocalInput(opportunity.next_action_at));
  const [lostReason, setLostReason] = useState("");
  const [type, setType] = useState("contact");
  const [summary, setSummary] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function saveOpportunity(e: React.FormEvent) {
    e.preventDefault();
    if (stage === "perdu" && !lostReason.trim()) {
      setError("Indique le motif de perte.");
      return;
    }
    setLoading(true);
    setError(null);
    const patch = {
      title: title.trim(),
      stage,
      lost_reason: stage === "perdu" ? lostReason.trim() : null,
      source: source.trim() || null,
      qualification: qualification.trim() || null,
      next_action_at: nextAt ? new Date(nextAt).toISOString() : null,
    };
    let { error } = await createClient().from("opportunities").update(patch).eq("id", opportunity.id);
    if (error && isMissingColumn(error)) {
      if (source.trim() || qualification.trim() || nextAt) {
        setLoading(false);
        setError("Canal, qualification et prochaine action demandent la migration 007.");
        return;
      }
      const legacy: Record<string, unknown> = { ...patch };
      delete legacy.source;
      delete legacy.qualification;
      delete legacy.next_action_at;
      error = (await createClient().from("opportunities").update(legacy).eq("id", opportunity.id)).error;
    }
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  async function addActivity(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().from("commercial_activities").insert({
      workspace_id: workspaceId,
      account_id: opportunity.account_id,
      opportunity_id: opportunity.id,
      product_id: opportunity.product_id,
      user_id: userId,
      activity_type: type,
      summary: summary.trim(),
      next_action: nextAction.trim() || null,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setSummary("");
    setNextAction("");
    router.refresh();
  }

  return (
    <li className="space-y-3 px-4 py-4">
      <form onSubmit={saveOpportunity} className="grid gap-3 md:grid-cols-2">
        <div>
          <div className="font-medium">{opportunity.account_name}</div>
          <div className="text-sm text-gray-600">{opportunity.product_name ?? "Sans produit"}</div>
        </div>
        <label className="text-sm font-medium">
          Titre
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
        </label>
        <label className="text-sm font-medium">
          Étape
          <select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}>
            {STAGES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {stage === "perdu" && (
          <label className="text-sm font-medium">
            Motif de perte
            <input value={lostReason} onChange={(e) => setLostReason(e.target.value)} className={inputClass} required />
          </label>
        )}
        <label className="text-sm font-medium">
          Canal
          <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Qualification
          <input value={qualification} onChange={(e) => setQualification(e.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Prochaine action
          <input type="datetime-local" value={nextAt} onChange={(e) => setNextAt(e.target.value)} className={inputClass} />
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <button type="submit" disabled={loading} className="rounded bg-gray-900 px-3 py-2 text-sm text-white disabled:opacity-50">
            Enregistrer
          </button>
          {stage === "gagne" && (
            <a
              href={"/crm?account=" + opportunity.account_id + "&product=" + (opportunity.product_id ?? "")}
              className="rounded border border-gray-300 px-3 py-2 text-sm"
            >
              Créer l&apos;abonnement
            </a>
          )}
        </div>
      </form>
      {activities.length > 0 && (
        <ul className="space-y-1 text-sm text-gray-700">
          {activities.map((activity) => (
            <li key={activity.id}>
              {formatWhen(activity.happened_at, timeZone)} · {activityLabel(activity.activity_type)} · {activity.summary}
              {activity.next_action ? " · prochaine action : " + activity.next_action : ""}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addActivity} className="grid gap-2 md:grid-cols-4">
        <select value={type} onChange={(e) => setType(e.target.value)} className="rounded border border-gray-300 px-2 py-2 text-sm">
          {ACTIVITY_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <input required value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Compte-rendu" className="rounded border border-gray-300 px-2 py-2 text-sm md:col-span-2" />
        <input value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="Prochaine action" className="rounded border border-gray-300 px-2 py-2 text-sm" />
        <button type="submit" disabled={loading} className="rounded border border-gray-300 px-3 py-2 text-sm md:col-span-4">
          Ajouter l&apos;activité
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </li>
  );
}
