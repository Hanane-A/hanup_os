import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import { stageLabel } from "@/lib/crm";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatEuros, formatPercent, formatTime } from "@/lib/format";
import {
  commercialKpis,
  overdueNow,
  pipelineSnapshot,
  revenueKpis,
  type ActivityInput,
  type OpportunityInput,
  type SubscriptionInput,
  type TaskInput,
} from "@/lib/kpi/formulas";
import { periodFrom } from "@/lib/kpi/periods";
import { addDays, weekdayOf } from "@/lib/planning/recurrence";
import { priorityLabel } from "@/lib/tasks";
import { isMissingColumn, isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

type Block = { task_id: string; scheduled_start: string; scheduled_end: string };

export default async function Dashboard() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const tz = workspace.timezone;
  const now = currentTimeMs();
  const today = dayKey(now, tz);
  const weekStart = addDays(today, 1 - weekdayOf(today));
  const period = periodFrom("week", today, tz);

  const taskColumns = "id, title, priority, status, due_at, created_at, updated_at, completed_at";
  const [
    tasksRes,
    plansRes,
    reviewRes,
    objectivesRes,
    opportunitiesRes,
    activitiesRes,
    subscriptionsRes,
    productsRes,
  ] = await Promise.all([
    supabase.from("tasks").select(taskColumns).eq("owner_user_id", user.id),
    supabase
      .from("weekly_plans")
      .select("id, status, version")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false }),
    supabase
      .from("daily_reviews")
      .select("focus_minutes, tomorrow_priority")
      .eq("user_id", user.id)
      .eq("review_date", today)
      .maybeSingle(),
    supabase
      .from("objectives")
      .select("id, title, current_value, target_value, unit, status")
      .eq("status", "active")
      .order("period_end", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase.from("opportunities").select("id, account_id, product_id, stage, created_at, won_at, lost_at, owner_user_id"),
    supabase.from("commercial_activities").select("account_id, activity_type, happened_at, user_id, product_id"),
    supabase.from("subscriptions").select("account_id, product_id, status, amount_cents, discount_cents, currency, billing_interval, started_at, cancelled_at"),
    supabase.from("products").select("id, name").eq("status", "active").order("name"),
  ]);

  if (isMissingColumn(subscriptionsRes.error)) {
    const legacy = await supabase
      .from("subscriptions")
      .select("account_id, product_id, status, amount_cents, currency, billing_interval, started_at, cancelled_at");
    subscriptionsRes.data = legacy.error
      ? null
      : (legacy.data ?? []).map((row) => ({ ...row, discount_cents: 0 }));
    subscriptionsRes.error = legacy.error;
  }

  const needsMigration = [objectivesRes.error, opportunitiesRes.error, subscriptionsRes.error, tasksRes.error].some(
    (error) => isMissingRelation(error) || /completed_at/i.test(error?.message ?? "")
  );

  const tasks = tasksRes.error ? [] : (tasksRes.data ?? []);
  const taskInputs: TaskInput[] = tasks.map((task) => ({
    status: task.status,
    dueAt: task.due_at,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    completedAt: task.completed_at,
  }));
  const open = tasks
    .filter((task) => task.status === "todo" || task.status === "in_progress")
    .sort((a, b) => a.priority - b.priority);
  const doneToday = tasks.filter(
    (task) => task.completed_at && dayKey(new Date(task.completed_at).getTime(), tz) === today
  );
  const late = overdueNow(taskInputs, now);

  let weekBlocks: Block[] = [];
  const plan = (plansRes.data ?? [])[0];
  if (plan) {
    const { data } = await supabase
      .from("plan_task_assignments")
      .select("task_id, scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id)
      .order("scheduled_start");
    weekBlocks = data ?? [];
  }
  const blocks = weekBlocks.filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === today);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const titles = new Map(tasks.map((task) => [task.id, task.title]));
  const next = blocks.find((block) => new Date(block.scheduled_end).getTime() > now);

  const opportunities: OpportunityInput[] = (opportunitiesRes.data ?? []).map((row) => ({
    id: row.id,
    accountId: row.account_id,
    productId: row.product_id,
    stage: row.stage,
    createdAt: row.created_at,
    wonAt: row.won_at,
    lostAt: row.lost_at,
    ownerUserId: row.owner_user_id,
  }));
  const activities: ActivityInput[] = (activitiesRes.data ?? []).map((row) => ({
    accountId: row.account_id,
    type: row.activity_type,
    happenedAt: row.happened_at,
    userId: row.user_id,
    productId: row.product_id,
  }));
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
  const commercial = commercialKpis(activities, opportunities, period);
  const revenue = revenueKpis(subscriptions, [], period);
  const pipeline = pipelineSnapshot(opportunities);
  const hasWork = tasks.length > 0 || weekBlocks.length > 0 || Boolean(reviewRes.data);
  const doneCount = tasks.filter((task) => task.status === "done").length;
  const pace = doneCount + open.length === 0 ? 0 : Math.round((doneCount / (doneCount + open.length)) * 100);
  const pipelineMax = Math.max(1, ...Object.values(pipeline));
  const accents = ["#e24e34", "#0f8f8a", "#3b5bdb", "#d39212", "#c2255c"];
  const hasCommercial = opportunities.length > 0 || subscriptions.length > 0 || activities.length > 0;
  const products = productsRes.data ?? [];

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <div>
          <p className="eyebrow">Semaine du {weekStart}</p>
          <h1 className="mt-1">Tableau de bord</h1>
          <p className="mt-1 text-sm text-[#5c6b80]">{workspace.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={"/planifier?week=" + weekStart} className="rounded bg-gray-900 px-4 py-2 text-sm text-white">
            Planifier la semaine
          </Link>
          <Link href="/bilan" className="rounded border border-gray-300 px-4 py-2 text-sm">
            Bilan du jour
          </Link>
        </div>
      </header>
      {needsMigration && <MigrationNotice />}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex items-center gap-4 rounded border border-gray-200 bg-white p-4">
          <div className="gauge" style={{ ["--p" as string]: pace }}>
            <span>{pace}%</span>
          </div>
          <div>
            <div className="text-sm text-[#5c6b80]">Avancement</div>
            <div className="text-lg font-semibold">{doneCount} terminées</div>
            <div className="text-sm text-[#5c6b80]">{open.length} encore ouvertes</div>
          </div>
        </div>
        <Stat label="En retard" value={String(late)} tone="#e24e34" />
        <Stat label="Focus du jour" value={reviewRes.data ? reviewRes.data.focus_minutes + " min" : "À faire"} tone="#0f8f8a" />
        <Stat label="MRR saisi" value={formatEuros(revenue.mrrCents)} tone="#3b5bdb" />
      </section>

      <section className="grid gap-4 xl:grid-cols-5">
        <div className="rounded border border-gray-200 bg-white p-4 xl:col-span-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Charge de la semaine</h2>
            <Link href={"/planning?week=" + weekStart} className="text-sm font-semibold text-[#0f8f8a]">
              Ouvrir le planning
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-2">
            {weekDays.map((day, index) => {
              const minutes = weekBlocks
                .filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === day)
                .reduce(
                  (sum, block) =>
                    sum + Math.round((new Date(block.scheduled_end).getTime() - new Date(block.scheduled_start).getTime()) / 60000),
                  0
                );
              const height = minutes === 0 ? 0 : Math.max(12, Math.min(100, Math.round((minutes / 360) * 100)));
              return (
                <div key={day} className="text-center">
                  <div className="flex h-28 items-end justify-center rounded-xl bg-[#f4f7fb]">
                    <div
                      className="w-5 rounded-t-lg"
                      style={{ height: height + "%", background: day === today ? "#e24e34" : accents[index % accents.length] }}
                      title={minutes + " min"}
                    />
                  </div>
                  <div className={"mt-2 text-[11px] font-semibold " + (day === today ? "text-[#e24e34]" : "text-[#5c6b80]")}>
                    {day.slice(8)}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-[#5c6b80]">
            Prochain bloc :{" "}
            {next
              ? formatTime(new Date(next.scheduled_start).getTime(), tz) + " · " + (titles.get(next.task_id) ?? "Tâche")
              : "aucun aujourd'hui"}
          </p>
        </div>
        <div className="rounded border border-gray-200 bg-white p-4 xl:col-span-2">
          <h2 className="text-lg font-semibold">À tenir</h2>
          {tasksRes.error ? (
            <p className="mt-3 text-sm text-[#5c6b80]">Les tâches de cette vue attendent la migration. Mes tâches reste disponible.</p>
          ) : !hasWork ? (
            <p className="mt-3 text-sm text-[#5c6b80]">
              Ajoute une tâche, puis génère ta semaine.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {open.slice(0, 4).map((task) => (
                <li key={task.id} className="rounded-xl bg-[#f7f4ef] px-3 py-2 text-sm">
                  <div className="font-medium">{task.title}</div>
                  <div className="text-[#5c6b80]">{priorityLabel(task.priority)}</div>
                </li>
              ))}
              {open.length === 0 && <li className="text-sm text-[#5c6b80]">Aucune tâche ouverte.</li>}
            </ul>
          )}
          <p className="mt-3 text-sm text-[#5c6b80]">{doneToday.length} terminée{doneToday.length > 1 ? "s" : ""} aujourd&apos;hui</p>
        </div>
      </section>

      <section className="rounded border border-gray-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Objectifs</h2>
          <Link href="/objectifs" className="text-sm font-semibold text-[#0f8f8a]">Gérer</Link>
        </div>
        {(objectivesRes.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-[#5c6b80]">Aucun objectif actif.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {(objectivesRes.data ?? []).map((objective) => {
              const target = objective.target_value === null ? null : Number(objective.target_value);
              const current = Number(objective.current_value);
              const width = target && target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
              return (
                <li key={objective.id}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-medium">{objective.title}</span>
                    <span className="text-[#5c6b80]">
                      {target === null ? "sans cible" : current + " / " + target + (objective.unit ? " " + objective.unit : "")}
                    </span>
                  </div>
                  <div className="bar mt-2"><i style={{ width: width + "%" }} /></div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Commercial, cette semaine</h2>
        {!hasCommercial ? (
          <p className="text-gray-600">
            Aucun prospect ni abonnement. <Link href="/crm" className="underline">Ouvrir le CRM</Link>
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Comptes contactés" value={String(commercial.contacts)} />
            <Stat label="Rendez-vous" value={String(commercial.meetings)} />
            <Stat label="Démonstrations" value={String(commercial.demos)} />
            <Stat label="Essais" value={String(commercial.trials)} />
            <Stat label="Nouveaux gagnés" value={String(commercial.won)} />
            <Stat label="Clients payants" value={String(revenue.payingCustomers)} />
            <Stat label="MRR saisi" value={formatEuros(revenue.mrrCents)} />
            <Stat label="Conversion close" value={formatPercent(revenue.payingCustomers === 0 && commercial.won + commercial.lost === 0 ? null : commercial.conversionRate)} />
          </div>
        )}
        {hasCommercial && (
          <div className="rounded border border-gray-200 bg-white p-4">
            <h3 className="font-medium">Pipeline</h3>
            <p className="mt-1 text-sm text-[#5c6b80]">Le MRR est un montant d&apos;abonnement saisi, pas un encaissement.</p>
            <ul className="mt-4 space-y-2">
              {Object.entries(pipeline).map(([stage, count], index) => (
                <li key={stage} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-3 text-sm">
                  <span>{stageLabel(stage)}</span>
                  <div className="bar">
                    <i style={{ width: Math.round((count / pipelineMax) * 100) + "%", background: accents[index % accents.length] }} />
                  </div>
                  <span className="text-right font-semibold">{count}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Produits</h2>
        {products.length === 0 ? (
          <p className="text-gray-600">
            Aucun produit. <Link href="/projets" className="underline">Configurer les produits</Link>
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {products.map((product, index) => {
              const related = opportunities.filter((item) => item.productId === product.id);
              const mrr = revenueKpis(
                subscriptions.filter((item) => item.productId === product.id),
                [],
                period
              ).mrrCents;
              return (
                <div key={product.id} className="rounded border border-gray-200 bg-white p-4" style={{ borderTop: "4px solid " + accents[index % accents.length] }}>
                  <div className="font-semibold">{product.name}</div>
                  <div className="mt-3 text-2xl font-semibold tracking-tight">{formatEuros(mrr)}</div>
                  <div className="text-sm text-[#5c6b80]">{related.length} opportunité{related.length > 1 ? "s" : ""}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone = "#14233a" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded border border-gray-200 bg-white p-4" style={{ borderLeft: "4px solid " + tone }}>
      <div className="text-sm text-[#5c6b80]">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
    </div>
  );
}
