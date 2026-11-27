"use client";

// Relecture d'une décision : la garder (avec une note) ou la marquer comme remplacée.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function DecisionReview({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function close(status: "reviewed" | "replaced") {
    setBusy(true);
    setError(null);
    const { error } = await createClient()
      .from("decisions")
      .update({ status, review_note: note.trim() || null })
      .eq("id", id);
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mono min-h-[36px] rounded border border-[#4a3608] px-3 text-[12px] text-[#ffb020]">
        Relire
      </button>
    );
  }
  return (
    <div className="w-full space-y-2">
      <input
        autoFocus
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Avec le recul : ce qui s'est passé depuis"
        className="w-full text-[13px]"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => close("reviewed")} className="mono min-h-[40px] flex-1 rounded border border-[#0f3d27] text-[12px] text-[#00d678]">
          Toujours valable
        </button>
        <button type="button" disabled={busy} onClick={() => close("replaced")} className="mono min-h-[40px] flex-1 rounded border border-[#2c2c30] text-[12px] text-[#b5b5ae]">
          Remplacée
        </button>
        <button type="button" onClick={() => setOpen(false)} className="mono min-h-[40px] px-2 text-[12px] text-[#8f8f89]">
          ✕
        </button>
      </div>
      {error && <p className="text-[12px] text-red-600">{error}</p>}
    </div>
  );
}
