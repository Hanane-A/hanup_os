"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type ProjectOption = { id: string; name: string; product_id: string | null };

const DURATIONS = [15, 30, 45, 60, 90, 120, 180];

const DUE_OPTIONS = [
  { value: "", label: "Sans échéance" },
  { value: "today", label: "Aujourd'hui" },
  { value: "tomorrow", label: "Demain" },
  { value: "week", label: "Dimanche" },
  { value: "nextweek", label: "Semaine pro" },
];

// Échéance à 20 h, heure du téléphone ou du PC.
function dueFrom(choice: string): string | null {
  if (!choice) return null;
  const d = new Date();
  d.setHours(20, 0, 0, 0);
  const isoDay = d.getDay() === 0 ? 7 : d.getDay();
  if (choice === "tomorrow") d.setDate(d.getDate() + 1);
  if (choice === "week") d.setDate(d.getDate() + (7 - isoDay));
  if (choice === "nextweek") d.setDate(d.getDate() + (14 - isoDay));
  return d.toISOString();
}

/**
 * Ajout rapide : un titre et Entrée suffisent. Les réglages restent
 * visibles mais ont des valeurs par défaut sensées (normale, 1 h).
 */
export default function QuickTaskAdd({
  workspaceId,
  userId,
  projects,
}: {
  workspaceId: string;
  userId: string;
  projects: ProjectOption[];
}) {
  const router = useRouter();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState(3);
  const [minutes, setMinutes] = useState(60);
  const [due, setDue] = useState("");
  const [projectId, setProjectId] = useState("");
  const [weekly, setWeekly] = useState(false);
  const [description, setDescription] = useState("");
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    const project = projects.find((p) => p.id === projectId);
    const { error: insertError } = await createClient()
      .from("tasks")
      .insert({
        workspace_id: workspaceId,
        owner_user_id: userId,
        title: clean,
        description: description.trim() || null,
        project_id: projectId || null,
        product_id: project?.product_id ?? null,
        priority,
        estimated_minutes: minutes,
        due_at: dueFrom(due),
        recurrence_config: weekly ? { freq: "weekly" } : null,
      });
    setLoading(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setAdded(clean);
    setTitle("");
    setDescription("");
    setWeekly(false);
    titleRef.current?.focus();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="panel space-y-3 p-3">
      <div className="flex gap-2">
        <input
          ref={titleRef}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setAdded(null);
          }}
          maxLength={120}
          placeholder="Nouvelle tâche… (Entrée pour ajouter)"
          aria-label="Titre de la tâche"
          className="min-w-0 flex-1"
        />
        <button
          type="submit"
          disabled={loading || !title.trim()}
          className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "…" : "Ajouter"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="flex overflow-hidden rounded border border-gray-300" role="group" aria-label="Priorité">
          {[1, 2, 3, 4].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={priority === p}
              onClick={() => setPriority(p)}
              className="mono px-3 py-1.5 text-xs"
              style={
                priority === p
                  ? { background: p <= 2 ? "var(--down)" : "var(--up)", color: "#09090a", fontWeight: 700 }
                  : { color: "var(--muted)" }
              }
              title={["Critique", "Haute", "Normale", "Basse"][p - 1]}
            >
              P{p}
            </button>
          ))}
        </div>
        <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Durée" className="text-sm">
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {d < 60 ? d + " min" : d / 60 + " h" + (d % 60 ? " " + (d % 60) : "")}
            </option>
          ))}
        </select>
        <select value={due} onChange={(e) => setDue(e.target.value)} aria-label="Échéance" className="text-sm">
          {DUE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setMore(!more)} className="text-xs text-[#5c6b80] underline">
          {more ? "Moins d'options" : "Plus d'options"}
        </button>
      </div>

      {more && (
        <div className="grid gap-2 sm:grid-cols-2">
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Projet" className="text-sm">
            <option value="">Aucun projet</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
            Revient chaque semaine
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Détails, résultat attendu (facultatif)"
            className="text-sm sm:col-span-2"
          />
        </div>
      )}

      {added && (
        <p role="status" className="text-xs text-green-700">
          « {added} » ajoutée. Tu peux enchaîner.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}
