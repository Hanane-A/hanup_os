import Link from "next/link";
import PrintButton from "@/components/planning/PrintButton";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatDayLabel, formatTime } from "@/lib/format";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { getAppContext } from "@/lib/workspace";

export default async function ImprimerPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; orientation?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const today = dayKey(currentTimeMs(), tz);
  const weekStart =
    params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week) && weekdayOf(params.week) === 1
      ? params.week
      : addDays(today, 1 - weekdayOf(today));
  const landscape = params.orientation === "landscape";
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  const [plansRes, objectivesRes, tasksRes] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select("id, version, status")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false })
      .limit(1),
    supabase.from("objectives").select("title, target_value, unit").eq("status", "active").limit(5),
    supabase
      .from("tasks")
      .select("id, title, estimated_minutes, status")
      .eq("owner_user_id", user.id)
      .in("status", ["todo", "in_progress", "postponed"])
      .order("priority"),
  ]);

  const plan = plansRes.data?.[0];
  let blocks: { task_id: string; scheduled_start: string; scheduled_end: string }[] = [];
  if (plan) {
    const { data } = await supabase
      .from("plan_task_assignments")
      .select("task_id, scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id)
      .order("scheduled_start");
    blocks = data ?? [];
  }
  const titles = new Map((tasksRes.data ?? []).map((task) => [task.id, task.title]));
  const { data: named } = blocks.length
    ? await supabase.from("tasks").select("id, title").in("id", [...new Set(blocks.map((block) => block.task_id))])
    : { data: [] };
  for (const task of named ?? []) titles.set(task.id, task.title);

  return (
    <div className="mx-auto max-w-4xl space-y-6 bg-white text-black">
      <style>{`@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 12mm; }`}</style>
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link href={"/planning?week=" + weekStart} className="text-sm underline">
          Retour au planning
        </Link>
        <Link href={"/planning/imprimer?week=" + weekStart} className="text-sm underline">
          Portrait
        </Link>
        <Link href={"/planning/imprimer?week=" + weekStart + "&orientation=landscape"} className="text-sm underline">
          Paysage
        </Link>
        <PrintButton />
      </div>
      <header>
        <h1 className="text-2xl font-semibold">HANUP OS — semaine du {formatDayLabel(weekStart)}</h1>
        <p className="text-sm">{workspace.name}{plan ? " · version " + plan.version + " · " + plan.status : ""}</p>
      </header>
      <section>
        <h2 className="text-lg font-semibold">Objectifs prioritaires</h2>
        {(objectivesRes.data ?? []).length === 0 ? (
          <p className="text-sm">Aucun objectif actif.</p>
        ) : (
          <ul className="mt-2 text-sm">
            {(objectivesRes.data ?? []).map((objective) => (
              <li key={objective.title}>
                <span className="print-check" />
                {objective.title}
                {objective.target_value !== null ? " · " + objective.target_value + (objective.unit ? " " + objective.unit : "") : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={landscape ? "grid grid-cols-2 gap-3" : "space-y-3"}>
        {days.map((day) => {
          const list = blocks.filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === day);
          return (
            <div key={day} className="break-inside-avoid border border-black">
              <div className="border-b border-black px-2 py-1 text-sm font-semibold capitalize">{formatDayLabel(day)}</div>
              {list.length === 0 ? (
                <p className="px-2 py-2 text-sm"> </p>
              ) : (
                <ul>
                  {list.map((block) => (
                    <li key={block.scheduled_start + block.task_id} className="flex gap-2 border-t border-black px-2 py-1 text-sm">
                      <span className="print-check" />
                      <span className="w-28 shrink-0">
                        {formatTime(new Date(block.scheduled_start).getTime(), tz)}–{formatTime(new Date(block.scheduled_end).getTime(), tz)}
                      </span>
                      <span>{titles.get(block.task_id) ?? "Tâche"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>
      <section>
        <h2 className="text-lg font-semibold">Tâches</h2>
        <ul className="mt-2 text-sm">
          {(tasksRes.data ?? []).map((task) => (
            <li key={task.id}>
              <span className="print-check" />
              {task.title} · {task.estimated_minutes} min
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Notes</h2>
        <div className="mt-2 h-40 border border-black" />
      </section>
      <section>
        <h2 className="text-lg font-semibold">Bilan de fin de semaine</h2>
        <p className="mt-2 text-sm">Fait :</p>
        <div className="mt-1 h-16 border border-black" />
        <p className="mt-2 text-sm">À changer :</p>
        <div className="mt-1 h-16 border border-black" />
      </section>
    </div>
  );
}
