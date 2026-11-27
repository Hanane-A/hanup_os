"use client";

// Noter une décision : quoi, pourquoi, sur quel sujet, et quand la relire.
// Utilisé dans la page Décisions et dans la capture rapide.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function localDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

const REVIEWS = [
  { value: 0, label: "Pas de relecture" },
  { value: 30, label: "Dans 30 jours" },
  { value: 90, label: "Dans 3 mois" },
];

export default function DecisionForm({
  workspaceId,
  userId,
  subjects,
  onSaved,
}: {
  workspaceId: string;
  userId: string;
  subjects: string[];
  onSaved?: (summary: string) => void;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState(subjects[0] ?? "Général");
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!decision.trim()) {
      setError("Écris la décision.");
      return;
    }
    if (!reason.trim()) {
      setError("Ajoute la raison : c'est elle qui comptera dans 3 mois.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await createClient()
      .from("decisions")
      .insert({
        workspace_id: workspaceId,
        user_id: userId,
        decided_on: localDay(),
        subject: subject.trim() || "Général",
        decision: decision.trim(),
        reason: reason.trim(),
        review_on: review ? localDay(review) : null,
      });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDecision("");
    setReason("");
    router.refresh();
    onSaved?.("Décision notée" + (review ? ", relecture dans " + (review === 30 ? "30 jours." : "3 mois.") : "."));
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <label className="block text-sm">
        Sujet
        <input list="decision-subjects" value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full" />
        <datalist id="decision-subjects">
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <label className="block text-sm">
        Décision
        <input autoFocus value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="Ex. : arrêter les messages Instagram pour Desk" className="mt-1 w-full" />
      </label>
      <label className="block text-sm">
        Pourquoi
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : 0 réponse sur 40 messages, la visite marche mieux" className="mt-1 w-full" />
      </label>
      <fieldset>
        <legend className="text-sm">Relire</legend>
        <div className="mt-1 flex gap-2">
          {REVIEWS.map((r) => (
            <button
              key={r.value}
              type="button"
              aria-pressed={review === r.value}
              onClick={() => setReview(r.value)}
              className={"mono min-h-[40px] flex-1 rounded border text-[12px] " + (review === r.value ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#b5b5ae]")}
            >
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
        Noter la décision
      </button>
    </form>
  );
}
