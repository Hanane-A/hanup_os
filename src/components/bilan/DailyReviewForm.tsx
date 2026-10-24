"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

type TaskRow = {
  id: string;
  title: string;
  estimated: number;
  done: boolean;
  originalDone: boolean;
  actual: number;
};

export default function DailyReviewForm({
  workspaceId,
  userId,
  reviewDate,
  plannedMinutes,
  tasks,
  initial,
}: {
  workspaceId: string;
  userId: string;
  reviewDate: string;
  plannedMinutes: number;
  tasks: TaskRow[];
  initial: {
    actual: number;
    focus: number;
    commercial: string;
    blockers: string;
    variance: string;
    energy: string;
    lesson: string;
    tomorrow: string;
  };
}) {
  const router = useRouter();
  const [rows, setRows] = useState(tasks);
  const [actual, setActual] = useState(initial.actual);
  const [focus, setFocus] = useState(initial.focus);
  const [commercial, setCommercial] = useState(initial.commercial);
  const [blockers, setBlockers] = useState(initial.blockers);
  const [variance, setVariance] = useState(initial.variance);
  const [energy, setEnergy] = useState(initial.energy);
  const [lesson, setLesson] = useState(initial.lesson);
  const [tomorrow, setTomorrow] = useState(initial.tomorrow);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function update(id: string, patch: Partial<TaskRow>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setSaved(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSaved(false);
    const supabase = createClient();
    const { data: review, error: reviewError } = await supabase
      .from("daily_reviews")
      .upsert(
        {
          workspace_id: workspaceId,
          user_id: userId,
          review_date: reviewDate,
          planned_minutes: plannedMinutes,
          actual_minutes: actual,
          focus_minutes: focus,
          commercial_actions: commercial.trim() || null,
          blockers: blockers.trim() || null,
          variance_reason: variance.trim() || null,
          energy: energy ? Number(energy) : null,
          lesson: lesson.trim() || null,
          tomorrow_priority: tomorrow.trim() || null,
        },
        { onConflict: "workspace_id,user_id,review_date" }
      )
      .select("id")
      .single();
    if (reviewError || !review) {
      setError(reviewError?.message ?? "Enregistrement impossible.");
      setLoading(false);
      return;
    }

    if (rows.length > 0) {
      const { error: itemsError } = await supabase.from("daily_review_items").upsert(
        rows.map((row) => ({
          workspace_id: workspaceId,
          review_id: review.id,
          task_id: row.id,
          actual_minutes: row.actual,
          completed: row.done,
        })),
        { onConflict: "review_id,task_id" }
      );
      if (itemsError) {
        setError(itemsError.message);
        setLoading(false);
        return;
      }
      for (const row of rows) {
        if (row.done === row.originalDone) continue;
        const { error: taskError } = await supabase
          .from("tasks")
          .update({ status: row.done ? "done" : "todo" })
          .eq("id", row.id);
        if (taskError) {
          setError(taskError.message);
          setLoading(false);
          return;
        }
      }
    }

    setLoading(false);
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-gray-600">
        Temps planifié aujourd&apos;hui : {plannedMinutes} min. Une nouvelle
        sauvegarde met à jour le même bilan, sans créer de doublon.
      </p>
      {rows.length > 0 && (
        <ul className="divide-y rounded border border-gray-200">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <label className="flex flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={row.done}
                  onChange={(e) => update(row.id, { done: e.target.checked })}
                />
                <span>{row.title}</span>
              </label>
              <label className="text-sm text-gray-600">
                Réel
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={row.actual}
                  onChange={(e) => update(row.id, { actual: Number(e.target.value) })}
                  className="ml-2 w-20 rounded border border-gray-300 px-2 py-1"
                />
                min
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Temps réel total (min)
          <input
            type="number"
            min={0}
            required
            value={actual}
            onChange={(e) => setActual(Number(e.target.value))}
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Focus (min)
          <input
            type="number"
            min={0}
            required
            value={focus}
            onChange={(e) => setFocus(Number(e.target.value))}
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Énergie (facultatif)
          <select value={energy} onChange={(e) => setEnergy(e.target.value)} className={inputClass}>
            <option value="">Non renseignée</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(
        [
          ["commercial", "Actions commerciales", commercial, setCommercial],
          ["blockers", "Blocages", blockers, setBlockers],
          ["variance", "Motif d'écart", variance, setVariance],
          ["lesson", "Leçon de la journée", lesson, setLesson],
          ["tomorrow", "Priorité de demain", tomorrow, setTomorrow],
        ] as const
      ).map(([id, label, value, setter]) => (
        <label key={id} className="block text-sm font-medium">
          {label}
          <input
            value={value}
            onChange={(e) => setter(e.target.value)}
            className={inputClass}
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-green-700">
          Bilan enregistré.
        </p>
      )}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Enregistrement..." : "Clôturer la journée"}
      </button>
    </form>
  );
}
