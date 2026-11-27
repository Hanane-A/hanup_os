"use client";

// Plafond mensuel d'une catégorie : fixer, modifier ou retirer.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { parseEuros } from "@/lib/finance/money";

export default function BudgetEditor({
  workspaceId,
  userId,
  categoryId,
  limitCents,
}: {
  workspaceId: string;
  userId: string;
  categoryId: string;
  limitCents: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(limitCents ? String(Math.round(limitCents / 100)) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    let result;
    if (value.trim() === "") {
      result = await supabase.from("budgets").delete().eq("category_id", categoryId).eq("user_id", userId);
    } else {
      const cents = parseEuros(value);
      if (cents === null) {
        setBusy(false);
        setError("Montant invalide");
        return;
      }
      result = await supabase
        .from("budgets")
        .upsert(
          { workspace_id: workspaceId, user_id: userId, category_id: categoryId, monthly_limit_cents: cents },
          { onConflict: "workspace_id,user_id,category_id" }
        );
    }
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mono min-h-[32px] text-[11px] text-[#8f8f89] hover:text-[#00d678]">
        {limitCents ? "Modifier" : "+ Plafond"}
      </button>
    );
  }
  return (
    <form onSubmit={save} className="flex items-center gap-1">
      <input
        autoFocus
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="€ / mois"
        aria-label="Plafond mensuel en euros (vide pour retirer)"
        className="mono !w-24 !px-2 !py-1 text-[12px]"
      />
      <button type="submit" disabled={busy} className="mono min-h-[32px] px-2 text-[11px] text-[#00d678]">
        OK
      </button>
      <button type="button" onClick={() => setOpen(false)} className="mono min-h-[32px] px-1 text-[11px] text-[#8f8f89]">
        ✕
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </form>
  );
}
