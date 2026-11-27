import Link from "next/link";
import { activityLabel } from "@/lib/crm";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatDayLabel, formatEuros, formatHours, formatTime } from "@/lib/format";
import {
  BOOST_RULES,
  COMMERCIAL_ACTION_TYPES,
  currentStreak,
  daysBetween,
  isShiftDay,
  previousRecord,
  scoreDay,
  type DayScore,
} from "@/lib/boost/score";
import {
  overdueNow,
  revenueKpis,
  type SubscriptionInput,
  type TaskInput,
} from "@/lib/kpi/formulas";
import { periodFrom } from "@/lib/kpi/periods";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { getAppContext } from "@/lib/workspace";
import { loadFinance } from "@/lib/finance/load";
import { cashPosition, monthTotals } from "@/lib/finance/money";
import { incomeBySource, runwayMonths } from "@/lib/finance/revenue";
import { forecast } from "@/lib/finance/forecast";
import { loadExperiments, loadMetricData } from "@/lib/strategy/load";
import { computeMetric, evaluate, formatMetricValue, objectiveWindow } from "@/lib/strategy/metrics";

const HISTORY_DAYS = 90;
const STRIP_DAYS = 14;

type FeedItem = { at: number; tone: "up" | "down" | "muted"; tag: string; text: string };

export default async function Cockpit() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const now = currentTimeMs();
  const today = dayKey(now, tz);
  const yesterday = addDays(today, -1);
  const weekStart = addDays(today, 1 - weekdayOf(today));
  const historyStart = addDays(today, -(HISTORY_DAYS - 1));
  const sinceIso = new Date(now - (HISTORY_DAYS + 1) * 86400000).toISOString();

  const [
    tasksRes,
    plansRes,
    reviewsRes,
    sessionsRes,
    activitiesRes,
    rulesRes,
    workEventsRes,
    objectivesRes,
    subscriptionsRes,
    opportunitiesRes,
    productsRes,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, priority, status, due_at, created_at, updated_at, completed_at")
      .eq("owner_user_id", user.id),
    supabase
      .from("weekly_plans")
      .select("id, status, version")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false })
      .limit(1),
    supabase
      .from("daily_reviews")
      .select("review_date, focus_minutes")
      .eq("user_id", user.id)
      .gte("review_date", historyStart),
    supabase
      .from("focus_sessions")
      .select("started_at, ended_at")
      .eq("user_id", user.id)
      .not("ended_at", "is", null)
      .gte("started_at", sinceIso),
    supabase
      .from("commercial_activities")
      .select("activity_type, happened_at, summary")
      .eq("user_id", user.id)
      .gte("happened_at", sinceIso),
    supabase
      .from("availability_rules")
      .select("weekday, valid_from, valid_until")
      .eq("user_id", user.id)
      .eq("rule_type", "work"),
    supabase
      .from("calendar_events")
      .select("start_at")
      .eq("user_id", user.id)
      .eq("event_type", "work")
      .eq("status", "confirmed")
      .gte("start_at", sinceIso),
    supabase
      .from("objectives")
      .select("id, title, current_value, target_value, unit, metric_key, metric_filter, period_start, period_end, created_at")
      .eq("status", "active")
      .order("period_end", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase
      .from("subscriptions")
      .select("account_id, product_id, status, amount_cents, discount_cents, currency, billing_interval, started_at, cancelled_at"),
    supabase.from("opportunities").select("product_id, stage"),
    supabase.from("products").select("id, name").eq("status", "active").order("name"),
  ]);

  const finance = await loadFinance(ctx);
  const cash = finance.ready ? cashPosition(finance.accounts, finance.transactions) : null;
  const monthNet = finance.ready ? monthTotals(finance.transactions, today.slice(0, 7)).net : 0;
  const hasMoney = finance.ready && finance.accounts.some((a) => a.status === "active");
  const runway = cash ? runwayMonths(cash.total, finance.transactions, today.slice(0, 7)) : null;
  let cashLow: { day: string; balance: number } | null = null;
  if (cash && hasMoney) {
    const { data: recurringRows } = await supabase
      .from("recurring_items")
      .select("id, label, amount_cents, frequency, next_date, active")
      .eq("user_id", user.id)
      .eq("active", true);
    if (recurringRows && recurringRows.length > 0) {
      const f = forecast(
        cash.total,
        recurringRows.map((r) => ({
          id: r.id,
          label: r.label,
          amountCents: Number(r.amount_cents),
          frequency: r.frequency,
          nextDate: r.next_date,
          active: r.active,
        })),
        today,
        30
      );
      if (f.low.balance < 0) cashLow = f.low;
    }
  }
  const activitySourceIds = new Set(finance.sources.filter((s) => s.countsAsActivity).map((s) => s.id));
  const activityIncome = [...incomeBySource(finance.transactions, today.slice(0, 7)).entries()]
    .filter(([id]) => id !== null && activitySourceIds.has(id))
    .reduce((sum, [, cents]) => sum + cents, 0);

  // Expériences actives (phase 3)
  const experimentsData = await loadExperiments(ctx);
  const activeExperiments = experimentsData.experiments.filter((e) => e.status === "active");
  const experimentFrom = activeExperiments.reduce((min, e) => (e.startDate < min ? e.startDate : min), today);
  const experimentMetricData = activeExperiments.length ? await loadMetricData(ctx, experimentFrom, today) : null;
  const experimentCards = activeExperiments.map((e) => {
    const end = e.endDate < today ? e.endDate : today;
    const manual = (experimentsData.checkins.get(e.id) ?? [])
      .filter((c) => c.value !== null)
      .map((c) => ({ day: c.day, value: c.value as number }));
    const value = experimentMetricData ? computeMetric(e.metricKey, e.metricFilter, e.startDate, end, experimentMetricData, manual) : 0;
    return { e, value, evaluation: evaluate(value, e.targetValue, e.startDate, e.endDate, today) };
  });

  // Objectifs reliés à une métrique : valeur calculée sur leur période.
  const objectiveRows = objectivesRes.data ?? [];
  const autoObjectives = objectiveRows.filter((o) => o.metric_key);
  const objectiveWindows = new Map<string, { from: string; to: string }>(
    autoObjectives.map((o) => [
      o.id,
      objectiveWindow(o.period_start ?? null, o.period_end ?? null, dayKey(new Date(o.created_at).getTime(), tz), today),
    ])
  );
  const objectiveFrom = [...objectiveWindows.values()].reduce((min, w) => (w.from < min ? w.from : min), today);
  const objectiveData = autoObjectives.length ? await loadMetricData(ctx, objectiveFrom, today) : null;
  const objectiveValue = new Map<string, number>();
  for (const o of autoObjectives) {
    const w = objectiveWindows.get(o.id)!;
    objectiveValue.set(o.id, objectiveData ? computeMetric(o.metric_key, o.metric_filter ?? {}, w.from, w.to, objectiveData) : 0);
  }

  const tasks = tasksRes.data ?? [];
  const reviews = reviewsRes.data ?? [];
  const sessions = sessionsRes.data ?? [];
  const activities = activitiesRes.data ?? [];

  // ---------- Mode boost : agrégation par jour ----------
  const doneByDay = new Map<string, number[]>();
  for (const task of tasks) {
    if (task.status !== "done" || !task.completed_at) continue;
    const day = dayKey(new Date(task.completed_at).getTime(), tz);
    if (day < historyStart) continue;
    doneByDay.set(day, [...(doneByDay.get(day) ?? []), task.priority]);
  }
  const sessionMinutesByDay = new Map<string, number>();
  for (const session of sessions) {
    if (!session.ended_at) continue;
    const start = new Date(session.started_at).getTime();
    const minutes = Math.max(0, Math.round((new Date(session.ended_at).getTime() - start) / 60000));
    const day = dayKey(start, tz);
    sessionMinutesByDay.set(day, (sessionMinutesByDay.get(day) ?? 0) + minutes);
  }
  const reviewByDay = new Map(reviews.map((review) => [review.review_date as string, review.focus_minutes as number]));
  const commercialByDay = new Map<string, number>();
  for (const activity of activities) {
    if (!COMMERCIAL_ACTION_TYPES.has(activity.activity_type)) continue;
    const day = dayKey(new Date(activity.happened_at).getTime(), tz);
    commercialByDay.set(day, (commercialByDay.get(day) ?? 0) + 1);
  }
  const shiftRules = (rulesRes.data ?? []).map((rule) => ({
    weekday: rule.weekday,
    validFrom: rule.valid_from,
    validUntil: rule.valid_until,
  }));
  const workEventDays = new Set(
    (workEventsRes.data ?? []).map((event) => dayKey(new Date(event.start_at).getTime(), tz))
  );

  const scores: DayScore[] = daysBetween(historyStart, today).map((day) =>
    scoreDay({
      day,
      completedTaskPriorities: doneByDay.get(day) ?? [],
      focusMinutes: Math.max(sessionMinutesByDay.get(day) ?? 0, reviewByDay.get(day) ?? 0),
      commercialActions: commercialByDay.get(day) ?? 0,
      reviewFilled: reviewByDay.has(day),
      shiftDay: isShiftDay(day, shiftRules, workEventDays),
    })
  );
  const scoreByDay = new Map(scores.map((score) => [score.day, score]));
  const todayScore = scoreByDay.get(today)!;
  const yesterdayScore = scoreByDay.get(yesterday);
  const streak = currentStreak(scoreByDay, today);
  const record = previousRecord(scores, today);
  const newRecord = record > 0 && todayScore.points > record;
  const strip = scores.slice(-STRIP_DAYS);
  const progress = Math.min(100, Math.round((todayScore.points / todayScore.threshold) * 100));
  const missing = Math.max(0, todayScore.threshold - todayScore.points);
  const vsYesterday = yesterdayScore ? todayScore.points - yesterdayScore.points : null;

  // ---------- Semaine en cours contre la même période de la semaine précédente ----------
  const daysSoFar = daysBetween(weekStart, today);
  const lastWeekDays = daysSoFar.map((day) => addDays(day, -7));
  const sumOver = (days: string[], pick: (score: DayScore) => number) =>
    days.reduce((sum, day) => sum + (scoreByDay.get(day) ? pick(scoreByDay.get(day)!) : 0), 0);
  const tasksDoneOn = (days: string[]) => days.reduce((sum, day) => sum + (doneByDay.get(day)?.length ?? 0), 0);
  const focusOn = (days: string[]) =>
    days.reduce((sum, day) => sum + Math.max(sessionMinutesByDay.get(day) ?? 0, reviewByDay.get(day) ?? 0), 0);
  const commercialOn = (days: string[]) => days.reduce((sum, day) => sum + (commercialByDay.get(day) ?? 0), 0);
  const weekWins = daysSoFar.filter((day) => scoreByDay.get(day)?.won).length;
  const weekPoints = sumOver(daysSoFar, (score) => score.points);
  const lastWeekPoints = sumOver(lastWeekDays, (score) => score.points);

  const taskInputs: TaskInput[] = tasks.map((task) => ({
    status: task.status,
    dueAt: task.due_at,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    completedAt: task.completed_at,
  }));
  const late = overdueNow(taskInputs, now);

  const subscriptions: SubscriptionInput[] = (subscriptionsRes.data ?? []).map((row) => ({
    accountId: row.account_id,
    productId: row.product_id,
    status: row.status,
    amountCents: row.amount_cents,
    discountCents: row.discount_cents ?? 0,
    currency: row.currency,
    billingInterval: row.billing_interval,
    startedAt: row.started_at,
    cancelledAt: row.cancelled_at,
  }));
  const period = periodFrom("week", today, tz);
  const mrr = revenueKpis(subscriptions, [], period).mrrCents;
  const products = productsRes.data ?? [];
  const closedStages = new Set(["gagne", "perdu"]);
  const opportunities = opportunitiesRes.data ?? [];

  // ---------- Aujourd'hui : blocs du planning ----------
  const plan = (plansRes.data ?? [])[0];
  let blocks: { task_id: string; scheduled_start: string; scheduled_end: string }[] = [];
  if (plan) {
    const { data } = await supabase
      .from("plan_task_assignments")
      .select("task_id, scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id)
      .order("scheduled_start");
    blocks = (data ?? []).filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === today);
  }
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const openTasks = tasks
    .filter((task) => task.status === "todo" || task.status === "in_progress")
    .sort((a, b) => a.priority - b.priority);

  // ---------- Fil d'activité (48 dernières heures) ----------
  const feedSince = now - 48 * 3600000;
  const feed: FeedItem[] = [];
  for (const task of tasks) {
    if (!task.completed_at) continue;
    const at = new Date(task.completed_at).getTime();
    if (at >= feedSince) feed.push({ at, tone: "up", tag: "FAIT", text: task.title });
  }
  for (const activity of activities) {
    const at = new Date(activity.happened_at).getTime();
    if (at >= feedSince)
      feed.push({
        at,
        tone: COMMERCIAL_ACTION_TYPES.has(activity.activity_type) ? "up" : "muted",
        tag: activityLabel(activity.activity_type).toUpperCase(),
        text: activity.summary,
      });
  }
  for (const session of sessions) {
    if (!session.ended_at) continue;
    const at = new Date(session.ended_at).getTime();
    const minutes = Math.round((at - new Date(session.started_at).getTime()) / 60000);
    if (at >= feedSince) feed.push({ at, tone: "muted", tag: "FOCUS", text: formatHours(minutes) + " de concentration" });
  }
  feed.sort((a, b) => b.at - a.at);

  const dateLabel = formatDayLabel(today);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      {/* En-tête */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1>Cockpit</h1>
          <span className="mono text-xs uppercase text-[#8f8f89]">
            {dateLabel} · {formatTime(now, tz)}
          </span>
          {todayScore.shiftDay && (
            <span className="mono rounded border border-[#4a3608] px-2 py-0.5 text-[10.5px] text-[#ffb020]">JOUR DE SHIFT</span>
          )}
        </div>
        <div className="flex gap-2">
          <Link href="/bilan" className="mono inline-flex min-h-[44px] items-center rounded border border-gray-300 px-4 text-sm">
            Bilan du jour
          </Link>
          <Link href={"/planifier?week=" + weekStart} className="inline-flex min-h-[44px] items-center rounded bg-gray-900 px-4 text-sm">
            Planifier
          </Link>
        </div>
      </header>

      {cashLow && (
        <Link
          href="/budget"
          role="alert"
          className="mono block rounded border border-[#4a1c1e] bg-[#1a0d0e] px-4 py-3 text-[12px] text-[#ff5a5f]"
        >
          ! Solde prévu sous zéro le {cashLow.day.slice(8)}/{cashLow.day.slice(5, 7)} ({formatEuros(cashLow.balance)}). Voir la prévision →
        </Link>
      )}

      {/* Mode boost */}
      <section aria-label="Score du jour" className="panel grid gap-5 p-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="label">Score du jour</span>
            {todayScore.won ? (
              <span className="mono rounded bg-[#00d678] px-2 py-1 text-[11px] font-bold text-[#04140b]">JOURNÉE GAGNÉE</span>
            ) : (
              <span className="mono text-[11px] text-[#8f8f89]">EN COURS</span>
            )}
          </div>
          <div className="flex items-end gap-3">
            <span className={"mono text-6xl font-medium leading-none tracking-tight " + (todayScore.won ? "text-[#00d678]" : "")}>
              {todayScore.points}
            </span>
            <span className="mono pb-1 text-sm text-[#8f8f89]">/ {todayScore.threshold} pts</span>
          </div>
          <div>
            <div className="h-2 overflow-hidden rounded-sm bg-[#232326]">
              <div
                className="h-2 rounded-sm"
                style={{ width: progress + "%", background: todayScore.won ? "#00d678" : "#e8e8e3" }}
              />
            </div>
            <p className="mono mt-2 text-[12px] text-[#b5b5ae]">
              {newRecord
                ? "Nouveau record. L'ancien était de " + record + " pts."
                : todayScore.won
                  ? "Journée gagnée. Chaque point de plus compte pour le record (" + record + " pts)."
                  : "Encore " + missing + " pts pour gagner la journée" + (todayScore.shiftDay ? " (objectif réduit : shift)." : ".")}
            </p>
          </div>
          <div className="mono flex flex-wrap gap-2 text-[12px]">
            <Chip label="Tâches" value={todayScore.breakdown.tasks} />
            <Chip label="Focus" value={todayScore.breakdown.focus} />
            <Chip label="Commercial" value={todayScore.breakdown.commercial} />
            {todayScore.breakdown.review > 0 ? (
              <Chip label="Bilan" value={todayScore.breakdown.review} />
            ) : (
              <Link href="/bilan" className="rounded border border-dashed border-[#2c2c30] px-2 py-1 text-[#8f8f89] hover:text-[#00d678]">
                Bilan du soir +{BOOST_RULES.reviewPoints}
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded border border-[#232326] bg-[#232326]">
            <MiniStat label="Série" value={streak + " j"} tone={streak > 0 ? "up" : undefined} />
            <MiniStat label="Record" value={(Math.max(record, todayScore.points) || 0) + ""} />
            <MiniStat
              label="Vs hier"
              value={vsYesterday === null ? "—" : (vsYesterday > 0 ? "▲ +" : vsYesterday < 0 ? "▼ " : "= ") + vsYesterday}
              tone={vsYesterday === null || vsYesterday === 0 ? undefined : vsYesterday > 0 ? "up" : "down"}
            />
          </div>
          <div>
            <div className="label mb-2">{STRIP_DAYS} derniers jours</div>
            <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
              {strip.map((score) => (
                <div
                  key={score.day}
                  title={score.day + " · " + score.points + " / " + score.threshold + " pts"}
                  className={
                    "mono grid h-9 place-items-center rounded-sm text-[11px] " +
                    (score.won ? "bg-[#00d678] font-bold text-[#04140b]" : "bg-[#17171a] text-[#8f8f89]") +
                    (score.day === today ? " ring-1 ring-[#e8e8e3] ring-offset-2 ring-offset-[#111113]" : "")
                  }
                >
                  {score.day.slice(8)}
                </div>
              ))}
            </div>
            <p className="mono mt-2 text-[11px] text-[#8f8f89]">
              Cette semaine : {weekWins} / {daysSoFar.length} jours gagnés · {weekPoints} pts{" "}
              <Delta value={weekPoints - lastWeekPoints} />
            </p>
          </div>
        </div>
      </section>

      {/* Expériences */}
      {experimentsData.ready && (
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="label">Expériences · {activeExperiments.length} / 3</h2>
            <Link href="/strategies" className="mono text-[12px] text-[#00d678]">Stratégies →</Link>
          </div>
          {experimentCards.length === 0 ? (
            <p className="mono mt-2 text-[12px] text-[#8f8f89]">Aucune démarche testée en ce moment. Lance une expérience pour savoir ce qui marche.</p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {experimentCards.map(({ e, value, evaluation }) => {
                const color =
                  evaluation.state === "due"
                    ? "#ffb020"
                    : evaluation.state === "behind"
                      ? "#ff5a5f"
                      : "#00d678";
                return (
                  <Link key={e.id} href="/strategies" className="block rounded border border-[#1c1c1f] p-3 hover:border-[#2c2c30]">
                    <div className="flex justify-between gap-2 text-[13px]">
                      <span className="truncate">{e.title}</span>
                      <span className="mono shrink-0 text-[11px]" style={{ color }}>
                        {evaluation.state === "due" ? "VERDICT" : evaluation.daysLeft >= 0 ? "J−" + evaluation.daysLeft : ""}
                      </span>
                    </div>
                    <div className="mono mt-1 text-[12px] text-[#b5b5ae]">
                      {formatMetricValue(e.metricKey, value)} / {formatMetricValue(e.metricKey, e.targetValue)}
                    </div>
                    <div className="mt-2 h-1 rounded-sm bg-[#232326]">
                      <div className="h-1 rounded-sm" style={{ width: Math.min(100, Math.round(evaluation.progress * 100)) + "%", background: color }} />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Indicateurs de la semaine */}
      <section
        aria-label="Indicateurs"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#232326] bg-[#232326] md:grid-cols-3 xl:grid-cols-6"
      >
        <Tile label="Tâches semaine" value={String(tasksDoneOn(daysSoFar))} delta={tasksDoneOn(daysSoFar) - tasksDoneOn(lastWeekDays)} />
        <Tile label="Focus semaine" value={formatHours(focusOn(daysSoFar))} delta={focusOn(daysSoFar) - focusOn(lastWeekDays)} deltaUnit=" min" />
        <Tile label="Actions commerciales" value={String(commercialOn(daysSoFar))} delta={commercialOn(daysSoFar) - commercialOn(lastWeekDays)} />
        <Tile label="En retard" value={String(late)} tone={late > 0 ? "down" : undefined} note="tâches" />
        <Tile label="Revenus d'activité" value={formatEuros(activityIncome)} tone={activityIncome > 0 ? "up" : undefined} note={"ce mois · MRR HANUP " + formatEuros(mrr)} />
        <Link href="/tresor" className="block bg-[#111113] p-4 hover:bg-[#141416]">
          <div className="label">Cash total</div>
          {cash && hasMoney ? (
            <>
              <div className={"mono mt-2 text-xl " + (cash.total < 0 ? "text-[#ff5a5f]" : "")}>{formatEuros(cash.total)}</div>
              <div className={"mono mt-1 text-[11px] " + (monthNet >= 0 ? "text-[#00d678]" : "text-[#ff5a5f]")}>
                net du mois {monthNet >= 0 ? "+" : "−"}
                {formatEuros(Math.abs(monthNet))}
              </div>
              <div className={"mono text-[11px] " + (runway !== null && runway < 1 ? "text-[#ffb020]" : "text-[#8f8f89]")}>
                autonomie {runway === null ? "—" : runway >= 24 ? "24+ mois" : runway.toFixed(1).replace(".", ",") + " mois"}
              </div>
            </>
          ) : (
            <>
              <div className="mono mt-2 text-xl text-[#55554f]">—</div>
              <div className="mono mt-1 text-[11px] text-[#8f8f89]">ouvrir le Trésor →</div>
            </>
          )}
        </Link>
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Aujourd'hui */}
        <section className="panel space-y-3 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="label">Aujourd&apos;hui</h2>
            <Link href="/planning" className="mono text-[12px] text-[#00d678]">Planning →</Link>
          </div>
          {blocks.length > 0 ? (
            <ul className="space-y-2">
              {blocks.map((block) => {
                const task = taskById.get(block.task_id);
                const start = new Date(block.scheduled_start).getTime();
                const end = new Date(block.scheduled_end).getTime();
                const current = start <= now && now < end;
                const done = task?.status === "done";
                return (
                  <li
                    key={block.task_id + block.scheduled_start}
                    className={"rounded border px-3 py-2 " + (current ? "border-[#0f3d27] bg-[#0c1a12]" : "border-[#1c1c1f]")}
                  >
                    <div className={"mono text-[11px] " + (current ? "text-[#00d678]" : "text-[#8f8f89]")}>
                      {formatTime(start, tz)} – {formatTime(end, tz)}
                      {current ? " · MAINTENANT" : ""}
                    </div>
                    <div className={"text-sm " + (done ? "text-[#8f8f89] line-through" : "")}>
                      {done ? "✓ " : ""}
                      {task?.title ?? "Tâche"}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : openTasks.length > 0 ? (
            <>
              <p className="mono text-[12px] text-[#8f8f89]">Pas de bloc planifié aujourd&apos;hui. Priorités ouvertes :</p>
              <ul className="space-y-2">
                {openTasks.slice(0, 4).map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-3 rounded border border-[#1c1c1f] px-3 py-2">
                    <span className="text-sm">{task.title}</span>
                    <span className={"mono shrink-0 text-[11px] " + (task.priority <= 2 ? "text-[#00d678]" : "text-[#8f8f89]")}>
                      {task.priority <= 2 ? "+15" : "+10"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mono text-[12px] text-[#8f8f89]">Rien de prévu. Ajoute une tâche puis planifie ta semaine.</p>
          )}
        </section>

        {/* Objectifs */}
        <section className="panel space-y-3 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="label">Objectifs</h2>
            <Link href="/objectifs" className="mono text-[12px] text-[#00d678]">Gérer →</Link>
          </div>
          {(objectivesRes.data ?? []).length === 0 ? (
            <p className="mono text-[12px] text-[#8f8f89]">Aucun objectif actif.</p>
          ) : (
            <ul className="space-y-4">
              {(objectivesRes.data ?? []).map((objective) => {
                const target = objective.target_value === null ? null : Number(objective.target_value);
                const auto = Boolean(objective.metric_key);
                const current = auto ? objectiveValue.get(objective.id) ?? 0 : Number(objective.current_value);
                const fmt = (v: number) => (auto ? formatMetricValue(objective.metric_key, v) : String(v));
                const width = target && target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
                return (
                  <li key={objective.id} className="space-y-1.5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span>{objective.title}</span>
                      <span className="mono shrink-0 text-[12px] text-[#8f8f89]">
                        {target === null ? "sans cible" : fmt(current) + " / " + fmt(target) + (!auto && objective.unit ? " " + objective.unit : "")}
                      </span>
                    </div>
                    <div className="h-1 rounded-sm bg-[#232326]">
                      <div className="h-1 rounded-sm" style={{ width: width + "%", background: width >= 100 ? "#00d678" : "#e8e8e3" }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Fil d'activité */}
        <section className="panel space-y-3 p-4 lg:col-span-4">
          <h2 className="label">Fil d&apos;activité · 48 h</h2>
          {feed.length === 0 ? (
            <p className="mono text-[12px] text-[#8f8f89]">Rien encore. Chaque tâche terminée, action CRM ou session de focus apparaîtra ici.</p>
          ) : (
            <ul className="mono space-y-2.5 text-[12px]">
              {feed.slice(0, 9).map((item, index) => (
                <li key={index} className="flex gap-3">
                  <span className="w-16 shrink-0 text-[#8f8f89]">
                    {dayKey(item.at, tz) === today ? "" : "hier "}
                    {formatTime(item.at, tz)}
                  </span>
                  <span className="min-w-0">
                    <span className={item.tone === "up" ? "text-[#00d678]" : item.tone === "down" ? "text-[#ff5a5f]" : "text-[#b5b5ae]"}>
                      {item.tag}
                    </span>{" "}
                    · {item.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Produits HANUP */}
      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <h2 className="label">Produits HANUP</h2>
          <Link href="/crm" className="mono text-[12px] text-[#00d678]">CRM →</Link>
        </div>
        {products.length === 0 ? (
          <p className="mono mt-3 text-[12px] text-[#8f8f89]">
            Aucun produit. <Link href="/projets" className="underline">Configurer</Link>
          </p>
        ) : (
          <div className="mono mt-3 grid grid-cols-[1fr_auto_auto] gap-x-6 gap-y-2 text-[13px]">
            <span className="label">Produit</span>
            <span className="label text-right">MRR</span>
            <span className="label text-right">En cours</span>
            {products.map((product) => {
              const productMrr = revenueKpis(
                subscriptions.filter((item) => item.productId === product.id),
                [],
                period
              ).mrrCents;
              const pipeline = opportunities.filter(
                (item) => item.product_id === product.id && !closedStages.has(item.stage)
              ).length;
              return (
                <div key={product.id} className="contents">
                  <span>{product.name}</span>
                  <span className={"text-right " + (productMrr > 0 ? "text-[#00d678]" : "text-[#8f8f89]")}>{formatEuros(productMrr)}</span>
                  <span className="text-right text-[#b5b5ae]">{pipeline}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: number }) {
  return (
    <span className="rounded border border-[#232326] px-2 py-1">
      <span className="text-[#8f8f89]">{label} </span>
      <span className={value > 0 ? "text-[#00d678]" : "text-[#8f8f89]"}>+{value}</span>
    </span>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="bg-[#111113] p-3">
      <div className="label">{label}</div>
      <div className={"mono mt-1 text-xl " + (tone === "up" ? "text-[#00d678]" : tone === "down" ? "text-[#ff5a5f]" : "")}>{value}</div>
    </div>
  );
}

function Delta({ value, unit = "" }: { value: number; unit?: string }) {
  if (value === 0) return <span className="text-[#8f8f89]">= S−1</span>;
  return (
    <span className={value > 0 ? "text-[#00d678]" : "text-[#ff5a5f]"}>
      {value > 0 ? "▲ +" : "▼ "}
      {value}
      {unit} vs S−1
    </span>
  );
}

function Tile({
  label,
  value,
  delta,
  deltaUnit,
  tone,
  note,
}: {
  label: string;
  value: string;
  delta?: number;
  deltaUnit?: string;
  tone?: "up" | "down";
  note?: string;
}) {
  return (
    <div className="bg-[#111113] p-4">
      <div className="label">{label}</div>
      <div className={"mono mt-2 text-xl " + (tone === "down" ? "text-[#ff5a5f]" : tone === "up" ? "text-[#00d678]" : "")}>{value}</div>
      <div className="mono mt-1 text-[11px] text-[#8f8f89]">
        {delta === undefined ? note : <Delta value={delta} unit={deltaUnit} />}
      </div>
    </div>
  );
}
