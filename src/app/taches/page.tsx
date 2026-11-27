import Link from "next/link";
import QuickTaskAdd from "@/components/taches/QuickTaskAdd";
import TaskItem, { type TaskRowData } from "@/components/taches/TaskItem";
import { currentTimeMs } from "@/lib/clock";
import { formatHours, formatWhen } from "@/lib/format";
import { isMissingRelation } from "@/lib/supabase/errors";
import { statusLabel } from "@/lib/tasks";
import { getAppContext } from "@/lib/workspace";

const VIEWS = [
  { value: "ouvertes", label: "À faire" },
  { value: "retard", label: "En retard" },
  { value: "terminees", label: "Terminées" },
  { value: "toutes", label: "Toutes" },
];

const EVENT_LABELS: Record<string, string> = {
  created: "Créée",
  status: "Statut",
  updated: "Modifiée",
};

export default async function TachesPage({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string; projet?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const now = currentTimeMs();
  const view = VIEWS.some((v) => v.value === params.vue) ? params.vue! : "ouvertes";

  const [{ data: tasks }, { data: projects }, eventsRes] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, description, priority, estimated_minutes, due_at, status, project_id, recurrence_config, updated_at")
      .eq("owner_user_id", user.id)
      .order("priority")
      .order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("projects").select("id, name, product_id").neq("status", "archived").order("name"),
    supabase
      .from("task_events")
      .select("id, event_type, created_at, new_value")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const all = (tasks ?? []) as (TaskRowData & { updated_at: string })[];
  const projectList = projects ?? [];
  const projectName = (id: string | null) => projectList.find((p) => p.id === id)?.name ?? null;

  const isClosed = (t: TaskRowData) => t.status === "done" || t.status === "cancelled";
  const isOverdue = (t: TaskRowData) => !isClosed(t) && t.due_at !== null && new Date(t.due_at).getTime() < now;
  const open = all.filter((t) => !isClosed(t));
  const overdue = open.filter(isOverdue);
  const openMinutes = open.reduce((sum, t) => sum + t.estimated_minutes, 0);

  let list = all;
  if (view === "ouvertes") list = [...overdue, ...open.filter((t) => !isOverdue(t))];
  if (view === "retard") list = overdue;
  if (view === "terminees")
    list = all
      .filter(isClosed)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 50);
  if (params.projet) list = list.filter((t) => t.project_id === params.projet);

  const href = (vue: string, projet?: string) =>
    "/taches?vue=" + vue + (projet ? "&projet=" + projet : "");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Exécuter</p>
          <h1 className="mt-1">Mes tâches</h1>
          <p className="mono mt-1 text-sm text-[#5c6b80]">
            {open.length} ouverte{open.length > 1 ? "s" : ""} · {formatHours(openMinutes)} estimées
            {overdue.length > 0 ? <span className="down"> · {overdue.length} en retard</span> : null}
          </p>
        </div>
        <Link href="/planifier" className="rounded bg-gray-900 px-4 py-2 text-sm text-white">
          Planifier la semaine
        </Link>
      </div>

      <QuickTaskAdd workspaceId={workspace.id} userId={user.id} projects={projectList} />

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtres">
        {VIEWS.map((v) => (
          <Link
            key={v.value}
            href={href(v.value, params.projet)}
            className="mono rounded border px-3 py-1.5 text-xs uppercase tracking-wider"
            style={{
              borderColor: view === v.value ? "var(--up)" : "var(--line-2)",
              color: view === v.value ? "var(--up)" : "var(--muted)",
            }}
          >
            {v.label}
            {v.value === "retard" && overdue.length > 0 ? " " + overdue.length : ""}
          </Link>
        ))}
        {projectList.map((p) => (
          <Link
            key={p.id}
            href={params.projet === p.id ? href(view) : href(view, p.id)}
            className="rounded border px-3 py-1.5 text-xs"
            style={{
              borderColor: params.projet === p.id ? "var(--up)" : "var(--line)",
              color: params.projet === p.id ? "var(--up)" : "var(--muted)",
            }}
          >
            {p.name}
          </Link>
        ))}
      </nav>

      {list.length === 0 ? (
        <p className="panel p-4 text-sm text-[#5c6b80]">
          {view === "retard" ? "Rien en retard. Bien joué." : "Aucune tâche ici. Tape un titre au-dessus puis Entrée."}
        </p>
      ) : (
        <ul className="panel divide-y" style={{ borderColor: "var(--line)" }}>
          {list.map((t) => (
            <TaskItem key={t.id} task={t} projects={projectList} projectName={projectName(t.project_id)} now={now} />
          ))}
        </ul>
      )}
      <p className="text-xs text-[#5c6b80]">
        Coche pour terminer. Touche une tâche pour tout modifier : titre, priorité, durée, échéance, projet, statut ou suppression.
      </p>

      {!isMissingRelation(eventsRes.error) && (eventsRes.data ?? []).length > 0 && (
        <details className="panel p-3 text-sm">
          <summary className="label cursor-pointer">Historique récent</summary>
          <ul className="mt-2 space-y-1">
            {(eventsRes.data ?? []).map((event) => {
              const value = event.new_value as { status?: string; title?: string } | null;
              return (
                <li key={event.id} className="text-[#5c6b80]">
                  <span className="mono">{formatWhen(event.created_at, workspace.timezone)}</span> ·{" "}
                  {EVENT_LABELS[event.event_type] ?? event.event_type}
                  {value?.title ? " · " + value.title : ""}
                  {event.event_type === "status" && value?.status ? " → " + statusLabel(value.status) : ""}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
