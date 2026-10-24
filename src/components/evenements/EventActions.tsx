"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function EventActions({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelled = status === "cancelled";

  async function toggle() {
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("calendar_events")
      .update({ status: cancelled ? "confirmed" : "cancelled" })
      .eq("id", id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  async function remove() {
    if (!window.confirm("Supprimer cet événement ?")) return;
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("calendar_events")
      .delete()
      .eq("id", id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="shrink-0">
      <div className="flex gap-2">
        <button
          onClick={toggle}
          disabled={loading}
          className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50"
        >
          {cancelled ? "Réactiver" : "Annuler"}
        </button>
        <button
          onClick={remove}
          disabled={loading}
          className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50"
        >
          Supprimer
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
