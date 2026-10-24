"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function DeleteRuleButton({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm("Supprimer cette plage ?")) return;
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("availability_rules")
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
    <div>
      <button
        onClick={remove}
        disabled={loading}
        className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50"
      >
        Supprimer
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
