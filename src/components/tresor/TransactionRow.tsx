"use client";

// Une ligne d'opération : classement rapide (catégorie ou source), perso / HANUP, suppression confirmée.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Option = { id: string; name: string };

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

export default function TransactionRow({
  tx,
  accountName,
  categories,
  sources,
}: {
  tx: {
    id: string;
    occurredOn: string;
    label: string;
    amountCents: number;
    kind: string;
    scope: string;
    categoryId: string | null;
    incomeSourceId: string | null;
  };
  accountName: string;
  categories: Option[];
  sources: Option[];
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function patch(values: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const { error } = await createClient().from("transactions").update(values).eq("id", tx.id);
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  async function remove() {
    setBusy(true);
    const { error } = await createClient().from("transactions").delete().eq("id", tx.id);
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  const isIncome = tx.amountCents > 0;
  const isTransfer = tx.kind === "transfer";

  return (
    <li className="grid grid-cols-[3.2rem_1fr_auto] items-center gap-x-3 gap-y-1 border-b border-[#17171a] py-2.5 text-sm last:border-0">
      <span className="mono text-[11px] text-[#8f8f89]">{tx.occurredOn.slice(8) + "/" + tx.occurredOn.slice(5, 7)}</span>
      <span className="min-w-0">
        <span className="block truncate">{tx.label}</span>
        <span className="mono flex flex-wrap items-center gap-2 text-[11px] text-[#8f8f89]">
          {accountName}
          {isTransfer ? (
            <span>· virement</span>
          ) : (
            <>
              <select
                aria-label={isIncome ? "Source de revenu" : "Catégorie"}
                disabled={busy}
                value={(isIncome ? tx.incomeSourceId : tx.categoryId) ?? ""}
                onChange={(e) =>
                  patch(isIncome ? { income_source_id: e.target.value || null } : { category_id: e.target.value || null })
                }
                className={
                  "!px-1.5 !py-0.5 text-[11px] " + (((isIncome ? tx.incomeSourceId : tx.categoryId) ?? "") === "" ? "!border-[#4a3608] !text-[#ffb020]" : "")
                }
              >
                <option value="">À classer</option>
                {(isIncome ? sources : categories).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => patch({ scope: tx.scope === "hanup" ? "personal" : "hanup" })}
                className={"rounded border px-1.5 " + (tx.scope === "hanup" ? "border-[#0f3d27] text-[#00d678]" : "border-[#2c2c30]")}
                title="Basculer perso / HANUP"
              >
                {tx.scope === "hanup" ? "HANUP" : "perso"}
              </button>
            </>
          )}
        </span>
        {error && <span className="block text-[11px] text-red-600">{error}</span>}
      </span>
      <span className="text-right">
        <span className={"mono block " + (isTransfer ? "text-[#8f8f89]" : isIncome ? "text-[#00d678]" : "")}>
          {isIncome ? "+" : "−"}
          {euros(Math.abs(tx.amountCents)).replace("-", "")}
        </span>
        {confirming ? (
          <span className="mono flex gap-2 text-[11px]">
            <button type="button" disabled={busy} onClick={remove} className="text-[#ff5a5f]">
              Supprimer
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-[#8f8f89]">
              Non
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="mono text-[11px] text-[#55554f] hover:text-[#ff5a5f]">
            ✕
          </button>
        )}
      </span>
    </li>
  );
}
