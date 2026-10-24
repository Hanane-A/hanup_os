import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatDayLabel, formatHours } from "@/lib/format";
import { commercialKpis, productivityKpis, type TaskInput } from "@/lib/kpi/formulas";
import { periodFrom } from "@/lib/kpi/periods";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { weeklyNotes } from "@/lib/reviews/weekly";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

export default async function BilanSemainePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const today = dayKey(currentTimeMs(), tz);
  const weekStart =
    week && /^\d{4}-\d{2}-\d{2}$/.test(week) && weekdayOf(week) === 1
      ? week
      : addDays(today, 1 - weekdayOf(today));
  const period = periodFrom("week", weekStart, tz);
  const previous = periodFrom("week", addDays(weekStart, -7), tz);

  const [tasksRes, reviewsRes, plansRes, opportunitiesRes, activitiesRes] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, status, due_at, created_at, updated_at, completed_at, category_id")
      .eq("owner_user_id", user.id),
    supabase.from("daily_reviews").select("review_date, planned_minutes, actual_minutes, focus_minutes, blockers, lesson").eq("user_id", user.id),
    supabase
      .from("weekly_plans")
      .select("id, status, result, version")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false })
      .limit(1),
    supabase.from("opportunities").select("id, account_id, product_id, stage, created_at, won_at, lost_at, owner_user_id"),
    supabase.from("commercial_activities").select("account_id, activity_type, happened_at, user_id, product_id"),
  ]);

  if ([reviewsRes.error, opportunitiesRes.error].some((error) => isMissingRelation(error))) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Bilan de la semaine</h1>
        <MigrationNotice />
      </div>
    );
  }

  const tasks = tasksRes.data ?? [];
  const asInput = (rows: typeof tasks): TaskInput[] =>
    rows.map((task) => ({
      status: task.status,
      dueAt: task.due_at,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      completedAt: task.completed_at,
    }));
  const productivity = productivityKpis(asInput(tasks), period);
  const previousProductivity = productivityKpis(asInput(tasks), previous);
  const reviews = (reviewsRes.data ?? []).filter(
    (review) => review.review_date >= period.startDate && review.review_date < period.endDate
  );
  const commercial = commercialKpis(
    (activitiesRes.data ?? []).map((row) => ({
      accountId: row.account_id,
      type: row.activity_type,
      happenedAt: row.happened_at,
      userId: row.user_id,
      productId: row.product_id,
    })),
    (opportunitiesRes.data ?? []).map((row) => ({
      id: row.id,
      accountId: row.account_id,
      productId: row.product_id,
      stage: row.stage,
      createdAt: row.created_at,
      wonAt: row.won_at,
      lostAt: row.lost_at,
      ownerUserId: row.owner_user_id,
    })),
    period
  );
  const plan = plansRes.data?.[0];
  const unplaced = Array.isArray((plan?.result as { unplaced?: unknown[] } | undefined)?.unplaced)
    ? ((plan?.result as { unplaced: unknown[] }).unplaced.length)
    : 0;
  const overload = Array.isArray((plan?.result as { warnings?: { code?: string }[] } | undefined)?.warnings)
    ? ((plan?.result as { warnings: { code?: string }[] }).warnings).some((warning) => warning.code === "overload")
    : false;
  const planned = reviews.reduce((sum, review) => sum + review.planned_minutes, 0);
  const actual = reviews.reduce((sum, review) => sum + review.actual_minutes, 0);
  const notes = weeklyNotes({
    tasksCompleted: productivity.completed,
    tasksOpen: tasks.filter((task) => task.status === "todo" || task.status === "in_progress" || task.status === "postponed").length,
    unplacedCount: unplaced,
    overload,
    postponed: productivity.postponed,
    focusMinutes: reviews.reduce((sum, review) => sum + review.focus_minutes, 0),
    plannedMinutes: reviews.length ? planned : null,
    actualMinutes: reviews.length ? actual : null,
    won: commercial.won,
    lost: commercial.lost,
  });
  const unfinished = tasks.filter((task) => task.status === "todo" || task.status === "in_progress" || task.status === "postponed");

  const { data: categories } = await supabase.from("categories").select("id, name");
  const categoryName = new Map((categories ?? []).map((category) => [category.id, category.name]));
  const byCategory = new Map<string, number>();
  const reviewIds = (
    await supabase
      .from("daily_reviews")
      .select("id")
      .eq("user_id", user.id)
      .gte("review_date", period.startDate)
      .lt("review_date", period.endDate)
  ).data?.map((row) => row.id) ?? [];
  const { data: items } = reviewIds.length
    ? await supabase.from("daily_review_items").select("actual_minutes, task_id").in("review_id", reviewIds)
    : { data: [] as { actual_minutes: number; task_id: string }[] };
  for (const item of items ?? []) {
    const task = tasks.find((row) => row.id === item.task_id);
    const name = task?.category_id ? categoryName.get(task.category_id) ?? "Sans catégorie" : "Sans catégorie";
    byCategory.set(name, (byCategory.get(name) ?? 0) + item.actual_minutes);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Bilan de la semaine</h1>
        <p className="mt-1 text-gray-600">Semaine du {formatDayLabel(weekStart)}</p>
        <div className="mt-3 flex gap-3 text-sm">
          <Link href={"/bilan/semaine?week=" + addDays(weekStart, -7)} className="rounded border border-gray-300 px-3 py-1">
            Semaine précédente
          </Link>
          <Link href={"/bilan/semaine?week=" + addDays(weekStart, 7)} className="rounded border border-gray-300 px-3 py-1">
            Semaine suivante
          </Link>
        </div>
      </div>

      {reviews.length === 0 && productivity.completed === 0 && commercial.interactions === 0 ? (
        <p className="text-gray-600">Aucun bilan ni résultat enregistré sur cette semaine.</p>
      ) : (
        <>
          <section>
            <h2 className="text-lg font-semibold">Faits</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {notes.filter((note) => note.kind === "fact").map((note) => (
                <li key={note.text}>{note.text}</li>
              ))}
              <li>
                Semaine précédente : {previousProductivity.completed} tâche
                {previousProductivity.completed > 1 ? "s" : ""} terminée
                {previousProductivity.completed > 1 ? "s" : ""}.
              </li>
              <li>Focus saisi : {formatHours(reviews.reduce((sum, review) => sum + review.focus_minutes, 0))}.</li>
              <li>
                Commercial : {commercial.contacts} comptes contactés, {commercial.meetings} rendez-vous, {commercial.won} gagné, {commercial.lost} perdu.
              </li>
            </ul>
          </section>
          <section>
            <h2 className="text-lg font-semibold">Heures par catégorie</h2>
            {byCategory.size === 0 ? (
              <p className="mt-2 text-sm text-gray-600">Pas encore de temps réel saisi par tâche.</p>
            ) : (
              <ul className="mt-2 text-sm">
                {[...byCategory.entries()].map(([name, minutes]) => (
                  <li key={name}>{name} · {formatHours(minutes)}</li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Tâches encore ouvertes</h2>
            {unfinished.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">Aucune.</p>
            ) : (
              <ul className="mt-2 list-disc pl-5 text-sm">
                {unfinished.map((task) => (
                  <li key={task.id}>{task.title}</li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Blocages et leçons</h2>
            {reviews.every((review) => !review.blockers && !review.lesson) ? (
              <p className="mt-2 text-sm text-gray-600">Rien de noté dans les bilans.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {reviews.map((review) => (
                  <li key={review.review_date}>
                    <span className="font-medium">{formatDayLabel(review.review_date)}.</span>{" "}
                    {review.blockers ? "Blocage : " + review.blockers + ". " : ""}
                    {review.lesson ? "Leçon : " + review.lesson : ""}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Pistes, pas un jugement</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {notes.filter((note) => note.kind === "suggestion").map((note) => (
                <li key={note.text}>{note.text}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
