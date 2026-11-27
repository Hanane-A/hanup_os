"use client";

// Actions sur une expérience active : point d'étape et verdict.
// Le verdict clôture l'expérience et l'inscrit automatiquement au journal de décisions.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const VERDICTS = [
  { value: "continue", label: "Continuer", tone: "border-[#00d678] text-[#00d678]" },
  { value: "adjust", label: "Ajuster", tone: "border-[#ffb020] text-[#ffb020]" },
  { value: "stop", label: "Arrêter", tone: "border-[#ff5a5f] text-[#ff5a5f]" },
] as const;

function localDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export default function ExperimentActions({
  workspaceId,
  userId,
  experiment,
  currentValue,
  suggestion,
  due,
  subject,
}: {
  workspaceId: string;
  userId: string;
  experiment: { id: string; title: string; metricKey: string };
  currentValue: number;
  suggestion: "continue" | "adjust" | "stop";
  due: boolean;
  subject: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "checkin" | "verdict">(due ? "verdict" : "none");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [verdict, setVerdict] = useState<string>(suggestion);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const manual = experiment.metricKey === "manual";

  async function saveCheckin(e: React.FormEvent) {
    e.preventDefault();
    const number = value.trim() === "" ? null : Number(value.replace(",", "."));
    if (number === null && !note.trim()) {
      setError(manual ? "Indique la valeur du jour ou une note." : "Écris une note.");
      return;
    }
    if (number !== null && !Number.isFinite(number)) {
      setError("Valeur invalide.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await createClient()
      .from("experiment_checkins")
      .insert({
        workspace_id: workspaceId,
        experiment_id: experiment.id,
        user_id: userId,
        checkin_date: localDay(),
        value: number,
        note: note.trim() || null,
      });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setValue("");
    setNote("");
    setMode("none");
    router.refresh();
  }

  async function saveVerdict(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Explique ta décision en une phrase : c'est ce qui servira dans 3 mois.");
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("experiments")
      .update({
        status: "closed",
        verdict,
        verdict_reason: reason.trim(),
        final_value: currentValue,
        closed_at: new Date().toISOString(),
      })
      .eq("id", experiment.id);
    if (error) {
      setBusy(false);
      setError(error.message);
      return;
    }
    const label = VERDICTS.find((v) => v.value === verdict)?.label ?? verdict;
    const { error: decisionError } = await supabase.from("decisions").insert({
      workspace_id: workspaceId,
      user_id: userId,
      subject,
      decision: "« " + experiment.title + " » : " + label.toLowerCase(),
      reason: reason.trim(),
      experiment_id: experiment.id,
      review_on: verdict === "stop" ? null : localDay(30),
    });
    setBusy(false);
    if (decisionError) {
      setError("Verdict enregistré, mais la décision n'a pas été notée au journal : " + decisionError.message);
      router.refresh();
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {mode === "none" && (
        <div className="flex gap-2">
          <button type="button" onClick={() => setMode("checkin")} className="mono min-h-[40px] flex-1 rounded border border-[#2c2c30] text-[12px]">
            + Point d&apos;étape
          </button>
          <button type="button" onClick={() => setMode("verdict")} className="mono min-h-[40px] flex-1 rounded border border-[#2c2c30] text-[12px]">
            Trancher
          </button>
        </div>
      )}

      {mode === "checkin" && (
        <form onSubmit={saveCheckin} className="space-y-2 rounded border border-[#2c2c30] bg-[#0d0d0f] p-3">
          {manual && (
            <label className="block text-[12px]">
              Valeur aujourd&apos;hui
              <input inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} className="mono mt-1 w-full" />
            </label>
          )}
          <label className="block text-[12px]">
            Note (ce que tu observes)
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : 2 salons intéressés, rappeler lundi" className="mt-1 w-full" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-[40px] flex-1 rounded bg-gray-900 text-[13px] disabled:opacity-50">
              Enregistrer
            </button>
            <button type="button" onClick={() => setMode("none")} className="min-h-[40px] rounded border border-gray-300 px-3 text-[13px]">
              Annuler
            </button>
          </div>
        </form>
      )}

      {mode === "verdict" && (
        <form onSubmit={saveVerdict} className="space-y-2 rounded border border-[#4a3608] bg-[#1a1408] p-3">
          <p className="mono text-[11px] text-[#ffb020]">{due ? "DATE DE VERDICT ATTEINTE" : "TRANCHER MAINTENANT"}</p>
          <div className="flex gap-2">
            {VERDICTS.map((v) => (
              <button
                key={v.value}
                type="button"
                aria-pressed={verdict === v.value}
                onClick={() => setVerdict(v.value)}
                className={"mono min-h-[40px] flex-1 rounded border text-[12px] " + (verdict === v.value ? v.tone : "border-[#2c2c30] text-[#8f8f89]")}
              >
                {v.label}
                {v.value === suggestion ? " ·" : ""}
              </button>
            ))}
          </div>
          <p className="mono text-[11px] text-[#8f8f89]">Le point marque la suggestion selon les chiffres. La décision reste la tienne.</p>
          <label className="block text-[12px]">
            Pourquoi, en une phrase
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : 3 essais en 2 semaines, on garde ce canal" className="mt-1 w-full" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-[40px] flex-1 rounded bg-gray-900 text-[13px] disabled:opacity-50">
              Clôturer avec ce verdict
            </button>
            {!due && (
              <button type="button" onClick={() => setMode("none")} className="min-h-[40px] rounded border border-gray-300 px-3 text-[13px]">
                Annuler
              </button>
            )}
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
