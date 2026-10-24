import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { currentTimeMs } from "@/lib/clock";
import ValidateButton from "@/components/planning/ValidateButton";

const STATUS_LABELS: Record<string, string> = {
  draft: "Brouillon",
  proposed: "Proposition",
  validated: "Validé",
  archived: "Archivé",
};

const dayKeyOf = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));

const fmtTime = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));

const fmtDayLabel = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(day + "T00:00:00Z"));

type UnplacedItem = {
  taskId: string;
  explanation: string;
  remainingMinutes: number;
};

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, timezone")
    .limit(1)
    .maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const tz: string = workspace.timezone;
  const today = dayKeyOf(currentTimeMs(), tz);
  const currentMonday = addDays(today, 1 - weekdayOf(today));
  const weekStart =
    week && /^\d{4}-\d{2}-\d{2}$/.test(week) && weekdayOf(week) === 1
      ? week
      : currentMonday;

  const { data: plans } = await supabase
    .from("weekly_plans")
    .select("id, version, status, result, generated_at, validated_at")
    .eq("user_id", user.id)
    .eq("week_start", weekStart)
    .neq("status", "archived")
    .order("version", { ascending: false });

  const planList = plans ?? [];
  const plan =
    planList.find((p) => p.status === "validated") ?? planList[0] ?? null;

  let blocks: { task_id: string; scheduled_start: string; scheduled_end: string }[] = [];
  const titles = new Map<string, string>();

  if (plan) {
    const { data: assignments } = await supabase
      .from("plan_task_assignments")
      .select("task_id, scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id)
      .order("scheduled_start");
    blocks = assignments ?? [];

    const taskIds = [
      ...new Set([
        ...blocks.map((b) => b.task_id),
        ...(((plan.result as { unplaced?: UnplacedItem[] })?.unplaced ?? []).map(
          (u) => u.taskId
        )),
      ]),
    ];
    if (taskIds.length > 0) {
      const { data: tasks } = await supabase
        .from("tasks")
        .select("id, title")
        .in("id", taskIds);
      for (const t of tasks ?? []) titles.set(t.id, t.title);
    }
  }

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = new Map<string, typeof blocks>();
  for (const b of blocks) {
    const key = dayKeyOf(new Date(b.scheduled_start).getTime(), tz);
    byDay.set(key, [...(byDay.get(key) ?? []), b]);
  }
  const unplaced: UnplacedItem[] =
    (plan?.result as { unplaced?: UnplacedItem[] } | undefined)?.unplaced ?? [];

  const weekLabel = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(weekStart + "T00:00:00Z"));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Mon planning</h1>
        <p className="mt-1 text-gray-600">Semaine du {weekLabel}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link
            href={"/planning?week=" + addDays(weekStart, -7)}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Semaine précédente
          </Link>
          <Link
            href={"/planning?week=" + addDays(weekStart, 7)}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Semaine suivante
          </Link>
          <Link
            href={"/planifier?week=" + weekStart}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Générer cette semaine
          </Link>
        </div>
      </div>

      {!plan ? (
        <p className="text-gray-600">
          Aucun planning enregistré pour cette semaine. Utilise « Générer cette
          semaine » pour en créer un.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded border border-gray-200 bg-white p-4">
            <div>
              <div className="font-medium">
                Version {plan.version} · {STATUS_LABELS[plan.status] ?? plan.status}
              </div>
              <div className="text-sm text-gray-600">
                {"Générée le " +
                  new Date(plan.generated_at).toLocaleString("fr-FR", {
                    timeZone: tz,
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                {plan.validated_at
                  ? " · validée le " +
                    new Date(plan.validated_at).toLocaleString("fr-FR", {
                      timeZone: tz,
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : ""}
              </div>
            </div>
            {(plan.status === "draft" || plan.status === "proposed") && (
              <ValidateButton planId={plan.id} />
            )}
          </div>

          <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              return (
                <div
                  key={day}
                  className="rounded border border-gray-200 bg-white"
                >
                  <div className="border-b border-gray-200 px-4 py-2 font-medium capitalize">
                    {fmtDayLabel(day)}
                  </div>
                  {list.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-gray-500">
                      Rien de planifié.
                    </p>
                  ) : (
                    <ul className="divide-y">
                      {list.map((b, i) => (
                        <li key={i} className="flex gap-3 px-4 py-2 text-sm">
                          <span className="w-24 shrink-0 text-gray-600">
                            {fmtTime(new Date(b.scheduled_start).getTime(), tz)} -{" "}
                            {fmtTime(new Date(b.scheduled_end).getTime(), tz)}
                          </span>
                          <span>{titles.get(b.task_id) ?? "Tâche supprimée"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>

          {unplaced.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                Tâches non placées ({unplaced.length})
              </h2>
              <ul className="divide-y rounded border border-red-200 bg-white">
                {unplaced.map((u) => (
                  <li key={u.taskId} className="px-4 py-3">
                    <div className="font-medium">
                      {titles.get(u.taskId) ?? "Tâche supprimée"}
                    </div>
                    <div className="text-sm text-gray-600">
                      {u.explanation}
                      {u.remainingMinutes > 0
                        ? " Reste : " + u.remainingMinutes + " min."
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {planList.length > 1 && (
            <section className="space-y-2">
              <h2 className="text-lg font-semibold">Autres versions</h2>
              <p className="text-sm text-gray-600">
                {planList
                  .filter((p) => p.id !== plan.id)
                  .map(
                    (p) =>
                      "Version " + p.version + " (" + (STATUS_LABELS[p.status] ?? p.status) + ")"
                  )
                  .join(" · ")}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
