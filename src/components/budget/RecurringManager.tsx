"use client";

// Charges et revenus récurrents : liste, ajout, modification, désactivation, suppression,
// et ajout en un clic des récurrences détectées dans l'historique.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { parseEuros } from "@/lib/finance/money";

type Option = { id: string; name: string };
type Item = {
  id: string;
  label: string;
  amountCents: number;
  frequency: string;
  nextDate: string;
  active: boolean;
  accountId: string | null;
  categoryId: string | null;
  incomeSourceId: string | null;
};
type Suggestion = {
  label: string;
  amountCents: number;
  months: number;
  nextDate: string;
  categoryId: string | null;
  incomeSourceId: string | null;
};

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const FREQ: Record<string, string> = { weekly: "/ semaine", monthly: "/ mois", yearly: "/ an" };
const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7);

export default function RecurringManager({
  workspaceId,
  userId,
  items,
  suggestions,
  accounts,
  categories,
  sources,
}: {
  workspaceId: string;
  userId: string;
  items: Item[];
  suggestions: Suggestion[];
  accounts: Option[];
  categories: Option[];
  sources: Option[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error } = await action();
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
    return !error;
  }

  const addSuggestion = (s: Suggestion) =>
    run(() =>
      createClient().from("recurring_items").insert({
        workspace_id: workspaceId,
        user_id: userId,
        label: s.label,
        amount_cents: s.amountCents,
        frequency: "monthly",
        next_date: s.nextDate,
        account_id: accounts[0]?.id ?? null,
        category_id: s.amountCents < 0 ? s.categoryId : null,
        income_source_id: s.amountCents > 0 ? s.incomeSourceId : null,
      })
    );

  return (
    <div className="space-y-3">
      {items.length === 0 && editing !== "new" && (
        <p className="mono text-[12px] text-[#8f8f89]">
          Aucune récurrence. Ajoute ton loyer, tes abonnements, ton salaire, l&apos;APL : la prévision en dépend.
        </p>
      )}
      <ul className="space-y-1">
        {items.map((item) =>
          editing === item.id ? (
            <li key={item.id}>
              <RecurringForm
                workspaceId={workspaceId}
                userId={userId}
                item={item}
                accounts={accounts}
                categories={categories}
                sources={sources}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li
              key={item.id}
              className={"flex items-center justify-between gap-3 border-b border-[#17171a] py-2 text-sm " + (item.active ? "" : "opacity-40")}
            >
              <span className="min-w-0">
                <span className="block truncate">{item.label}</span>
                <span className="mono text-[11px] text-[#8f8f89]">
                  prochaine : {shortDate(item.nextDate)} {item.active ? "" : "· en pause"}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className={"mono text-right " + (item.amountCents > 0 ? "text-[#00d678]" : "")}>
                  {item.amountCents > 0 ? "+" : "−"}
                  {euros(Math.abs(item.amountCents))}
                  <span className="text-[11px] text-[#8f8f89]"> {FREQ[item.frequency]}</span>
                </span>
                <button type="button" onClick={() => setEditing(item.id)} className="mono min-h-[32px] text-[11px] text-[#8f8f89] hover:text-[#00d678]">
                  Régler
                </button>
              </span>
            </li>
          )
        )}
      </ul>

      {editing === "new" ? (
        <RecurringForm
          workspaceId={workspaceId}
          userId={userId}
          item={null}
          accounts={accounts}
          categories={categories}
          sources={sources}
          onDone={() => setEditing(null)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="mono min-h-[44px] w-full rounded border border-dashed border-[#2c2c30] text-[12px] text-[#8f8f89] hover:text-[#00d678]"
        >
          + Ajouter une récurrence
        </button>
      )}

      {suggestions.length > 0 && (
        <div className="space-y-2 rounded border border-[#1c1c1f] p-3">
          <p className="label">Détectées dans ton historique</p>
          <ul className="space-y-1">
            {suggestions.slice(0, 8).map((s) => (
              <li key={s.label + s.amountCents} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0">
                  <span className="block truncate">{s.label}</span>
                  <span className="mono text-[11px] text-[#8f8f89]">vue {s.months} mois · prochaine {shortDate(s.nextDate)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className={"mono " + (s.amountCents > 0 ? "text-[#00d678]" : "")}>
                    {s.amountCents > 0 ? "+" : "−"}
                    {euros(Math.abs(s.amountCents))}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => addSuggestion(s)}
                    className="mono min-h-[36px] rounded border border-[#0f3d27] px-2 text-[11px] text-[#00d678] disabled:opacity-50"
                  >
                    + Suivre
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function RecurringForm({
  workspaceId,
  userId,
  item,
  accounts,
  categories,
  sources,
  onDone,
}: {
  workspaceId: string;
  userId: string;
  item: Item | null;
  accounts: Option[];
  categories: Option[];
  sources: Option[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [label, setLabel] = useState(item?.label ?? "");
  const [isIncome, setIsIncome] = useState(item ? item.amountCents > 0 : false);
  const [amount, setAmount] = useState(item ? (Math.abs(item.amountCents) / 100).toFixed(2).replace(".", ",") : "");
  const [frequency, setFrequency] = useState(item?.frequency ?? "monthly");
  const [nextDate, setNextDate] = useState(item?.nextDate ?? "");
  const [accountId, setAccountId] = useState(item?.accountId ?? accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? "");
  const [sourceId, setSourceId] = useState(item?.incomeSourceId ?? "");
  const [active, setActive] = useState(item?.active ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseEuros(amount);
    if (!label.trim() || cents === null || !nextDate) {
      setError("Libellé, montant et prochaine date sont nécessaires.");
      return;
    }
    setBusy(true);
    setError(null);
    const values = {
      label: label.trim(),
      amount_cents: isIncome ? cents : -cents,
      frequency,
      next_date: nextDate,
      account_id: accountId || null,
      category_id: isIncome ? null : categoryId || null,
      income_source_id: isIncome ? sourceId || null : null,
      active,
    };
    const supabase = createClient();
    const { error } = item
      ? await supabase.from("recurring_items").update(values).eq("id", item.id)
      : await supabase.from("recurring_items").insert({ ...values, workspace_id: workspaceId, user_id: userId });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
    onDone();
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    const { error } = await createClient().from("recurring_items").delete().eq("id", item.id);
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded border border-[#2c2c30] bg-[#0d0d0f] p-3">
      <div className="flex gap-2">
        {[
          [false, "Charge"],
          [true, "Revenu"],
        ].map(([value, text]) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={isIncome === value}
            onClick={() => setIsIncome(value as boolean)}
            className={
              "mono min-h-[40px] flex-1 rounded border text-[12px] " +
              (isIncome === value ? (value ? "border-[#00d678] text-[#00d678]" : "border-[#ff5a5f] text-[#ff5a5f]") : "border-[#232326] text-[#b5b5ae]")
            }
          >
            {text as string}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 block text-sm">
          Libellé
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. : loyer, Spotify, salaire" className="mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Montant (€)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mono mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Fréquence
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="mt-1 w-full">
            <option value="monthly">Mensuelle</option>
            <option value="weekly">Hebdomadaire</option>
            <option value="yearly">Annuelle</option>
          </select>
        </label>
        <label className="block text-sm">
          Prochaine date
          <input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} className="mt-1 w-full" />
        </label>
        <label className="block text-sm">
          Compte
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="mt-1 w-full">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block text-sm">
          {isIncome ? "Source" : "Catégorie"}
          <select
            value={isIncome ? sourceId : categoryId}
            onChange={(e) => (isIncome ? setSourceId(e.target.value) : setCategoryId(e.target.value))}
            className="mt-1 w-full"
          >
            <option value="">—</option>
            {(isIncome ? sources : categories).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {item && (
        <label className="flex min-h-[40px] items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4" />
          Active (décocher pour la mettre en pause)
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="min-h-[44px] flex-1 rounded bg-gray-900 text-sm disabled:opacity-50">
          Enregistrer
        </button>
        <button type="button" onClick={onDone} className="min-h-[44px] rounded border border-gray-300 px-4 text-sm">
          Annuler
        </button>
        {item &&
          (confirmDelete ? (
            <button type="button" disabled={busy} onClick={remove} className="mono min-h-[44px] px-3 text-[12px] text-[#ff5a5f]">
              Confirmer la suppression
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="mono min-h-[44px] px-3 text-[12px] text-[#8f8f89]">
              Supprimer
            </button>
          ))}
      </div>
    </form>
  );
}
