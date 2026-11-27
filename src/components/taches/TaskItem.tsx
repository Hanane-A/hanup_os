"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DateTimeField } from "@/components/ui/WhenPicker";
import { PRIORITIES, TASK_STATUSES, statusLabel } from "@/lib/tasks";

type ProjectOption = { id: string; name: string; product_id: string | null };

export type TaskRowData = {
  id: string;
  title: string;
  description: string | null;
  priority: number;
  estimated_minutes: number;
  due_at: string | null;
  status: string;
  project_id: string | null;
  recurrence_config: { freq?: string } | null;
};

const pad = (n: number) => String(n).padStart(2, "0");

// ISO → "AAAA-MM-JJTHH:MM" à l'heure locale, le format du sélecteur.
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes())
  );
}

function dueLabel(iso: string, now: number) {
  const d = new Date(iso);
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime()) /
      86400000
  );
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "demain";
  if (days === -1) return "hier";
  if (days < 0) return "il y a " + -days + " j";
  if (days < 7) return d.toLocaleDateString("fr-FR", { weekday: "long" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

const fmtMinutes = (m: number) =>
  m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + pad(m % 60) : "");

export default function TaskItem({
  task,
  projects,
  projectName,
  now,
}: {
  task: TaskRowData;
  projects: ProjectOption[];
  projectName: string | null;
  now: number;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [priority, setPriority] = useState(task.priority);
  const [minutes, setMinutes] = useState(task.estimated_minutes);
  const [due, setDue] = useState(toLocalInput(task.due_at));
  const [projectId, setProjectId] = useState(task.project_id ?? "");
  const [status, setStatus] = useState(task.status);
  const [weekly, setWeekly] = useState(task.recurrence_config?.freq === "weekly");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = task.status === "done";
  const closed = done || task.status === "cancelled";
  const overdue = !closed && task.due_at !== null && new Date(task.due_at).getTime() < now;

  async function patch(values: Record<string, unknown>) {
    setLoading(true);
    setError(null);
    const { error: updateError } = await createClient().from("tasks").update(values).eq("id", task.id);
    setLoading(false);
    if (updateError) {
      setError(updateError.message);
      return false;
    }
    router.refresh();
    return true;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Le titre est vide.");
      return;
    }
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) {
      setError("Durée entre 5 et 1440 minutes.");
      return;
    }
    const project = projects.find((p) => p.id === projectId);
    const ok = await patch({
      title: title.trim(),
      description: description.trim() || null,
      priority,
      estimated_minutes: minutes,
      due_at: due ? new Date(due).toISOString() : null,
      project_id: projectId || null,
      product_id: project?.product_id ?? null,
      status,
      recurrence_config: weekly ? { freq: "weekly" } : null,
    });
    if (ok) setEditing(false);
  }

  async function remove() {
    if (!window.confirm("Supprimer définitivement « " + task.title + " » ? Elle disparaît aussi des plannings. Pour garder la trace, choisis plutôt le statut Annulée.")) return;
    setLoading(true);
    const { error: deleteError } = await createClient().from("tasks").delete().eq("id", task.id);
    setLoading(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.refresh();
  }

  if (editing) {
    return (
      <li className="px-3 py-3">
        <form onSubmit={save} className="space-y-3 text-sm">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="Titre" className="w-full" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select value={priority} onChange={(e) => setPriority(Number(e.target.value))} aria-label="Priorité">
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={5}
              max={1440}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              aria-label="Durée en minutes"
            />
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
              {TASK_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Projet">
              <option value="">Aucun projet</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="label mb-1">Échéance</p>
            <DateTimeField value={due} onChange={setDue} />
          </div>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={1000} placeholder="Détails" className="w-full" />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
            Revient chaque semaine une fois terminée
          </label>
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
              Enregistrer
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded border border-gray-300 px-3 py-2">
              Annuler
            </button>
            <button type="button" onClick={remove} disabled={loading} className="ml-auto rounded border border-red-300 px-3 py-2 text-red-700">
              Supprimer
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-3 px-3 py-3">
      <input
        type="checkbox"
        checked={done}
        disabled={loading || task.status === "cancelled"}
        onChange={() => patch({ status: done ? "todo" : "done" })}
        aria-label={done ? "Remettre à faire" : "Marquer comme faite"}
        className="mt-1 h-5 w-5 shrink-0"
      />
      <button type="button" onClick={() => setEditing(true)} className="min-w-0 flex-1 text-left">
        <div className={"font-medium " + (closed ? "line-through opacity-60" : "")}>{task.title}</div>
        <div className="mono mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5c6b80]">
          <span style={{ color: task.priority <= 2 && !closed ? "var(--down)" : undefined }}>P{task.priority}</span>
          <span>{fmtMinutes(task.estimated_minutes)}</span>
          {projectName && <span>{projectName}</span>}
          {task.due_at && (
            <span style={{ color: overdue ? "var(--down)" : undefined }}>
              {overdue ? "en retard · " : ""}
              {dueLabel(task.due_at, now)}
            </span>
          )}
          {task.status !== "todo" && task.status !== "done" && <span>{statusLabel(task.status)}</span>}
          {task.recurrence_config?.freq === "weekly" && <span>↻ hebdo</span>}
        </div>
      </button>
      {!closed && task.status !== "in_progress" && (
        <button
          type="button"
          onClick={() => patch({ status: "in_progress" })}
          disabled={loading}
          className="shrink-0 rounded border border-gray-300 px-2 py-1 text-xs"
          title="Passer en cours"
        >
          En cours
        </button>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </li>
  );
}
