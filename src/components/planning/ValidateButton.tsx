"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ValidateButton({ planId }: { planId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function validate() {
    if (
      !window.confirm(
        "Valider ce planning ? Il ne pourra plus être modifié, seulement remplacé par une nouvelle version."
      )
    ) {
      return;
    }
    setLoading(true);
    setError(null);
    const { error } = await createClient().rpc("validate_weekly_plan", {
      p_plan_id: planId,
    });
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
        onClick={validate}
        disabled={loading}
        className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Validation..." : "Valider ce planning"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
