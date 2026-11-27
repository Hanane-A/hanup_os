import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, weekdayOf, type RuleInput } from "@/lib/planning/recurrence";
import { buildFreeIntervals, weekWindow } from "@/lib/planning/free-time";
import {
  DEFAULT_CONFIG,
  planTasks,
  type EngineConfig,
  type EngineTask,
} from "@/lib/planning/engine";
import SaveDraftButton from "@/components/planning/SaveDraftButton";
import { currentTimeMs } from "@/lib/clock";

const VERSION_LABELS: Record<string, string> = {
  draft: "Brouillon",
  proposed: "Proposition",
  validated: "Validée",
  archived: "Remplacée",
};

const dayKeyOf = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));

const fmtDay = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: tz,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(ms));

const fmtTime = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));

const fmtHours = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h + " h" + (m ? " " + String(m).padStart(2, "0") : "");
};

export default async function PlanifierPage({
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
  const defaultWeek = addDays(today, 8 - weekdayOf(today));
  const weekStart =
    week && /^\d{4}-\d{2}-\d{2}$/.test(week) && weekdayOf(week) === 1
      ? week
      : defaultWeek;

  const window = weekWindow(weekStart, tz);

  const [
    { data: rules },
    { data: events },
    { data: tasks },
    { data: versions },
  ] = await Promise.all([
    supabase
      .from("availability_rules")
      .select("weekday, start_time, end_time, valid_from, valid_until, rule_type, timezone")
      .eq("user_id", user.id),
    supabase
      .from("calendar_events")
      .select("start_at, end_at, status")
      .eq("user_id", user.id)
      .lt("start_at", new Date(window.end).toISOString())
      .gt("end_at", new Date(window.start).toISOString()),
    supabase
      .from("tasks")
      .select("id, title, priority, estimated_minutes, due_at, created_at")
      .eq("owner_user_id", user.id)
      .in("status", ["todo", "in_progress", "postponed"]),
    supabase
      .from("weekly_plans")
      .select("id, version, status, generated_at")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .order("version", { ascending: false }),
  ]);

  const ruleList: RuleInput[] = rules ?? [];
  const taskRows = tasks ?? [];
  const engineTasks: EngineTask[] = taskRows.map(
    (t: {
      id: string;
      title: string;
      priority: number;
      estimated_minutes: number;
      due_at: string | null;
      created_at: string;
    }) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      estimatedMinutes: t.estimated_minutes,
      dueAt: t.due_at ? new Date(t.due_at).getTime() : null,
      createdAt: new Date(t.created_at).getTime(),
    })
  );
  const titles = new Map<string, string>(
    engineTasks.map((t) => [t.id, t.title])
  );

  const config: EngineConfig = {
    ...DEFAULT_CONFIG,
    timeZone: tz,
    now: currentTimeMs(),
  };

  const validated = (versions ?? []).find((v) => v.status === "validated");
  let locked: { taskId: string; start: number; end: number }[] = [];
  if (validated) {
    const [{ data: assignments }, { data: doneTasks }] = await Promise.all([
      supabase
        .from("plan_task_assignments")
        .select("task_id, scheduled_start, scheduled_end, assignment_status")
        .eq("weekly_plan_id", validated.id),
      supabase
        .from("tasks")
        .select("id")
        .eq("owner_user_id", user.id)
        .eq("status", "done"),
    ]);
    const doneIds = new Set((doneTasks ?? []).map((t) => t.id));
    locked = (assignments ?? [])
      .filter((a) => {
        const end = new Date(a.scheduled_end).getTime();
        return (
          doneIds.has(a.task_id) ||
          end <= config.now ||
          a.assignment_status === "done" ||
          a.assignment_status === "skipped"
        );
      })
      .map((a) => ({
        taskId: a.task_id,
        start: new Date(a.scheduled_start).getTime(),
        end: new Date(a.scheduled_end).getTime(),
      }));
  }

  const free = buildFreeIntervals(ruleList, events ?? [], weekStart, tz);
  const plan = planTasks(engineTasks, free, config, locked);

  const hasAvailable = ruleList.some((r) => r.rule_type === "available");
  const blocks = [...plan.blocks].sort((a, b) => a.start - b.start);
  const byDay = new Map<string, typeof blocks>();
  for (const b of blocks) {
    const key = dayKeyOf(b.start, tz);
    byDay.set(key, [...(byDay.get(key) ?? []), b]);
  }

  const weekLabel = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(weekStart + "T00:00:00Z"));

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Génération</p>
        <h1 className="mt-1">Planifier ma semaine</h1>
        <p className="mt-1 text-sm text-[#5c6b80]">
          Semaine du {weekLabel}. Aperçu calculé à partir de tes créneaux et de tes tâches ouvertes : rien n&apos;est enregistré tant que tu ne valides pas.
        </p>
        <div className="mt-3 flex gap-3 text-sm">
          <Link
            href={"/planifier?week=" + addDays(weekStart, -7)}
            className="rounded border border-gray-300 px-3 py-1"
          >
            ← Précédente
          </Link>
          <Link
            href={"/planifier?week=" + addDays(weekStart, 7)}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Suivante →
          </Link>
          <Link
            href={"/planning?week=" + weekStart}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Voir le planning
          </Link>
        </div>
      </div>

      {locked.length > 0 && (
        <p className="rounded border border-gray-200 bg-white p-4 text-sm">
          {locked.length} bloc{locked.length > 1 ? "s déjà passés ou réalisés sont conservés" : " déjà passé ou réalisé est conservé"}. La régénération ne les déplace pas.
        </p>
      )}

      {!hasAvailable && (
        <p className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
          Aucune plage « Prospérer » n&apos;est définie : le moteur utilise tout le temps non protégé, y compris très tôt ou très tard.{" "}
          <Link href="/parametres/disponibilites" className="font-semibold underline">
            Ajoute tes créneaux
          </Link>
          , puis importe les shifts et les cours de la semaine.
        </p>
      )}

      {engineTasks.length === 0 ? (
        <p className="text-gray-600">
          Aucune tâche à planifier.{" "}
          <Link href="/taches" className="underline">
            Ajoute des tâches
          </Link>{" "}
          puis reviens ici.
        </p>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Charge de la semaine</h2>
            <p className="text-sm text-gray-700">
              {"Temps libre : " +
                fmtHours(plan.load.freeMinutes) +
                " · Demandé : " +
                fmtHours(plan.load.requestedMinutes) +
                " · Placé : " +
                fmtHours(plan.load.placedMinutes) +
                " · Non placé : " +
                fmtHours(plan.load.unplacedMinutes)}
            </p>
            {plan.warnings.map((w) => (
              <p
                key={w.code}
                role="alert"
                className="rounded border border-amber-300 bg-amber-50 p-3 text-sm"
              >
                {w.message}
              </p>
            ))}
          </section>

          <section className="panel space-y-2 p-4">
            <p className="label">Étape suivante</p>
            <SaveDraftButton
              workspaceId={workspace.id}
              userId={user.id}
              weekStart={weekStart}
              plan={plan}
              config={config}
            />
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Planning proposé</h2>
            {blocks.length === 0 ? (
              <p className="text-gray-600">
                Aucun bloc n&apos;a pu être placé cette semaine.
              </p>
            ) : (
              [...byDay.entries()].map(([day, list]) => (
                <div
                  key={day}
                  className="rounded border border-gray-200 bg-white"
                >
                  <div className="border-b border-gray-200 px-4 py-2 font-medium capitalize">
                    {fmtDay(list[0].start, tz)}
                  </div>
                  <ul className="divide-y">
                    {list.map((b, i) => (
                      <li key={i} className="flex gap-4 px-4 py-2">
                        <span className="w-28 shrink-0 text-sm text-gray-600">
                          {fmtTime(b.start, tz)} - {fmtTime(b.end, tz)}
                        </span>
                        <span>{titles.get(b.taskId) ?? b.taskId}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>

          {plan.unplaced.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                Tâches non placées ({plan.unplaced.length})
              </h2>
              <ul className="divide-y rounded border border-red-200 bg-white">
                {plan.unplaced.map((u) => (
                  <li key={u.taskId} className="px-4 py-3">
                    <div className="font-medium">
                      {titles.get(u.taskId) ?? u.taskId}
                    </div>
                    <div className="text-sm text-gray-600">
                      {u.explanation}
                      {u.placedMinutes > 0
                        ? " Déjà placé : " + u.placedMinutes + " min."
                        : ""}
                      {u.remainingMinutes > 0
                        ? " Reste : " + u.remainingMinutes + " min."
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

        </>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Versions enregistrées</h2>
        {(versions ?? []).length === 0 ? (
          <p className="text-sm text-gray-600">
            Aucun brouillon enregistré pour cette semaine.
          </p>
        ) : (
          <ul className="text-sm text-gray-700">
            {(versions ?? []).map(
              (v: { version: number; status: string; generated_at: string }) => (
                <li key={v.version}>
                  {"Version " +
                    v.version +
                    " · " +
                    (VERSION_LABELS[v.status] ?? v.status) +
                    " · " +
                    new Date(v.generated_at).toLocaleString("fr-FR", {
                      timeZone: tz,
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                </li>
              )
            )}
          </ul>
        )}
      </section>
    </div>
  );
}

