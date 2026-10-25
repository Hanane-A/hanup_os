import Link from "next/link";
import PrintButton from "@/components/planning/PrintButton";
import { currentTimeMs } from "@/lib/clock";
import { dayKey, formatTime } from "@/lib/format";
import { addDays, expandRules, weekdayOf, type RuleInput } from "@/lib/planning/recurrence";
import { weekWindow } from "@/lib/planning/free-time";
import { RULE_TONES, ruleTypeLabel } from "@/lib/availability";
import { getAppContext } from "@/lib/workspace";

const PRIORITY_EDGE: Record<number, string> = {
  1: "#e24e34",
  2: "#d39212",
  3: "#0f8f8a",
  4: "#8aa0b8",
};

type Unplaced = { taskId: string; explanation?: string };

function rangeLabel(start: string) {
  const end = addDays(start, 6);
  const startDate = new Date(start + "T00:00:00Z");
  const endDate = new Date(end + "T00:00:00Z");
  const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric" });
  const monthYear = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });
  const full = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return day.format(startDate) + " – " + day.format(endDate) + " " + monthYear.format(endDate);
  }
  return full.format(startDate) + " – " + full.format(endDate) + " " + endDate.getUTCFullYear();
}

function weekdayShort(day: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short" })
    .format(new Date(day + "T00:00:00Z"))
    .replace(".", "")
    .toUpperCase();
}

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
  const landscape = params.orientation !== "portrait";
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  const window = weekWindow(weekStart, tz);
  const [plansRes, objectivesRes, tasksRes, profileRes, rulesRes, eventsRes] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select("id, version, status, result")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .neq("status", "archived")
      .order("version", { ascending: false })
      .limit(1),
    supabase.from("objectives").select("title, target_value, unit").eq("status", "active").limit(3),
    supabase
      .from("tasks")
      .select("id, title, priority, estimated_minutes, status")
      .eq("owner_user_id", user.id)
      .in("status", ["todo", "in_progress", "postponed"])
      .order("priority"),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("availability_rules")
      .select("weekday, start_time, end_time, valid_from, valid_until, rule_type, timezone")
      .eq("user_id", user.id),
    supabase
      .from("calendar_events")
      .select("id, title, start_at, end_at, status")
      .eq("user_id", user.id)
      .eq("status", "confirmed")
      .lt("start_at", new Date(window.end).toISOString())
      .gt("end_at", new Date(window.start).toISOString()),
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

  const unplaced = ((plan?.result as { unplaced?: Unplaced[] } | null)?.unplaced ?? []).slice(0, 4);
  const titles = new Map((tasksRes.data ?? []).map((task) => [task.id, task.title]));
  const priorities = new Map((tasksRes.data ?? []).map((task) => [task.id, task.priority as number]));
  const extraIds = [
    ...new Set([...blocks.map((block) => block.task_id), ...unplaced.map((item) => item.taskId)]),
  ].filter((id) => !titles.has(id));
  if (extraIds.length > 0) {
    const { data: named } = await supabase.from("tasks").select("id, title, priority").in("id", extraIds);
    for (const task of named ?? []) {
      titles.set(task.id, task.title);
      priorities.set(task.id, task.priority);
    }
  }

  const seen = new Set(blocks.map((block) => block.task_id));
  const parked: string[] = [];
  for (const item of unplaced) {
    if (seen.has(item.taskId) || parked.length >= 4) continue;
    seen.add(item.taskId);
    parked.push(titles.get(item.taskId) ?? "Tâche");
  }
  for (const task of tasksRes.data ?? []) {
    if (seen.has(task.id) || parked.length >= 4) continue;
    seen.add(task.id);
    parked.push(task.title);
  }
  const goals = objectivesRes.data ?? [];
  const fixed = [
    ...expandRules((rulesRes.data ?? []) as RuleInput[], weekStart, tz).map((occurrence, index) => ({
      key: "rule-" + index,
      start: occurrence.interval.start,
      end: occurrence.interval.end,
      label: ruleTypeLabel(occurrence.ruleType),
      edge: RULE_TONES[occurrence.ruleType]?.edge ?? "#8aa0b8",
    })),
    ...(eventsRes.data ?? []).map((event) => ({
      key: "event-" + event.id,
      start: new Date(event.start_at).getTime(),
      end: new Date(event.end_at).getTime(),
      label: event.title,
      edge: "#e24e34",
    })),
  ];
  const name = profileRes.data?.display_name || workspace.name;

  return (
    <div className="print-stage">
      <style>{`@page { size: A3 ${landscape ? "landscape" : "portrait"}; margin: 8mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[420mm] flex-wrap items-center gap-3">
        <Link href={"/planning?week=" + weekStart} className="text-sm font-semibold text-[#0f8f8a]">
          Retour au planning
        </Link>
        <span className="text-sm font-semibold text-[#14233a]">A3</span>
        <Link href={"/planning/imprimer?week=" + weekStart} className="rounded border border-gray-300 px-3 py-2 text-sm">
          Paysage
        </Link>
        <Link
          href={"/planning/imprimer?week=" + weekStart + "&orientation=portrait"}
          className="rounded border border-gray-300 px-3 py-2 text-sm"
        >
          Portrait
        </Link>
        <PrintButton />
      </div>

      <article className={landscape ? "poster" : "poster poster-port"}>
        <header className="poster-head">
          <div>
            <div className="poster-brand">HANUP OS</div>
            <div className="poster-kicker">Emploi du temps</div>
          </div>
          <div>
            <div className="poster-range">{rangeLabel(weekStart)}</div>
            <div className="poster-who">{name}</div>
          </div>
        </header>

        <section className="poster-goals" aria-label="Objectifs de la semaine">
          {goals.length === 0
            ? [1, 2, 3].map((n) => (
                <div key={n} className="poster-goal">
                  <span className="poster-box" />
                  <span>Objectif {n}</span>
                </div>
              ))
            : goals.map((objective) => (
                <div key={objective.title} className="poster-goal">
                  <span className="poster-box" />
                  <span>
                    {objective.title}
                    {objective.target_value !== null
                      ? " · " + objective.target_value + (objective.unit ? " " + objective.unit : "")
                      : ""}
                  </span>
                </div>
              ))}
        </section>

        <section className="poster-days" aria-label="Jours">
          {days.map((day) => {
            const list = blocks.filter((block) => dayKey(new Date(block.scheduled_start).getTime(), tz) === day);
            const dayFixed = fixed.filter((slot) => dayKey(slot.start, tz) === day);
            const printed = [
              ...dayFixed.map((slot) => ({ start: slot.start, kind: "fixed" as const, slot, block: null })),
              ...list.map((block) => ({
                start: new Date(block.scheduled_start).getTime(),
                kind: "task" as const,
                slot: null,
                block,
              })),
            ].sort((a, b) => a.start - b.start);
            const sunday = weekdayOf(day) === 7;
            return (
              <div key={day} className={"poster-day" + (sunday ? " is-sun" : "")}>
                <div className="poster-day-head">
                  <span className="poster-dow">{weekdayShort(day)}</span>
                  <span className="poster-dom">{Number(day.slice(8))}</span>
                </div>
                <div className="poster-slots">
                  {printed.map((row) =>
                    row.kind === "fixed" && row.slot ? (
                      <div key={row.slot.key} className="poster-slot" style={{ borderLeftColor: row.slot.edge }}>
                        <span className="poster-time">
                          {formatTime(row.slot.start, tz)} – {formatTime(row.slot.end, tz)}
                        </span>
                        <span className="poster-title">{row.slot.label}</span>
                      </div>
                    ) : row.block ? (
                      <div
                        key={row.block.scheduled_start + row.block.task_id}
                        className="poster-slot"
                        style={{ borderLeftColor: PRIORITY_EDGE[priorities.get(row.block.task_id) ?? 3] ?? "#8aa0b8" }}
                      >
                        <span className="poster-box" />
                        <span className="poster-time">
                          {formatTime(new Date(row.block.scheduled_start).getTime(), tz)}
                          {" – "}
                          {formatTime(new Date(row.block.scheduled_end).getTime(), tz)}
                        </span>
                        <span className="poster-title">{titles.get(row.block.task_id) ?? "Tâche"}</span>
                      </div>
                    ) : null
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <footer className="poster-foot">
          <div className="poster-note">
            <strong>À caser</strong>
            {parked.length === 0 ? (
              <p>Rien en attente.</p>
            ) : (
              parked.map((title, index) => (
                <p key={title + index}>
                  <span className="poster-box" style={{ display: "inline-block", marginRight: "1.5mm" }} />
                  {title}
                </p>
              ))
            )}
          </div>
          <div className="poster-note">
            <strong>Dimanche soir</strong>
            <p>Ce que je garde</p>
            <div className="poster-line" />
            <p style={{ marginTop: "1.5mm" }}>Ce que je change</p>
            <div className="poster-line" />
          </div>
        </footer>
      </article>
    </div>
  );
}
