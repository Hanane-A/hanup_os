import { createClient } from "@/lib/supabase/server";
import TaskForm from "@/components/taches/TaskForm";
import TaskStatusSelect from "@/components/taches/TaskStatusSelect";
import { priorityLabel } from "@/lib/tasks";

export default async function TachesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const [{ data: tasks }, { data: projects }, { data: categories }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("id, title, priority, estimated_minutes, due_at, status, project_id")
        .eq("owner_user_id", user.id)
        .order("priority")
        .order("due_at", { ascending: true, nullsFirst: false }),
      supabase
        .from("projects")
        .select("id, name, product_id")
        .neq("status", "archived")
        .order("name"),
      supabase.from("categories").select("id, name").order("name"),
    ]);

  const taskList = tasks ?? [];
  const projectList = projects ?? [];
  const categoryList = categories ?? [];
  const closed = ["done", "cancelled"];
  const openTasks = taskList.filter((t) => !closed.includes(t.status));
  const closedTasks = taskList.filter((t) => closed.includes(t.status));
  const projectName = (id: string | null) =>
    projectList.find((p) => p.id === id)?.name;

  const renderTask = (t: (typeof taskList)[number]) => (
    <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
      <div>
        <div className="font-medium">{t.title}</div>
        <div className="text-sm text-gray-600">
          {priorityLabel(t.priority)} · {t.estimated_minutes} min
          {projectName(t.project_id) ? " · " + projectName(t.project_id) : ""}
          {t.due_at
            ? " · échéance " +
              new Date(t.due_at).toLocaleString("fr-FR", {
                timeZone: "Europe/Paris",
                dateStyle: "short",
                timeStyle: "short",
              })
            : ""}
        </div>
      </div>
      <TaskStatusSelect id={t.id} status={t.status} />
    </li>
  );

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">Mes tâches</h1>
        <p className="mt-1 text-gray-600">
          Ces tâches alimenteront la génération de ton planning.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">À traiter ({openTasks.length})</h2>
        {openTasks.length === 0 ? (
          <p className="text-gray-600">
            Aucune tâche en cours. Ajoute la première ci-dessous.
          </p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {openTasks.map(renderTask)}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Ajouter une tâche</h2>
        <div className="rounded border border-gray-200 bg-white p-4">
          <TaskForm
            workspaceId={workspace.id}
            userId={user.id}
            projects={projectList}
            categories={categoryList}
          />
        </div>
      </section>

      {closedTasks.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">
            Terminées ou annulées ({closedTasks.length})
          </h2>
          <ul className="divide-y rounded border border-gray-200 bg-white opacity-70">
            {closedTasks.map(renderTask)}
          </ul>
        </section>
      )}
    </div>
  );
}
