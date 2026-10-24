"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PRIORITIES } from "@/lib/tasks";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

type Option = { id: string; name: string };
type ProjectOption = Option & { product_id: string | null };

export default function TaskForm({
  workspaceId,
  userId,
  projects,
  categories,
}: {
  workspaceId: string;
  userId: string;
  projects: ProjectOption[];
  categories: Option[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [expectedResult, setExpectedResult] = useState("");
  const [projectId, setProjectId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [priority, setPriority] = useState(3);
  const [minutes, setMinutes] = useState(60);
  const [dueAt, setDueAt] = useState("");
  const [weekly, setWeekly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) {
      setError("La durée doit être comprise entre 5 et 1440 minutes.");
      return;
    }
    setLoading(true);
    const project = projects.find((p) => p.id === projectId);
    const { error } = await createClient()
      .from("tasks")
      .insert({
        workspace_id: workspaceId,
        owner_user_id: userId,
        title: title.trim(),
        description: description.trim() || null,
        expected_result: expectedResult.trim() || null,
        project_id: projectId || null,
        product_id: project?.product_id ?? null,
        category_id: categoryId || null,
        priority,
        estimated_minutes: minutes,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        recurrence_config: weekly ? { freq: "weekly" } : null,
      });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setTitle("");
    setDescription("");
    setExpectedResult("");
    setDueAt("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="task-title" className="block text-sm font-medium">
          Titre
        </label>
        <input
          id="task-title"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="task-desc" className="block text-sm font-medium">
          Description (facultatif)
        </label>
        <textarea
          id="task-desc"
          maxLength={1000}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="task-result" className="block text-sm font-medium">
          Résultat attendu (facultatif)
        </label>
        <input
          id="task-result"
          maxLength={300}
          value={expectedResult}
          onChange={(e) => setExpectedResult(e.target.value)}
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="task-project" className="block text-sm font-medium">
            Projet
          </label>
          <select
            id="task-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={inputClass}
          >
            <option value="">Aucun projet</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="task-category" className="block text-sm font-medium">
            Catégorie
          </label>
          <select
            id="task-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={inputClass}
          >
            <option value="">Aucune catégorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="task-priority" className="block text-sm font-medium">
            Priorité
          </label>
          <select
            id="task-priority"
            value={priority}
            onChange={(e) => setPriority(Number(e.target.value))}
            className={inputClass}
          >
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="task-minutes" className="block text-sm font-medium">
            Durée estimée (minutes)
          </label>
          <input
            id="task-minutes"
            type="number"
            required
            min={5}
            max={1440}
            step={5}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="task-due" className="block text-sm font-medium">
          Échéance (facultatif)
        </label>
        <input
          id="task-due"
          type="datetime-local"
          value={dueAt}
          onChange={(e) => setDueAt(e.target.value)}
          className={inputClass}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
        Se répète chaque semaine une fois terminée
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Ajout..." : "Ajouter la tâche"}
      </button>
    </form>
  );
}
