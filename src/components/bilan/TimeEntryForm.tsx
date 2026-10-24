"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function TimeEntryForm({
  workspaceId,
  userId,
  tasks,
}: {
  workspaceId: string;
  userId: string;
  tasks: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [taskId, setTaskId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const startAt = new Date(start);
    const endAt = new Date(end);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      setError("La fin doit être après le début.");
      return;
    }
    setLoading(true);
    setError(null);
    const { error } = await createClient().from("time_entries").insert({
      workspace_id: workspaceId,
      user_id: userId,
      task_id: taskId || null,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      entry_source: "manual",
      notes: notes.trim() || null,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setStart("");
    setEnd("");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="rounded border border-gray-200 bg-white p-4">
      <h2 className="font-medium">Temps saisi</h2>
      <p className="mt-1 text-sm text-gray-600">
        Un créneau qui en chevauche un autre est refusé. Le même jour, un bilan manuel reste prioritaire pour le focus.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Début
          <input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Fin
          <input type="datetime-local" required value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium sm:col-span-2">
          Tâche
          <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className={inputClass}>
            <option value="">Aucune</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium sm:col-span-2">
          Note
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className={inputClass} />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className="mt-3 rounded border border-gray-300 px-4 py-2 disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer le créneau"}
      </button>
    </form>
  );
}
