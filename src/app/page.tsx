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

  let blocks: Block[] = [];
  const plan = (plansRes.data ?? [])[0];
  if (plan) {
    const { data } = await supabase
      .from("plan_task_assignments")
      .select("task_id, scheduled_start, scheduled_end")
      .eq("weekly_plan_id", plan.id)
      .order("scheduled_start");
    blocks = (data ?? []).filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === today);
  }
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
  const hasWork = tasks.length > 0 || blocks.length > 0 || Boolean(reviewRes.data);
  const hasCommercial = opportunities.length > 0 || subscriptions.length > 0 || activities.length > 0;
  const products = productsRes.data ?? [];

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-1 text-gray-600">{workspace.name}</p>
      </div>
      {needsMigration && <MigrationNotice />}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Aujourd&apos;hui</h2>
          <Link href="/bilan" className="text-sm underline">
            Bilan du jour
          </Link>
        </div>
        {tasksRes.error ? (
          <p className="text-gray-600">
            Les tâches de cette vue seront lisibles après la migration indiquée ci-dessus. La page Mes tâches reste disponible.
          </p>
        ) : !hasWork ? (
          <p className="text-gray-600">
            Rien à afficher pour le moment. Ajoute une tâche, puis génère ta semaine.
          </p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded border border-gray-200 bg-white p-4">
              <h3 className="font-medium">Planning du jour</h3>
              {blocks.length === 0 ? (
                <p className="mt-2 text-sm text-gray-600">Aucun bloc aujourd&apos;hui.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {blocks.map((block) => (
                    <li key={block.scheduled_start}>
                      {formatTime(new Date(block.scheduled_start).getTime(), tz)} – {titles.get(block.task_id) ?? "Tâche"}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-sm">
                <span className="font-medium">Prochain bloc : </span>
                {next
                  ? formatTime(new Date(next.scheduled_start).getTime(), tz) + " · " + (titles.get(next.task_id) ?? "Tâche")
                  : "aucun"}
              </p>
            </div>
            <div className="rounded border border-gray-200 bg-white p-4 text-sm">
              <p>
                <span className="font-medium">Priorité : </span>
                {open[0] ? open[0].title + " (" + priorityLabel(open[0].priority) + ")" : "aucune tâche ouverte"}
              </p>
              <p className="mt-2">Terminées aujourd&apos;hui : {doneToday.length}</p>
              <p>En retard : {late}</p>
              <p>Focus du jour : {reviewRes.data ? reviewRes.data.focus_minutes + " min" : "bilan non fait"}</p>
              {reviewRes.data?.tomorrow_priority && <p>Priorité notée : {reviewRes.data.tomorrow_priority}</p>}
            </div>
          </div>
        )}
        <div>
          <h3 className="font-medium">Objectifs en cours</h3>
          {(objectivesRes.data ?? []).length === 0 ? (
            <p className="mt-1 text-sm text-gray-600">
              Aucun objectif actif. <Link href="/objectifs" className="underline">En créer un</Link>
            </p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {(objectivesRes.data ?? []).map((objective) => (
                <li key={objective.id}>
                  {objective.title}
                  {objective.target_value !== null
                    ? " · " + objective.current_value + " / " + objective.target_value + (objective.unit ? " " + objective.unit : "")
                    : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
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
          <p className="text-sm text-gray-600">
            Le MRR est un montant d&apos;abonnement saisi, pas un encaissement. Pipeline actuel :{" "}
            {Object.entries(pipeline).map(([stage, count]) => stageLabel(stage) + " " + count).join(" · ") || "vide"}
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Produits</h2>
        {products.length === 0 ? (
          <p className="text-gray-600">
            Aucun produit. <Link href="/projets" className="underline">Configurer les produits</Link>
          </p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {products.map((product) => {
              const related = opportunities.filter((item) => item.productId === product.id);
              const mrr = revenueKpis(
                subscriptions.filter((item) => item.productId === product.id),
                [],
                period
              ).mrrCents;
              return (
                <li key={product.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <span className="font-medium">{product.name}</span>
                  <span className="text-gray-600">
                    {related.length} opportunité{related.length > 1 ? "s" : ""} · {formatEuros(mrr)} MRR
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-gray-200 bg-white p-3">
      <div className="text-sm text-gray-600">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}
