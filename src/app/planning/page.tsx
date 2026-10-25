import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, expandRules, weekdayOf, type RuleInput } from "@/lib/planning/recurrence";
import { buildProtectedIntervals } from "@/lib/planning/block-edit";
import { weekWindow } from "@/lib/planning/free-time";
import { RULE_TONES, ruleTypeLabel } from "@/lib/availability";
import { eventTypeLabel } from "@/lib/events";
import { formatTime } from "@/lib/format";
import { currentTimeMs } from "@/lib/clock";
import ValidateButton from "@/components/planning/ValidateButton";
import BlockEditor from "@/components/planning/BlockEditor";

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

type BlockRow = {
  id: string;
  task_id: string;
  scheduled_start: string;
  scheduled_end: string;
};

type FixedSlot = {
  key: string;
  start: number;
  end: number;
  label: string;
  bg: string;
  edge: string;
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

  const window = weekWindow(weekStart, tz);
  const [{ data: plans }, { data: rules }, { data: events }] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select("id, version, status, result, generated_at, validated_at")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false }),
    supabase
      .from("availability_rules")
      .select("weekday, start_time, end_time, valid_from, valid_until, rule_type, timezone")
      .eq("user_id", user.id),
    supabase
      .from("calendar_events")
      .select("id, title, event_type, start_at, end_at, status")
      .eq("user_id", user.id)
      .eq("status", "confirmed")
      .lt("start_at", new Date(window.end).toISOString())
      .gt("end_at", new Date(window.start).toISOString()),
  ]);

  const planList = plans ?? [];
  const plan = planList[0] ?? null;
  const validated = planList.find((p) => p.status === "validated") ?? null;

  const editable = plan?.status === "draft" || plan?.status === "proposed";

  let blocks: BlockRow[] = [];
  const titles = new Map<string, string>();
  let protectedIntervals: { start: number; end: number }[] = [];

  if (plan) {
    const { data: assignments } = await supabase
      .from("plan_task_assignments")
      .select("id, task_id, scheduled_start, scheduled_end")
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

  const ruleList = (rules ?? []) as RuleInput[];
  const eventList = events ?? [];
  protectedIntervals = buildProtectedIntervals(ruleList, eventList, weekStart, tz);
  const fixedSlots: FixedSlot[] = [
    ...expandRules(ruleList, weekStart, tz).map((occurrence, index) => {
      const tone = RULE_TONES[occurrence.ruleType] ?? { bg: "#f4f7fb", edge: "#8aa0b8" };
      return {
        key: "rule-" + index + "-" + occurrence.interval.start,
        start: occurrence.interval.start,
        end: occurrence.interval.end,
        label: ruleTypeLabel(occurrence.ruleType),
        bg: tone.bg,
        edge: tone.edge,
      };
    }),
    ...eventList.map((event) => ({
      key: "event-" + event.id,
      start: new Date(event.start_at).getTime(),
      end: new Date(event.end_at).getTime(),
      label: event.title || eventTypeLabel(event.event_type),
      bg: "#fff1ea",
      edge: "#e24e34",
    })),
  ];

  const allBlocks = blocks.map((b) => ({
    id: b.id,
    start: new Date(b.scheduled_start).getTime(),
    end: new Date(b.scheduled_end).getTime(),
  }));

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = new Map<string, BlockRow[]>();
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
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <p className="eyebrow">Édition de la semaine</p>
          <h1 className="mt-1">Planning</h1>
          <p className="mt-1 text-sm text-[#5c6b80]">Semaine du {weekLabel}</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href={"/planning?week=" + addDays(weekStart, -7)} className="rounded border border-gray-300 px-3 py-2">
            Précédente
          </Link>
          <Link href={"/planning?week=" + addDays(weekStart, 7)} className="rounded border border-gray-300 px-3 py-2">
            Suivante
          </Link>
          <Link href={"/parametres/import?week=" + weekStart} className="rounded border border-gray-300 px-3 py-2">
            Importer resto et cours
          </Link>
          <Link href="/parametres/disponibilites" className="rounded border border-gray-300 px-3 py-2">
            Mes créneaux
          </Link>
          <Link href={"/planifier?week=" + weekStart} className="rounded bg-gray-900 px-4 py-2 text-white">
            Générer
          </Link>
          <Link href={"/planning/imprimer?week=" + weekStart} className="rounded border border-gray-300 px-3 py-2">
            Imprimer l&apos;affiche
          </Link>
        </div>
      </div>

      <section className="rounded border border-gray-200 bg-white p-4">
        <p className="text-sm font-semibold">Pour boucler la semaine</p>
        <p className="mt-1 text-sm text-[#5c6b80]">
          Importe les shifts du resto et les cours de cette semaine, ajuste le sport et les heures pour prospérer, puis génère. Ensuite tu déplaces chaque bloc comme tu veux.
        </p>
      </section>

      {!plan ? (
        <div className="rounded border border-gray-200 bg-white p-4">
          <p className="text-[#5c6b80]">Les créneaux de la semaine sont déjà là. Les tâches apparaissent quand tu génères.</p>
          <Link href={"/planifier?week=" + weekStart} className="mt-3 inline-block rounded bg-gray-900 px-4 py-2 text-white">
            Générer cette semaine
          </Link>
        </div>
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
            {editable && <ValidateButton planId={plan.id} />}
          </div>

          {validated && plan.id !== validated.id && (
            <p className="rounded border border-gray-200 bg-white p-4 text-sm">
              Une version validée existe déjà (version {validated.version}).
              Cette proposition ne la remplace qu&apos;après une nouvelle
              validation.
            </p>
          )}

          {!editable && (
            <p className="text-sm text-gray-600">
              Ce planning est validé : il ne peut plus être modifié. Génère une
              nouvelle version pour le changer.
            </p>
          )}
        </>
      )}

          <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              const fixed = fixedSlots.filter((slot) => dayKeyOf(slot.start, tz) === day);
              const minutes = list.reduce(
                (sum, block) =>
                  sum + Math.round((new Date(block.scheduled_end).getTime() - new Date(block.scheduled_start).getTime()) / 60000),
                0
              );
              const isToday = day === today;
              const rows = [
                ...fixed.map((slot) => ({ start: slot.start, kind: "fixed" as const, slot, block: null })),
                ...list.map((block) => ({
                  start: new Date(block.scheduled_start).getTime(),
                  kind: "task" as const,
                  slot: null,
                  block,
                })),
              ].sort((a, b) => a.start - b.start);
              return (
                <div
                  key={day}
                  className="rounded border border-gray-200 bg-white"
                  style={isToday ? { boxShadow: "0 0 0 2px #e24e34" } : undefined}
                >
                  <div className={"px-3 py-3 " + (isToday ? "text-[#e24e34]" : "")}>
                    <div className="text-sm font-semibold capitalize">{fmtDayLabel(day)}</div>
                    <div className="mt-2 bar"><i style={{ width: Math.min(100, Math.round((minutes / 360) * 100)) + "%" }} /></div>
                    <div className="mt-1 text-xs text-[#5c6b80]">{minutes} min de tâches</div>
                  </div>
                  {rows.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-gray-500">Rien cette journée.</p>
                  ) : (
                    <ul className="pb-2">
                      {rows.map((row) =>
                        row.kind === "fixed" && row.slot ? (
                          <li
                            key={row.slot.key}
                            className="mx-2 mb-2 rounded-xl px-3 py-2 text-sm"
                            style={{ background: row.slot.bg, borderLeft: "4px solid " + row.slot.edge }}
                          >
                            <div className="text-xs font-bold uppercase tracking-wide">{row.slot.label}</div>
                            <div className="text-xs text-[#5c6b80]">
                              {formatTime(row.slot.start, tz)} – {formatTime(row.slot.end, tz)}
                            </div>
                          </li>
                        ) : row.block ? (
                          <BlockEditor
                            key={row.block.id}
                            taskId={row.block.task_id}
                            block={{
                              id: row.block.id,
                              start: new Date(row.block.scheduled_start).getTime(),
                              end: new Date(row.block.scheduled_end).getTime(),
                            }}
                            title={titles.get(row.block.task_id) ?? "Tâche supprimée"}
                            tz={tz}
                            editable={editable}
                            allBlocks={allBlocks}
                            protectedIntervals={protectedIntervals}
                          />
                        ) : null
                      )}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>

          {plan && unplaced.length > 0 && (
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

          {plan && planList.length > 1 && (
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
    </div>
  );
}
