import Link from "next/link";
import DailyReviewForm from "@/components/bilan/DailyReviewForm";
import FocusTimer from "@/components/bilan/FocusTimer";
import TimeEntryForm from "@/components/bilan/TimeEntryForm";
import MigrationNotice from "@/components/MigrationNotice";
import { currentTimeMs } from "@/lib/clock";
import { dayKey } from "@/lib/format";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";

export default async function BilanPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const today = dayKey(currentTimeMs(), tz);
  // Lundi de la semaine en cours : le bilan hebdo et le planning partent de là.
  const weekStart = addDays(today, 1 - weekdayOf(today));

  const [tasksRes, reviewRes, sessionRes, plansRes] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, estimated_minutes, status, completed_at")
      .eq("owner_user_id", user.id)
      .in("status", ["todo", "in_progress", "done"]),
    supabase
      .from("daily_reviews")
      .select("id, planned_minutes, actual_minutes, focus_minutes, commercial_actions, blockers, variance_reason, energy, lesson, tomorrow_priority")
      .eq("user_id", user.id)
      .eq("review_date", today)
      .maybeSingle(),
    supabase
      .from("focus_sessions")
      .select("id, started_at, task_id")
      .eq("user_id", user.id)
      .is("ended_at", null)
      .maybeSingle(),
    supabase
      .from("weekly_plans")
      .select("id, status")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false }),
  ]);

  if ([reviewRes.error, sessionRes.error].some((error) => isMissingRelation(error))) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Mon bilan du jour</h1>
        <MigrationNotice />
      </div>
    );
  }

  let planned = 0;
  // Le planning validé fait foi ; à défaut, le dernier brouillon de la semaine.
  const plan =
    (plansRes.data ?? []).find((p) => p.status === "validated") ?? plansRes.data?.[0];
  if (plan) {
    const { data: blocks } = await supabase
      .from("plan_task_assignments")
      .select("scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id);
    for (const block of blocks ?? []) {
      if (dayKey(new Date(block.scheduled_start).getTime(), tz) !== today) continue;
      planned += Math.round(
        (new Date(block.scheduled_end).getTime() - new Date(block.scheduled_start).getTime()) / 60000
      );
    }
  }

  const review = reviewRes.data;
  let items: { task_id: string; actual_minutes: number; completed: boolean }[] = [];
  if (review) {
    const { data } = await supabase
      .from("daily_review_items")
      .select("task_id, actual_minutes, completed")
      .eq("review_id", review.id);
    items = data ?? [];
  }
  const itemByTask = new Map(items.map((item) => [item.task_id, item]));
  const tasks = (tasksRes.data ?? []).filter((task) => {
    if (task.status !== "done") return true;
    return task.completed_at && dayKey(new Date(task.completed_at).getTime(), tz) === today;
  });

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Exécuter</p>
        <h1 className="mt-1">Mon bilan du jour</h1>
        <p className="mt-1 text-sm text-gray-600">
          Cinq minutes le soir : coche ce qui est fait, note le temps réel et la priorité de demain. Rempli, il rapporte +10 pts au Boost.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link href={"/bilan/semaine?week=" + weekStart} className="rounded border border-gray-300 px-3 py-2">
            Bilan de la semaine
          </Link>
          <Link href="/planning" className="rounded border border-gray-300 px-3 py-2">
            Planning du jour
          </Link>
        </div>
      </div>
      <FocusTimer
        workspaceId={workspace.id}
        userId={user.id}
        openSession={sessionRes.data}
        tasks={tasks.map((task) => ({ id: task.id, title: task.title }))}
      />
      <TimeEntryForm
        workspaceId={workspace.id}
        userId={user.id}
        tasks={tasks.map((task) => ({ id: task.id, title: task.title }))}
      />
      <div className="rounded border border-gray-200 bg-white p-4">
        <DailyReviewForm
          workspaceId={workspace.id}
          userId={user.id}
          reviewDate={today}
          plannedMinutes={review?.planned_minutes ?? planned}
          tasks={tasks.map((task) => {
            const item = itemByTask.get(task.id);
            const done = item?.completed ?? task.status === "done";
            return {
              id: task.id,
              title: task.title,
              estimated: task.estimated_minutes,
              done,
              originalDone: done,
              actual: item?.actual_minutes ?? task.estimated_minutes,
            };
          })}
          initial={{
            actual: review?.actual_minutes ?? planned,
            focus: review?.focus_minutes ?? 0,
            commercial: review?.commercial_actions ?? "",
            blockers: review?.blockers ?? "",
            variance: review?.variance_reason ?? "",
            energy: review?.energy ? String(review.energy) : "",
            lesson: review?.lesson ?? "",
            tomorrow: review?.tomorrow_priority ?? "",
          }}
        />
      </div>
    </div>
  );
}
