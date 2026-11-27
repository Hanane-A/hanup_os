"use client";

// Import d'un relevé : fichier CSV ou texte copié-collé → aperçu → import sans doublon.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  applyMapping,
  guessMapping,
  importHashes,
  parseCsv,
  parsePastedText,
  suggestCategoryName,
  type Mapping,
  type ParsedRow,
} from "@/lib/finance/import";

type Account = { id: string; name: string; scope: string; openingDate: string };
type Option = { id: string; name: string };
type PreviewRow = ParsedRow & { hash: string; duplicate: boolean; suggestion: string | null };

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const BATCH = 200;

export default function ImportTool({
  workspaceId,
  userId,
  accounts,
  categories,
  sources,
  year,
}: {
  workspaceId: string;
  userId: string;
  accounts: Account[];
  categories: Option[];
  sources: Option[];
  year: number;
}) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [method, setMethod] = useState<"file" | "paste">("file");
  const [fileName, setFileName] = useState("");
  const [pasted, setPasted] = useState("");
  const [csv, setCsv] = useState<{ header: string[]; rows: string[][] } | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [invert, setInvert] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [rejected, setRejected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const account = accounts.find((a) => a.id === accountId);
  const categoryByName = new Map(categories.map((c) => [c.name, c.id]));
  const sourceByName = new Map(sources.map((s) => [s.name, s.id]));

  async function readFile(file: File) {
    setError(null);
    setDone(null);
    setPreview(null);
    setFileName(file.name);
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buffer);
    // Beaucoup de banques françaises exportent en Windows-1252 (accents).
    if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buffer);
    const parsed = parseCsv(text);
    if (parsed.rows.length === 0) {
      setCsv(null);
      setError("Le fichier ne contient aucune opération.");
      return;
    }
    setCsv(parsed);
    setMapping(guessMapping(parsed.header, parsed.rows));
  }

  async function analyse() {
    setError(null);
    setDone(null);
    let result: { parsed: ParsedRow[]; rejected: number };
    if (method === "file") {
      if (!csv || !mapping) {
        setError("Choisis d'abord un fichier.");
        return;
      }
      result = applyMapping(csv.rows, mapping, invert);
    } else {
      result = parsePastedText(pasted, year);
      if (invert) result.parsed = result.parsed.map((r) => ({ ...r, amountCents: -r.amountCents }));
    }
    if (result.parsed.length === 0) {
      setPreview(null);
      setError("Aucune opération reconnue. Vérifie les colonnes ou le texte collé.");
      return;
    }
    setLoading(true);
    const hashes = importHashes(result.parsed);
    const existing = new Set<string>();
    const supabase = createClient();
    for (let i = 0; i < hashes.length; i += BATCH) {
      const { data, error } = await supabase
        .from("transactions")
        .select("import_hash")
        .eq("account_id", accountId)
        .in("import_hash", hashes.slice(i, i + BATCH));
      if (error) {
        setLoading(false);
        setError(error.message);
        return;
      }
      for (const row of data ?? []) existing.add(row.import_hash as string);
    }
    setLoading(false);
    setRejected(result.rejected);
    setPreview(
      result.parsed.map((row, i) => ({
        ...row,
        hash: hashes[i],
        duplicate: existing.has(hashes[i]),
        suggestion: suggestCategoryName(row.label, row.amountCents),
      }))
    );
  }

  async function runImport() {
    if (!preview || !account) return;
    const fresh = preview.filter((row) => !row.duplicate);
    if (fresh.length === 0) return;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const records = fresh.map((row) => ({
      workspace_id: workspaceId,
      user_id: userId,
      account_id: accountId,
      occurred_on: row.occurredOn,
      amount_cents: row.amountCents,
      label: row.label.slice(0, 300),
      category_id: row.amountCents < 0 && row.suggestion ? categoryByName.get(row.suggestion) ?? null : null,
      income_source_id: row.amountCents > 0 && row.suggestion ? sourceByName.get(row.suggestion) ?? null : null,
      scope: account.scope === "hanup" ? "hanup" : "personal",
      source: "import",
      import_hash: row.hash,
    }));
    let inserted = 0;
    for (let i = 0; i < records.length; i += BATCH) {
      const { error } = await supabase.from("transactions").insert(records.slice(i, i + BATCH));
      if (error) {
        setLoading(false);
        setError(
          (inserted > 0 ? inserted + " opérations importées, puis erreur : " : "") +
            (error.code === "23505" ? "certaines lignes existaient déjà. Relance l'analyse." : error.message)
        );
        router.refresh();
        return;
      }
      inserted += Math.min(BATCH, records.length - i);
    }
    setLoading(false);
    setPreview(null);
    setCsv(null);
    setPasted("");
    setFileName("");
    setDone(inserted + " opérations importées sur " + account.name + ".");
    router.refresh();
  }

  const columnOptions = csv?.header.map((h, i) => ({ value: i, label: h || "Colonne " + (i + 1) })) ?? [];
  const fresh = preview?.filter((r) => !r.duplicate) ?? [];
  const beforeOpening = account ? fresh.filter((r) => r.occurredOn < account.openingDate).length : 0;
  const classified = fresh.filter((r) => r.suggestion).length;

  return (
    <div className="space-y-4">
      <section className="panel space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Compte
            <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPreview(null); }} className="mt-1 w-full">
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend className="text-sm">Méthode</legend>
            <div className="mt-1 flex gap-2">
              {([
                ["file", "Fichier CSV"],
                ["paste", "Copier-coller"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={method === value}
                  onClick={() => { setMethod(value); setPreview(null); setError(null); }}
                  className={
                    "mono min-h-[40px] flex-1 rounded border text-[12px] " +
                    (method === value ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#b5b5ae]")
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {method === "file" ? (
          <div className="space-y-3">
            <label className="block text-sm">
              Fichier du relevé (.csv)
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
                className="mt-1 block w-full text-sm"
              />
            </label>
            {csv && mapping && (
              <div className="space-y-2 rounded border border-[#1c1c1f] p-3">
                <p className="mono text-[11px] text-[#8f8f89]">
                  {fileName} · {csv.rows.length} lignes · colonnes reconnues, corrige si besoin
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <ColumnSelect label="Date" value={mapping.date} options={columnOptions} onChange={(v) => setMapping({ ...mapping, date: v! })} />
                  <ColumnSelect label="Libellé" value={mapping.label} options={columnOptions} onChange={(v) => setMapping({ ...mapping, label: v! })} />
                  <ColumnSelect label="Libellé complémentaire" value={mapping.label2} options={columnOptions} optional onChange={(v) => setMapping({ ...mapping, label2: v })} />
                  <ColumnSelect label="Montant (signé)" value={mapping.amount} options={columnOptions} optional onChange={(v) => setMapping({ ...mapping, amount: v, ...(v !== null ? { debit: null, credit: null } : {}) })} />
                  <ColumnSelect label="ou Débit" value={mapping.debit} options={columnOptions} optional onChange={(v) => setMapping({ ...mapping, debit: v, ...(v !== null ? { amount: null } : {}) })} />
                  <ColumnSelect label="et Crédit" value={mapping.credit} options={columnOptions} optional onChange={(v) => setMapping({ ...mapping, credit: v, ...(v !== null ? { amount: null } : {}) })} />
                </div>
              </div>
            )}
          </div>
        ) : (
          <label className="block text-sm">
            Colle tes opérations (une par ligne : date, libellé, montant)
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={8}
              placeholder={"27/11 CB LIDL PARIS -12,50 €\n26/11 VIR CAF APL +280,00 €"}
              className="mono mt-1 w-full text-[12px]"
            />
            <span className="mono mt-1 block text-[11px] text-[#8f8f89]">
              Depuis ton espace bancaire : sélectionne la liste des opérations, copie, colle ici. Sans année, {year} est utilisée.
            </span>
          </label>
        )}

        <label className="flex min-h-[40px] items-center gap-2 text-sm">
          <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="h-4 w-4" />
          Inverser les signes (si tes dépenses apparaissent en positif)
        </label>

        <button type="button" disabled={loading} onClick={analyse} className="min-h-[48px] w-full rounded border border-gray-300 text-sm disabled:opacity-50">
          Analyser
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {done && (
          <p className="mono text-[13px] text-[#00d678]">
            {done} <Link href="/tresor" className="underline">Voir le Trésor →</Link>
          </p>
        )}
      </section>

      {preview && (
        <section className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="label">Aperçu</h2>
            <p className="mono text-[12px] text-[#b5b5ae]">
              {fresh.length} nouvelles · {preview.length - fresh.length} déjà importées
              {rejected > 0 ? " · " + rejected + " lignes ignorées" : ""} · {classified} classées automatiquement
            </p>
          </div>
          {beforeOpening > 0 && (
            <p className="mono rounded border border-[#2c2c30] px-3 py-2 text-[11px] text-[#8f8f89]">
              {beforeOpening} opérations sont antérieures au solde de départ du compte : elles alimentent les statistiques sans changer le solde.
            </p>
          )}
          <ul className="max-h-[420px] overflow-y-auto">
            {preview.map((row) => (
              <li
                key={row.hash}
                className={"grid grid-cols-[4.5rem_1fr_auto] gap-3 border-b border-[#17171a] py-2 text-[13px] " + (row.duplicate ? "opacity-40" : "")}
              >
                <span className="mono text-[11px] text-[#8f8f89]">{row.occurredOn.split("-").reverse().join("/")}</span>
                <span className="min-w-0">
                  <span className="block truncate">{row.label}</span>
                  <span className={"mono text-[11px] " + (row.suggestion ? "text-[#8f8f89]" : "text-[#ffb020]")}>
                    {row.duplicate ? "déjà importée" : row.suggestion ?? "à classer après import"}
                  </span>
                </span>
                <span className={"mono text-right " + (row.amountCents > 0 ? "text-[#00d678]" : "")}>
                  {row.amountCents > 0 ? "+" : "−"}
                  {euros(Math.abs(row.amountCents))}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={loading || fresh.length === 0}
            onClick={runImport}
            className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50"
          >
            {fresh.length === 0 ? "Rien de nouveau à importer" : "Importer " + fresh.length + " opérations"}
          </button>
        </section>
      )}
    </div>
  );
}

function ColumnSelect({
  label,
  value,
  options,
  optional,
  onChange,
}: {
  label: string;
  value: number | null;
  options: { value: number; label: string }[];
  optional?: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="block text-[12px]">
      {label}
      <select
        value={value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className="mt-1 w-full"
      >
        {optional && <option value="">—</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
