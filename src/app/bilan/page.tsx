import Link from "next/link";
import DailyReviewForm from "@/components/bilan/DailyReviewForm";
import FocusTimer from "@/components/bilan/FocusTimer";
import TimeEntryForm from "@/components/bilan/TimeEntryForm";
import MigrationNotice from "@/components/MigrationNotice";
import { currentTimeMs } from "@/lib/clock";
import { dayKey } from "@/lib/format";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

export default async function BilanPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const today = dayKey(currentTimeMs(), tz);
  const weekStart = today;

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
      .select("id")
      .eq("user_id", user.id)
      .order("version", { ascending: false })
      .limit(1),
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
  const plan = plansRes.data?.[0];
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
        <h1 className="text-2xl font-semibold">Mon bilan du jour</h1>
        <p className="mt-1 text-gray-600">Cinq minutes suffisent. Le chronomètre reste facultatif.</p>
        <Link href={"/bilan/semaine?week=" + weekStart} className="mt-2 inline-block text-sm underline">
          Voir le bilan de la semaine
        </Link>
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
