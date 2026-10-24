"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isMissingRelation } from "@/lib/supabase/errors";

export default function FocusTimer({
  workspaceId,
  userId,
  openSession,
  tasks,
}: {
  workspaceId: string;
  userId: string;
  openSession: { id: string; started_at: string; task_id: string | null } | null;
  tasks: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [taskId, setTaskId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function start() {
    setLoading(true);
    setError(null);
    const { error } = await createClient().from("focus_sessions").insert({
      workspace_id: workspaceId,
      user_id: userId,
      task_id: taskId || null,
      started_at: new Date().toISOString(),
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  async function stop() {
    if (!openSession) return;
    setLoading(true);
    setError(null);
    const endedAt = new Date().toISOString();
    const supabase = createClient();
    const { error: entryError } = await supabase.from("time_entries").insert({
      workspace_id: workspaceId,
      user_id: userId,
      task_id: openSession.task_id,
      start_at: openSession.started_at,
      end_at: endedAt,
      entry_source: "timer",
    });
    const { error } = await supabase
      .from("focus_sessions")
      .update({ ended_at: endedAt })
      .eq("id", openSession.id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (entryError && !isMissingRelation(entryError)) {
      setError(entryError.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="rounded border border-gray-200 bg-white p-4">
      <h2 className="font-medium">Chronomètre facultatif</h2>
      <p className="mt-1 text-sm text-gray-600">
        Tu peux saisir le temps à la main. Si les deux existent le même jour, le
        bilan manuel est celui qui compte.
      </p>
      {openSession ? (
        <button
          onClick={stop}
          disabled={loading}
          className="mt-3 rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "Arrêt..." : "Arrêter la session"}
        </button>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Tâche
            <select
              value={taskId}
              onChange={(e) => setTaskId(e.target.value)}
              className="mt-1 block rounded border border-gray-300 px-3 py-2"
            >
              <option value="">Aucune</option>
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={start}
            disabled={loading}
            className="rounded border border-gray-300 px-4 py-2 disabled:opacity-50"
          >
            Démarrer
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
