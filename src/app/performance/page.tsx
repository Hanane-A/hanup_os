import Link from "next/link";
import AutoSubmitForm from "@/components/ui/AutoSubmitForm";
import { addDays } from "@/lib/planning/recurrence";
import MigrationNotice from "@/components/MigrationNotice";
import { CostForm, RecordEventForm } from "@/components/performance/MetricForms";
import { KPI_WARNINGS, commercialKpis, engagementRate, focusMinutes, productivityKpis, realizationKpis, revenueKpis, sumProductEvents, timeComparison } from "@/lib/kpi/formulas";
import { periodFrom, type PeriodKind } from "@/lib/kpi/periods";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatEuros, formatHours, formatPercent } from "@/lib/format";
import { isMissingColumn, isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

const fmtDate = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" }).format(
    new Date(day + "T00:00:00Z")
  );

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; on?: string; product?: string; user?: string; project?: string; source?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace, role } = ctx;
  const canFilterUsers = role === "owner" || role === "admin";
  const kind: PeriodKind = params.period === "day" || params.period === "month" ? params.period : "week";
  const anchor = params.on && /^\d{4}-\d{2}-\d{2}$/.test(params.on) ? params.on : dayKey(currentTimeMs(), workspace.timezone);
  const period = periodFrom(kind, anchor, workspace.timezone);
  const userFilter = params.user ?? (canFilterUsers ? "" : user.id);
  const productFilter = params.product ?? "";
  const projectFilter = params.project ?? "";
  const sourceFilter = params.source ?? "";

  const [tasksRes, reviewsRes, sessionsRes, activitiesRes, opportunitiesRes, subscriptionsRes, costsRes, eventsRes, productsRes, membersRes] =
    await Promise.all([
      supabase.from("tasks").select("id, owner_user_id, status, due_at, created_at, updated_at, completed_at, product_id, project_id"),
      supabase.from("daily_reviews").select("user_id, review_date, planned_minutes, actual_minutes, focus_minutes"),
      supabase.from("focus_sessions").select("user_id, started_at, ended_at"),
      supabase.from("commercial_activities").select("account_id, activity_type, happened_at, user_id, product_id"),
      supabase.from("opportunities").select("id, account_id, product_id, stage, created_at, won_at, lost_at, owner_user_id, source"),
      supabase.from("subscriptions").select("account_id, product_id, status, amount_cents, discount_cents, currency, billing_interval, started_at, cancelled_at"),
      supabase.from("acquisition_costs").select("product_id, period_start, period_end, amount_cents, currency"),
      supabase.from("product_events").select("product_id, event_key, occurred_on, quantity"),
      supabase.from("products").select("id, name, kpi_definitions").order("name"),
      supabase.from("workspace_members").select("user_id, role").eq("status", "active"),
    ]);

  if (isMissingColumn(opportunitiesRes.error)) {
    const legacy = await supabase
      .from("opportunities")
      .select("id, account_id, product_id, stage, created_at, won_at, lost_at, owner_user_id");
    opportunitiesRes.data = legacy.error
      ? null
      : (legacy.data ?? []).map((row) => ({ ...row, source: null }));
    opportunitiesRes.error = legacy.error;
  }
  if (isMissingColumn(subscriptionsRes.error)) {
    const legacy = await supabase
      .from("subscriptions")
      .select("account_id, product_id, status, amount_cents, currency, billing_interval, started_at, cancelled_at");
    subscriptionsRes.data = legacy.error
      ? null
      : (legacy.data ?? []).map((row) => ({ ...row, discount_cents: 0 }));
    subscriptionsRes.error = legacy.error;
  }

  if ([opportunitiesRes.error, subscriptionsRes.error, reviewsRes.error].some((error) => isMissingRelation(error))) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Performance</h1>
        <MigrationNotice />
      </div>
    );
  }

  const products = (productsRes.data ?? []).map((product) => ({
    ...product,
    kpi_definitions: Array.isArray(product.kpi_definitions) ? product.kpi_definitions : [],
  }));
  const matchUser = (id: string) => !userFilter || id === userFilter;
  const matchProduct = (id: string | null) => !productFilter || id === productFilter;
  const [projectsRes, entriesRes, assignmentsRes] = await Promise.all([
    supabase.from("projects").select("id, name").order("name"),
    supabase.from("time_entries").select("user_id, start_at, end_at, duration_minutes").not("end_at", "is", null),
    supabase.from("plan_task_assignments").select("task_id, scheduled_start, scheduled_end, assignment_status"),
  ]);
  const projects = projectsRes.data ?? [];
  const taskRows = (tasksRes.data ?? []).filter(
    (task) => matchUser(task.owner_user_id) && matchProduct(task.product_id) && (!projectFilter || task.project_id === projectFilter)
  );
  const taskIds = new Set(taskRows.map((task) => task.id));

  const productivity = productivityKpis(
    taskRows.map((task) => ({
      status: task.status,
      dueAt: task.due_at,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      completedAt: task.completed_at,
    })),
    period
  );
  const plannedIds = [
    ...new Set(
      (assignmentsRes.data ?? [])
        .filter((block) => {
          const start = new Date(block.scheduled_start).getTime();
          return start >= period.startMs && start < period.endMs && taskIds.has(block.task_id);
        })
        .map((block) => block.task_id)
    ),
  ];
  const realization = realizationKpis(
    taskRows.map((task) => ({
      id: task.id,
      status: task.status,
      dueAt: task.due_at,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      completedAt: task.completed_at,
    })),
    plannedIds
  );
  const engagement = engagementRate(
    (assignmentsRes.data ?? [])
      .filter((block) => {
        const start = new Date(block.scheduled_start).getTime();
        return start >= period.startMs && start < period.endMs && taskIds.has(block.task_id);
      })
      .map((block) => ({
        minutes: Math.max(
          0,
          Math.round((new Date(block.scheduled_end).getTime() - new Date(block.scheduled_start).getTime()) / 60000)
        ),
        state:
          block.assignment_status === "skipped"
            ? ("excluded" as const)
            : block.assignment_status === "done"
              ? ("done" as const)
              : ("planned" as const),
      }))
  );
  const reviews = (reviewsRes.data ?? [])
    .filter((review) => matchUser(review.user_id))
    .map((review) => ({
      userId: review.user_id as string,
      reviewDate: review.review_date as string,
      plannedMinutes: review.planned_minutes as number,
      actualMinutes: review.actual_minutes as number,
      focusMinutes: review.focus_minutes as number,
    }));
  const times = timeComparison(reviews, period);
  const sessionsFromTimer = (sessionsRes.data ?? [])
    .filter((session) => session.ended_at && matchUser(session.user_id))
    .map((session) => ({
      userId: session.user_id,
      day: dayKey(new Date(session.started_at).getTime(), workspace.timezone),
      minutes: Math.round((new Date(session.ended_at).getTime() - new Date(session.started_at).getTime()) / 60000),
    }));
  const entrySessions = (isMissingRelation(entriesRes.error) ? [] : (entriesRes.data ?? []))
    .filter((entry) => entry.end_at && matchUser(entry.user_id))
    .map((entry) => ({
      userId: entry.user_id as string,
      day: dayKey(new Date(entry.start_at).getTime(), workspace.timezone),
      minutes:
        typeof entry.duration_minutes === "number"
          ? entry.duration_minutes
          : Math.round((new Date(entry.end_at).getTime() - new Date(entry.start_at).getTime()) / 60000),
    }));
  const coveredDays = new Set(entrySessions.map((entry) => entry.userId + "|" + entry.day));
  const sessions = [
    ...sessionsFromTimer.filter((session) => !coveredDays.has(session.userId + "|" + session.day)),
    ...entrySessions,
  ];
  const focus = focusMinutes(
    reviews,
    sessions,
    period
  );
  const opportunityRows = (opportunitiesRes.data ?? []).filter(
    (row) => matchUser(row.owner_user_id) && matchProduct(row.product_id) && (!sourceFilter || (row.source ?? "") === sourceFilter)
  );
  const sourcedAccounts = new Set(opportunityRows.map((row) => row.account_id));
  const commercial = commercialKpis(
    (activitiesRes.data ?? [])
      .filter(
        (row) =>
          matchUser(row.user_id) &&
          matchProduct(row.product_id) &&
          (!sourceFilter || sourcedAccounts.has(row.account_id))
      )
      .map((row) => ({
        accountId: row.account_id,
        type: row.activity_type,
        happenedAt: row.happened_at,
        userId: row.user_id,
        productId: row.product_id,
      })),
    (opportunityRows)
      .map((row) => ({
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
  const revenue = revenueKpis(
    (subscriptionsRes.data ?? [])
      .filter((row) => matchProduct(row.product_id))
      .map((row) => ({
        accountId: row.account_id,
        productId: row.product_id,
        status: row.status,
        amountCents: row.amount_cents,
        discountCents: row.discount_cents,
        currency: row.currency,
        billingInterval: row.billing_interval,
        startedAt: row.started_at,
        cancelledAt: row.cancelled_at,
      })),
    (costsRes.data ?? [])
      .filter((row) => matchProduct(row.product_id))
      .map((row) => ({
        productId: row.product_id,
        periodStart: row.period_start,
        periodEnd: row.period_end,
        amountCents: row.amount_cents,
        currency: row.currency,
      })),
    period
  );
  const eventTotals = sumProductEvents(
    (eventsRes.data ?? [])
      .filter((row) => matchProduct(row.product_id))
      .map((row) => ({
        productId: row.product_id,
        eventKey: row.event_key,
        occurredOn: row.occurred_on,
        quantity: row.quantity,
      })),
    period
  );
  const warnings = [...new Set([...productivity.warnings, ...focus.warnings, ...commercial.warnings, ...revenue.warnings])];
  const sources = [...new Set((opportunitiesRes.data ?? []).map((row) => row.source).filter((source): source is string => Boolean(source)))];
  const hasData =
    (tasksRes.data ?? []).length +
      (activitiesRes.data ?? []).length +
      (subscriptionsRes.data ?? []).length +
      (reviewsRes.data ?? []).length >
    0;

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Mesure</p>
        <h1 className="mt-1">Performance</h1>
        <p className="mt-1 text-sm text-[#5c6b80]">
          Du {fmtDate(period.startDate)} au {fmtDate(addDays(period.endDate, -1))} inclus. Les filtres s&apos;appliquent dès que tu les changes.
        </p>
      </div>
      <AutoSubmitForm className="flex flex-wrap gap-2">
        <select name="period" defaultValue={kind} className="rounded border border-gray-300 px-3 py-2">
          <option value="day">Jour</option>
          <option value="week">Semaine</option>
          <option value="month">Mois</option>
        </select>
        <input type="date" name="on" defaultValue={anchor} className="rounded border border-gray-300 px-3 py-2" />
        <select name="product" defaultValue={productFilter} className="rounded border border-gray-300 px-3 py-2">
          <option value="">Tous les produits</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
        <select name="project" defaultValue={projectFilter} className="rounded border border-gray-300 px-3 py-2">
          <option value="">Tous les projets</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <select name="source" defaultValue={sourceFilter} className="rounded border border-gray-300 px-3 py-2">
          <option value="">Tous les canaux</option>
          {sources.map((source) => (
            <option key={source} value={source}>
              {source}
            </option>
          ))}
        </select>
        {canFilterUsers && (
          <select name="user" defaultValue={userFilter} className="rounded border border-gray-300 px-3 py-2">
            <option value="">Tous les utilisateurs</option>
            {(membersRes.data ?? []).map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.user_id === user.id ? "Moi" : member.role}
              </option>
            ))}
          </select>
        )}
      </AutoSubmitForm>

      {hasData && (
        <section className="grid gap-3 md:grid-cols-3">
          <Highlight
            label="Réalisation du planning"
            value={realization.rate === null ? "—" : formatPercent(realization.rate)}
            detail={realization.eligible + " tâches prévues"}
            percent={realization.rate}
          />
          <Highlight
            label="Engagements tenus"
            value={formatPercent(engagement)}
            detail="Blocs faits / blocs encore prévus"
            percent={engagement}
          />
          <Highlight
            label="MRR saisi"
            value={formatEuros(revenue.mrrCents)}
            detail={revenue.activeSubscriptions + " abonnements actifs"}
            percent={null}
          />
        </section>
      )}

      {!hasData ? (
        <p className="text-gray-600">
          Aucune donnée sur laquelle calculer. Commence par une tâche, un bilan ou un prospect.{" "}
          <Link href="/crm" className="underline">CRM</Link>
        </p>
      ) : (
        <>
          <section>
            <h2 className="text-lg font-semibold">Productivité</h2>
            <dl className="kpi-grid mt-3 grid gap-3 sm:grid-cols-3">
              <Metric label="Tâches terminées" value={String(productivity.completed)} />
              <Metric
                label="Taux de réalisation"
                value={realization.rate === null ? "Aucun planning" : formatPercent(realization.rate)}
              />
              <Metric label="À temps / en retard" value={realization.onTime + " / " + realization.late} />
              <Metric label="Partielles" value={String(realization.partial)} />
              <Metric label="Reportées hors taux" value={String(realization.postponed)} />
              <Metric label="Annulées hors taux" value={String(realization.cancelled)} />
              <Metric label="Taux sur les échéances" value={formatPercent(productivity.completionRate)} />
              <Metric label="Reportées sur la période" value={String(productivity.postponed)} />
              <Metric label="En retard sur la période" value={String(productivity.overdue)} />
              <Metric label="Respect des engagements" value={formatPercent(engagement)} />
              <Metric label="Temps focus" value={formatHours(focus.minutes)} />
              <Metric
                label="Prévu / réalisé"
                value={times.planned === null ? "Aucun bilan" : formatHours(times.planned) + " / " + formatHours(times.actual ?? 0)}
              />
            </dl>
          </section>
          <section>
            <h2 className="text-lg font-semibold">Commercial</h2>
            <dl className="kpi-grid mt-3 grid gap-3 sm:grid-cols-3">
              <Metric label="Prospects créés" value={String(commercial.identified)} />
              <Metric label="Comptes contactés" value={String(commercial.contacts)} />
              <Metric label="Interactions" value={String(commercial.interactions)} />
              <Metric label="Réponses" value={String(commercial.responses)} />
              <Metric label="Rendez-vous" value={String(commercial.meetings)} />
              <Metric label="Démonstrations" value={String(commercial.demos)} />
              <Metric label="Essais" value={String(commercial.trials)} />
              <Metric label="Gagnées / perdues" value={commercial.won + " / " + commercial.lost} />
              <Metric label="Conversion close" value={formatPercent(commercial.conversionRate)} />
              <Metric label="Cycle de vente" value={commercial.salesCycleDays === null ? "—" : Math.round(commercial.salesCycleDays) + " j"} />
            </dl>
          </section>
          <section>
            <h2 className="text-lg font-semibold">Revenu récurrent saisi</h2>
            <p className="mt-1 text-sm text-gray-600">
              Ce n&apos;est pas du chiffre d&apos;affaires encaissé. Le filtre utilisateur ne s&apos;applique pas aux abonnements.
            </p>
            <dl className="kpi-grid mt-3 grid gap-3 sm:grid-cols-3">
              <Metric label="Clients payants" value={String(revenue.payingCustomers)} />
              <Metric label="Abonnements actifs" value={String(revenue.activeSubscriptions)} />
              <Metric label="MRR" value={formatEuros(revenue.mrrCents)} />
              <Metric label="Nouveaux" value={String(revenue.newSubscriptions)} />
              <Metric label="Résiliations" value={String(revenue.cancellations)} />
              <Metric label="Churn" value={formatPercent(revenue.churnRate)} />
              <Metric label="CAC" value={revenue.cacCents === null ? "Non calculé" : formatEuros(revenue.cacCents)} />
              <Metric label="Essais" value={String(revenue.trials)} />
              <Metric label="Retards de paiement" value={String(revenue.pastDue)} />
            </dl>
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Indicateurs par produit</h2>
            {products.length === 0 ? (
              <p className="text-sm text-gray-600">Aucun produit.</p>
            ) : (
              products.map((product) => (
                <div key={product.id} className="rounded border border-gray-200 bg-white p-4">
                  <h3 className="font-medium">{product.name}</h3>
                  {product.kpi_definitions.length === 0 ? (
                    <p className="mt-1 text-sm text-gray-600">Pas d&apos;indicateur spécifique. Le CRM ci-dessus s&apos;applique.</p>
                  ) : (
                    <ul className="mt-2 text-sm">
                      {product.kpi_definitions.map((definition: { key: string; label: string }) => (
                        <li key={definition.key}>
                          {definition.label} : {eventTotals.get(product.id + "|" + definition.key) ?? 0}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}

      {warnings.length > 0 && (
        <ul className="space-y-2">
          {warnings.map((warning) => (
            <li key={warning} className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
              {KPI_WARNINGS[warning]}
            </li>
          ))}
        </ul>
      )}

      <section className="space-y-3 rounded border border-gray-200 bg-white p-4">
        <h2 className="font-medium">Saisir un indicateur produit</h2>
        <RecordEventForm workspaceId={workspace.id} userId={user.id} products={products} />
      </section>
      {canFilterUsers && (
        <section className="space-y-3 rounded border border-gray-200 bg-white p-4">
          <h2 className="font-medium">Coût d&apos;acquisition</h2>
          <CostForm workspaceId={workspace.id} products={products} />
        </section>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-gray-200 bg-white p-4">
      <dt className="text-sm text-[#5c6b80]">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight">{value}</dd>
    </div>
  );
}

function Highlight({
  label,
  value,
  detail,
  percent,
}: {
  label: string;
  value: string;
  detail: string;
  percent: number | null;
}) {
  return (
    <div className="rounded border border-gray-200 bg-white p-4">
      <div className="text-sm text-[#5c6b80]">{label}</div>
      <div className="mt-1 text-3xl font-semibold tracking-tight">{value}</div>
      <div className="bar mt-3">
        <i style={{ width: percent === null ? "0%" : Math.round(percent * 100) + "%" }} />
      </div>
      <div className="mt-2 text-sm text-[#5c6b80]">{detail}</div>
    </div>
  );
}
