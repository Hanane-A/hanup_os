"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EVENT_TYPES } from "@/lib/events";
import { DateTimeField } from "@/components/ui/WhenPicker";
import { annotateConflicts } from "@/lib/import/conflicts";
import { checkImportFile } from "@/lib/import/files";
import { parseScheduleCsv, type ParsedSlot } from "@/lib/import/schedule-csv";
import { isMissingRelation } from "@/lib/supabase/errors";

function toLocalInput(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    "T" +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

type Existing = { title: string; eventType: string; startAt: string; endAt: string };

type Draft = ParsedSlot & { key: string };

export default function ScheduleImport({
  workspaceId,
  userId,
  timeZone,
  existing,
  weekStart,
}: {
  workspaceId: string;
  userId: string;
  timeZone: string;
  existing: Existing[];
  weekStart: string;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fileMeta, setFileMeta] = useState<{ name: string; type: string; size: number; extractor: string } | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  const annotated = useMemo(
    () => annotateConflicts(drafts, existing),
    [drafts, existing]
  );

  async function onFile(file: File | undefined) {
    setError(null);
    setSaved(false);
    setDrafts([]);
    setSourceFile(null);
    if (!file) return;
    const check = checkImportFile(file.name, file.type, file.size);
    if (!check.ok) {
      setError(check.error);
      setFileMeta(null);
      return;
    }
    setWarnings(check.warnings);
    setFileMeta({
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      extractor: check.kind,
    });
    setSourceFile(file);
    if (check.kind === "csv") {
      const parsed = parseScheduleCsv(await file.text(), timeZone);
      setWarnings((current) => [...current, ...parsed.warnings]);
      setDrafts(
        parsed.slots.map((slot, index) => ({
          ...slot,
          key: "f" + index,
          startAt: toLocalInput(slot.startAt),
          endAt: toLocalInput(slot.endAt),
        }))
      );
    }
  }

  function addSlot(title: string, eventType: string, startClock: string, endClock: string) {
    const now = new Date();
    const localDay =
      now.getFullYear() +
      "-" +
      String(now.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(now.getDate()).padStart(2, "0");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? weekStart : localDay;
    setDrafts((current) => [
      ...current,
      {
        key: "m" + current.length + Date.now(),
        title,
        eventType,
        startAt: day + "T" + startClock,
        endAt: day + "T" + endClock,
        confidence: "low",
        issues: ["Saisi à la main, pas encore confirmé."],
      },
    ]);
  }

  function update(key: string, patch: Partial<Draft>) {
    setDrafts((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function confirm() {
    const meta = fileMeta ?? {
      name: "saisie-manuelle.txt",
      type: "text/plain",
      size: 1,
      extractor: "manual",
    };
    const chosen = annotated.filter((row) => !row.conflict && row.title && row.startAt && row.endAt);
    if (chosen.length === 0) {
      setError("Aucun créneau sans conflit à confirmer. Corrige les doublons et les chevauchements.");
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    let storagePath: string | null = null;
    if (sourceFile) {
      const safe = sourceFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const path = userId + "/" + Date.now() + "-" + safe;
      const { error: uploadError } = await supabase.storage.from("schedule-imports").upload(path, sourceFile, {
        contentType: meta.type,
        upsert: false,
      });
      if (uploadError) {
        setWarnings((current) => [
          ...current,
          "Le fichier n'a pas été stocké (" + uploadError.message + "). Les créneaux peuvent quand même être confirmés.",
        ]);
      } else {
        storagePath = path;
      }
    }
    const extracted = chosen.map((row) => ({
      title: row.title.trim(),
      eventType: row.eventType,
      startAt: row.startAt,
      endAt: row.endAt,
    }));
    const base = {
      workspace_id: workspaceId,
      user_id: userId,
      filename: meta.name,
      mime_type: meta.type,
      byte_size: meta.size,
      status: "confirmed",
      extractor: meta.extractor,
    };
    let importedId: string | null = null;
    const full = await supabase
      .from("schedule_imports")
      .insert({
        ...base,
        storage_path: storagePath,
        extracted_data: extracted,
        validated_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (full.error && isMissingRelation(full.error)) {
      const fallback = await supabase.from("schedule_imports").insert(base).select("id").single();
      if (fallback.error || !fallback.data) {
        setError(fallback.error?.message ?? "Import impossible.");
        setLoading(false);
        return;
      }
      importedId = fallback.data.id;
    } else if (full.error || !full.data) {
      setError(full.error?.message ?? "Import impossible.");
      setLoading(false);
      return;
    } else {
      importedId = full.data.id;
    }
    const { error: eventError } = await supabase.from("calendar_events").insert(
      chosen.map((row) => ({
        workspace_id: workspaceId,
        user_id: userId,
        title: row.title.trim(),
        event_type: row.eventType,
        start_at: new Date(row.startAt).toISOString(),
        end_at: new Date(row.endAt).toISOString(),
        timezone: timeZone,
        source: "import",
        import_id: importedId,
        status: "confirmed",
      }))
    );
    setLoading(false);
    if (eventError) {
      setError(eventError.message);
      return;
    }
    setSaved(true);
    setDrafts([]);
    setSourceFile(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => addSlot("Shift restaurant", "work", "18:00", "23:00")} className="rounded bg-gray-900 px-4 py-2 text-sm text-white">
          Ajouter un shift resto
        </button>
        <button type="button" onClick={() => addSlot("Cours", "school", "08:00", "12:00")} className="rounded border border-gray-300 px-4 py-2 text-sm">
          Ajouter un cours
        </button>
        <button type="button" onClick={() => addSlot("", "personal", "14:00", "16:00")} className="rounded border border-gray-300 px-4 py-2 text-sm">
          Autre créneau
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm text-[#5c6b80]">
        <label className="cursor-pointer rounded-full border border-gray-300 bg-white px-4 py-2 font-semibold text-[#14233a]">
          Choisir un CSV
          <input type="file" accept=".csv,.txt,.pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => onFile(e.target.files?.[0])} className="sr-only" />
        </label>
        <span>{fileMeta ? fileMeta.name : "CSV, ou une photo à recopier."}</span>
      </div>
      {warnings.map((warning) => (
        <p key={warning} className="text-sm text-amber-800">
          {warning}
        </p>
      ))}
      {annotated.length > 0 && (
        <ul className="space-y-3">
          {annotated.map((row) => (
            <li key={row.key} className="grid gap-2 rounded border border-gray-200 bg-white p-3">
              <div className="grid gap-2 md:grid-cols-2">
                <input value={row.title} onChange={(e) => update(row.key, { title: e.target.value })} placeholder="Titre" aria-label="Titre" />
                <select value={row.eventType} onChange={(e) => update(row.key, { eventType: e.target.value })} aria-label="Type">
                  {EVENT_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#8aa0b8]">Début</p>
                <DateTimeField value={row.startAt} onChange={(startAt) => update(row.key, { startAt })} />
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#8aa0b8]">Fin</p>
                <DateTimeField value={row.endAt} onChange={(endAt) => update(row.key, { endAt })} />
              </div>
              <p className="text-sm text-gray-600">
                Lecture : {row.confidence === "high" ? "fiable" : row.confidence === "medium" ? "à relire" : "à vérifier"}
                {row.issues.length > 0 ? " · " + row.issues.join(" ") : ""}
                {row.conflict === "duplicate" ? " · Doublon : non importé." : ""}
                {row.conflict === "overlap" ? " · Chevauchement : à vérifier avant confirmation." : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      {annotated.length > 0 && (
        <button onClick={confirm} disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
          {loading ? "Confirmation..." : "Confirmer les créneaux"}
        </button>
      )}
      {saved && <p role="status" className="text-sm text-green-700">Créneaux enregistrés.</p>}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
