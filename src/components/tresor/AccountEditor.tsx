"use client";

// Réglages d'un compte : nom, perso / HANUP, statut, solde de départ, seuil d'alerte.
// Sans compte (account = null), le formulaire crée un nouveau compte.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { parseEuros } from "@/lib/finance/money";

type Account = {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  scope: string;
  status: string;
  openingBalanceCents: number;
  openingDate: string;
  lowBalanceAlertCents: number | null;
};

const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

function todayKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export default function AccountEditor({
  workspaceId,
  userId,
  account,
  onDone,
}: {
  workspaceId: string;
  userId: string;
  account: Account | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState(account?.kind ?? "checking");
  const [scope, setScope] = useState(account?.scope ?? "personal");
  const [status, setStatus] = useState(account?.status ?? "active");
  const [balance, setBalance] = useState(account ? centsToInput(Math.abs(account.openingBalanceCents)) : "");
  const [negative, setNegative] = useState(account ? account.openingBalanceCents < 0 : false);
  const [date, setDate] = useState(account?.openingDate ?? todayKey());
  const [alert, setAlert] = useState(
    account?.lowBalanceAlertCents != null ? centsToInput(account.lowBalanceAlertCents) : ""
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Donne un nom au compte.");
      return;
    }
    const trimmed = balance.trim();
    const parsed = trimmed === "" || /^0+([,.]0+)?$/.test(trimmed) ? 0 : parseEuros(trimmed);
    if (parsed === null) {
      setError("Solde invalide. Exemple : 1 250,40");
      return;
    }
    const alertCents = alert.trim() === "" ? null : parseEuros(alert);
    if (alert.trim() !== "" && alertCents === null) {
      setError("Seuil d'alerte invalide.");
      return;
    }
    setLoading(true);
    setError(null);
    const values = {
      name: name.trim(),
      kind,
      scope,
      status,
      opening_balance_cents: negative ? -parsed : parsed,
      opening_date: date,
      low_balance_alert_cents: alertCents,
    };
    const supabase = createClient();
    const { error } = account
      ? await supabase.from("finance_accounts").update(values).eq("id", account.id)
      : await supabase
          .from("finance_accounts")
          .insert({ ...values, workspace_id: workspaceId, user_id: userId, institution: name.trim() });
    setLoading(false);
    if (error) {
      setError(error.code === "23505" ? "Un compte porte déjà ce nom." : error.message);
      return;
    }
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded border border-[#2c2c30] bg-[#0d0d0f] p-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 block text-sm">
          Nom
          <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-1 w-full">
            <option value="checking">Compte courant</option>
            <option value="savings">Épargne</option>
            <option value="investment">Investissement</option>
            <option value="cash">Espèces</option>
            <option value="other">Autre</option>
          </select>
        </label>
        <label className="block text-sm">
          Usage
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="mt-1 w-full">
            <option value="personal">Perso</option>
            <option value="hanup">HANUP</option>
          </select>
        </label>
        <label className="block text-sm">
          Solde au
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Montant (€)
          <div className="mt-1 flex gap-1">
            <button
              type="button"
              onClick={() => setNegative(!negative)}
              aria-label={negative ? "Solde négatif" : "Solde positif"}
              className={"mono w-10 shrink-0 rounded border border-[#2c2c30] " + (negative ? "text-[#ff5a5f]" : "text-[#8f8f89]")}
            >
              {negative ? "−" : "+"}
            </button>
            <input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="0,00" className="mono w-full" />
          </div>
        </label>
        <label className="block text-sm">
          Statut
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-1 w-full">
            <option value="active">Actif</option>
            <option value="planned">À ouvrir</option>
            <option value="archived">Archivé</option>
          </select>
        </label>
        <label className="block text-sm">
          Alerte sous (€)
          <input inputMode="decimal" value={alert} onChange={(e) => setAlert(e.target.value)} placeholder="facultatif" className="mono mt-1 w-full" />
        </label>
      </div>
      <p className="mono text-[11px] text-[#8f8f89]">
        Mets le solde affiché par ta banque à cette date. Les opérations plus anciennes (historique importé) ne le modifient pas.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={loading} className="min-h-[44px] flex-1 rounded bg-gray-900 text-sm disabled:opacity-50">
          Enregistrer
        </button>
        <button type="button" onClick={onDone} className="min-h-[44px] rounded border border-gray-300 px-4 text-sm">
          Annuler
        </button>
      </div>
    </form>
  );
}
