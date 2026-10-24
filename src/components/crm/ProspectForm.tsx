"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { STAGES } from "@/lib/crm";
import { isMissingColumn } from "@/lib/supabase/errors";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function ProspectForm({
  workspaceId,
  userId,
  products,
}: {
  workspaceId: string;
  userId: string;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [kind, setKind] = useState("company");
  const [contact, setContact] = useState("");
  const [email, setEmail] = useState("");
  const [productId, setProductId] = useState("");
  const [stage, setStage] = useState("identifie");
  const [lostReason, setLostReason] = useState("");
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");
  const [qualification, setQualification] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (stage === "perdu" && !lostReason.trim()) {
      setError("Indique le motif de perte.");
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .insert({
        workspace_id: workspaceId,
        name: name.trim(),
        kind,
      })
      .select("id")
      .single();
    if (accountError || !account) {
      setError(accountError?.code === "23505" ? "Ce nom existe déjà." : accountError?.message ?? "Création impossible.");
      setLoading(false);
      return;
    }
    if (contact.trim() || email.trim()) {
      const { error: contactError } = await supabase.from("contacts").insert({
        workspace_id: workspaceId,
        account_id: account.id,
        name: contact.trim() || name.trim(),
        email: email.trim() || null,
      });
      if (contactError) {
        setError(contactError.message);
        setLoading(false);
        return;
      }
    }
    const opportunity = {
      workspace_id: workspaceId,
      account_id: account.id,
      product_id: productId || null,
      owner_user_id: userId,
      title: title.trim() || name.trim(),
      stage,
      lost_reason: stage === "perdu" ? lostReason.trim() : null,
      source: source.trim() || null,
      qualification: qualification.trim() || null,
      next_action_at: nextAction ? new Date(nextAction).toISOString() : null,
    };
    let { error: oppError } = await supabase.from("opportunities").insert(opportunity);
    if (oppError && isMissingColumn(oppError)) {
      const legacy: Record<string, unknown> = { ...opportunity };
      delete legacy.source;
      delete legacy.qualification;
      delete legacy.next_action_at;
      oppError = (await supabase.from("opportunities").insert(legacy)).error;
    }
    setLoading(false);
    if (oppError) {
      setError(oppError.message);
      return;
    }
    setName("");
    setContact("");
    setEmail("");
    setTitle("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">
        Nom du prospect
        <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Type
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputClass}>
          <option value="company">Entreprise</option>
          <option value="person">Personne</option>
        </select>
      </label>
      <label className="text-sm font-medium">
        Interlocuteur
        <input value={contact} onChange={(e) => setContact(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Produit
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputClass}>
          <option value="">Aucun</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Étape
        <select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}>
          {STAGES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium sm:col-span-2">
        Titre de l&apos;opportunité
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Canal
        <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} placeholder="Bouche-à-oreille, salon..." />
      </label>
      <label className="text-sm font-medium">
        Qualification
        <input value={qualification} onChange={(e) => setQualification(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium sm:col-span-2">
        Prochaine action
        <input type="datetime-local" value={nextAction} onChange={(e) => setNextAction(e.target.value)} className={inputClass} />
      </label>
      {stage === "perdu" && (
        <label className="text-sm font-medium sm:col-span-2">
          Motif de perte
          <input required value={lostReason} onChange={(e) => setLostReason(e.target.value)} className={inputClass} />
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-2">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Ajouter le prospect"}
      </button>
    </form>
  );
}
