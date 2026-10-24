"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { checkImportFile, MAX_IMPORT_BYTES } from "@/lib/import/files";
import { parseProspectsCsv, type ProspectRow } from "@/lib/import/prospects-csv";

export default function ProspectImport({
  workspaceId,
  userId,
  products,
  existingNames,
}: {
  workspaceId: string;
  userId: string;
  products: { id: string; name: string; slug: string }[];
  existingNames: string[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<(ProspectRow & { include: boolean })[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onFile(file: File | undefined) {
    setError(null);
    setRows([]);
    if (!file) return;
    const check = checkImportFile(file.name, file.type, file.size);
    if (!check.ok || check.kind !== "csv") {
      setError(check.ok ? "Utilise un CSV pour les prospects." : check.error);
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) return;
    const text = await file.text();
    const parsed = parseProspectsCsv(
      text,
      products.map((product) => product.slug),
      existingNames
    );
    setWarnings(parsed.warnings);
    setRows(parsed.rows.map((row) => ({ ...row, include: row.issues.length === 0 })));
  }

  async function confirm() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const selected = rows.filter((row) => row.include);
    for (const row of selected) {
      if (row.stage === "perdu" || row.issues.some((issue) => issue.startsWith("Un compte"))) {
        continue;
      }
      const product = products.find((item) => item.slug === row.productSlug);
      const { data: account, error: accountError } = await supabase
        .from("accounts")
        .insert({ workspace_id: workspaceId, name: row.name, kind: row.kind, notes: row.notes || null })
        .select("id")
        .single();
      if (accountError || !account) {
        setError(accountError?.message ?? "Import interrompu.");
        setLoading(false);
        return;
      }
      if (row.email || row.phone) {
        await supabase.from("contacts").insert({
          workspace_id: workspaceId,
          account_id: account.id,
          name: row.name,
          email: row.email || null,
          phone: row.phone || null,
        });
      }
      const { error: oppError } = await supabase.from("opportunities").insert({
        workspace_id: workspaceId,
        account_id: account.id,
        product_id: product?.id ?? null,
        owner_user_id: userId,
        title: row.name,
        stage: row.stage,
      });
      if (oppError) {
        setError(oppError.message);
        setLoading(false);
        return;
      }
    }
    setLoading(false);
    setRows([]);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Colonnes : name, kind, email, phone, product_slug, stage, notes. Rien n&apos;est créé avant confirmation. Les lignes signalées ne sont pas importées.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => onFile(e.target.files?.[0])}
        className="block text-sm"
      />
      {warnings.map((warning) => (
        <p key={warning} className="text-sm text-amber-800">
          {warning}
        </p>
      ))}
      {rows.length > 0 && (
        <>
          <ul className="divide-y rounded border border-gray-200 text-sm">
            {rows.map((row, index) => (
              <li key={row.name + index} className="flex items-start gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  checked={row.include}
                  disabled={row.issues.length > 0}
                  onChange={(e) =>
                    setRows((current) =>
                      current.map((item, i) => (i === index ? { ...item, include: e.target.checked } : item))
                    )
                  }
                />
                <div>
                  <div>{row.name}</div>
                  {row.issues.length > 0 && <div className="text-amber-800">{row.issues.join(" ")}</div>}
                </div>
              </li>
            ))}
          </ul>
          <button onClick={confirm} disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
            {loading ? "Import..." : "Confirmer l'import"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
