"use client";

// Saisie d'une dépense, d'un revenu ou d'un virement entre mes comptes.
// Utilisé dans la page Trésor et dans la capture rapide.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { parseEuros } from "@/lib/finance/money";

type Option = { id: string; name: string };
export type TxType = "expense" | "income" | "transfer";

function todayKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export default function TransactionForm({
  workspaceId,
  userId,
  accounts,
  categories,
  sources,
  initialType = "expense",
  allowTransfer = true,
  source = "manual",
  onSaved,
}: {
  workspaceId: string;
  userId: string;
  accounts: (Option & { scope: string })[];
  categories: Option[];
  sources: Option[];
  initialType?: TxType;
  allowTransfer?: boolean;
  source?: "manual" | "capture";
  onSaved?: (summary: string) => void;
}) {
  const router = useRouter();
  const [type, setType] = useState<TxType>(initialType);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [day, setDay] = useState(todayKey());
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(accounts[1]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [hanup, setHanup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (accounts.length === 0) {
    return <p className="mono text-[12px] text-[#8f8f89]">Aucun compte actif. Active un compte dans le Trésor.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseEuros(amount);
    if (cents === null) {
      setError("Montant invalide. Exemple : 12,50");
      return;
    }
    if (type !== "transfer" && !label.trim()) {
      setError("Ajoute un libellé.");
      return;
    }
    if (type === "transfer" && accountId === toAccountId) {
      setError("Choisis deux comptes différents.");
      return;
    }
    setLoading(true);
    setError(null);
    const base = { workspace_id: workspaceId, user_id: userId, occurred_on: day, source };
    const account = accounts.find((a) => a.id === accountId);
    const scope = hanup || account?.scope === "hanup" ? "hanup" : "personal";
    let rows: Record<string, unknown>[];
    if (type === "transfer") {
      const from = accounts.find((a) => a.id === accountId)?.name ?? "";
      const to = accounts.find((a) => a.id === toAccountId)?.name ?? "";
      const text = label.trim() || "Virement " + from + " → " + to;
      rows = [
        { ...base, account_id: accountId, amount_cents: -cents, label: text, kind: "transfer", scope },
        { ...base, account_id: toAccountId, amount_cents: cents, label: text, kind: "transfer", scope },
      ];
    } else {
      rows = [
        {
          ...base,
          account_id: accountId,
          amount_cents: type === "expense" ? -cents : cents,
          label: label.trim(),
          category_id: type === "expense" ? categoryId || null : null,
          income_source_id: type === "income" ? sourceId || null : null,
          scope,
        },
      ];
    }
    const { error } = await createClient().from("transactions").insert(rows);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    const euros = (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
    const summary =
      type === "expense" ? "Dépense de " + euros + " enregistrée." : type === "income" ? "Revenu de " + euros + " enregistré." : "Virement de " + euros + " enregistré.";
    setAmount("");
    setLabel("");
    setCategoryId("");
    setSourceId("");
    setHanup(false);
    router.refresh();
    onSaved?.(summary);
  }

  const types: { value: TxType; label: string }[] = [
    { value: "expense", label: "Dépense" },
    { value: "income", label: "Revenu" },
    ...(allowTransfer && accounts.length > 1 ? [{ value: "transfer" as TxType, label: "Virement" }] : []),
  ];

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex gap-2" role="group" aria-label="Type d'opération">
        {types.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setType(item.value)}
            aria-pressed={type === item.value}
            className={
              "mono min-h-[40px] flex-1 rounded border text-[12px] " +
              (type === item.value
                ? item.value === "expense"
                  ? "border-[#ff5a5f] text-[#ff5a5f]"
                  : "border-[#00d678] text-[#00d678]"
                : "border-[#232326] text-[#b5b5ae]")
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          Montant (€)
          <input
            inputMode="decimal"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            className="mono mt-1 w-full text-lg"
          />
        </label>
        <label className="block text-sm">
          Date
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="mt-1 w-full" />
        </label>
      </div>

      <label className="block text-sm">
        {type === "transfer" ? "Libellé (facultatif)" : "Libellé"}
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={type === "expense" ? "Ex. : courses Lidl" : type === "income" ? "Ex. : salaire novembre" : ""}
          className="mt-1 w-full"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          {type === "transfer" ? "Depuis" : "Compte"}
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="mt-1 w-full">
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>
        {type === "transfer" ? (
          <label className="block text-sm">
            Vers
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} className="mt-1 w-full">
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
        ) : type === "expense" ? (
          <label className="block text-sm">
            Catégorie
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="mt-1 w-full">
              <option value="">À classer</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-sm">
            Source
            <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} className="mt-1 w-full">
              <option value="">À classer</option>
              {sources.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {type !== "transfer" && (
        <label className="flex min-h-[40px] items-center gap-2 text-sm">
          <input type="checkbox" checked={hanup} onChange={(e) => setHanup(e.target.checked)} className="h-4 w-4" />
          Concerne HANUP
        </label>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button type="submit" disabled={loading} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
        Enregistrer
      </button>
    </form>
  );
}
