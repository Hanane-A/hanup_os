"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { TASK_STATUSES } from "@/lib/tasks";

export default function TaskStatusSelect({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("tasks")
      .update({ status: next })
      .eq("id", id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div>
      <select
        aria-label="Statut"
        value={status}
        disabled={loading}
        onChange={(e) => change(e.target.value)}
        className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
      >
        {TASK_STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
