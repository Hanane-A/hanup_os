"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ObjectiveActions({
  id,
  current,
  target,
  status,
  auto = false,
  autoReached = false,
}: {
  id: string;
  current: number;
  target: number | null;
  status: string;
  auto?: boolean;
  autoReached?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function save(nextStatus?: string) {
    setLoading(true);
    setError(null);
    const currentValue = Number(value);
    const { error } = await createClient()
      .from("objectives")
      .update({
        current_value: Number.isFinite(currentValue) ? currentValue : 0,
        status:
          nextStatus ??
          (target !== null && currentValue >= target ? "achieved" : status),
      })
      .eq("id", id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  if (auto) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="mono text-[11px] text-[#8f8f89]">Calculé automatiquement</span>
        {autoReached && (
          <button onClick={() => save("achieved")} disabled={loading} className="rounded border border-gray-300 px-3 py-1 text-sm">
            Clore comme atteint
          </button>
        )}
        <button onClick={() => save("archived")} disabled={loading} className="rounded border border-gray-300 px-3 py-1 text-sm">
          Archiver
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-sm">
        Actuel
        <input
          type="number"
          min={0}
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="ml-2 w-24 rounded border border-gray-300 px-2 py-1"
        />
      </label>
      <button onClick={() => save()} disabled={loading} className="rounded border border-gray-300 px-3 py-1 text-sm">
        Enregistrer
      </button>
      <button onClick={() => save("archived")} disabled={loading} className="rounded border border-gray-300 px-3 py-1 text-sm">
        Archiver
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
