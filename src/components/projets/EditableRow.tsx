"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "w-full rounded border border-gray-300 px-3 py-2";

type Props = {
  table: "products" | "projects";
  id: string;
  name: string;
  subtitle?: string | null;
  status: string;
  canEdit: boolean;
};

export default function EditableRow({
  table,
  id,
  name,
  subtitle,
  status,
  canEdit,
}: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const archived = status === "archived";

  async function update(changes: { name?: string; status?: string }) {
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from(table)
      .update(changes)
      .eq("id", id);
    setLoading(false);
    if (error) {
      setError(error.message);
      return false;
    }
    router.refresh();
    return true;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError("Le nom ne peut pas être vide.");
      return;
    }
    if (await update({ name: trimmed })) setEditing(false);
  }

  return (
    <li className="px-4 py-3">
      {editing ? (
        <form onSubmit={save} className="space-y-2">
          <input
            aria-label="Nom"
            required
            maxLength={80}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={inputClass}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="rounded bg-gray-900 px-3 py-1 text-sm text-white disabled:opacity-50"
            >
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setValue(name);
                setError(null);
              }}
              className="rounded border border-gray-300 px-3 py-1 text-sm"
            >
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className={archived ? "opacity-60" : ""}>
            <div className="font-medium">
              {name}
              {archived && (
                <span className="ml-2 rounded bg-gray-200 px-2 py-0.5 text-xs">
                  Archivé
                </span>
              )}
            </div>
            {subtitle && (
              <div className="text-sm text-gray-600">{subtitle}</div>
            )}
          </div>
          {canEdit && (
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => setEditing(true)}
                className="rounded border border-gray-300 px-3 py-1 text-sm"
              >
                Renommer
              </button>
              <button
                disabled={loading}
                onClick={() =>
                  update({ status: archived ? "active" : "archived" })
                }
                className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50"
              >
                {archived ? "Réactiver" : "Archiver"}
              </button>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </li>
  );
}
