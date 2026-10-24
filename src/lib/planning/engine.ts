import {
  MINUTE_MS,
  mergeIntervals,
  subtractIntervals,
  totalMinutes,
  type Interval,
} from "./intervals";

export const ENGINE_VERSION = "1.1.0";

export type EngineTask = {
  id: string;
  title: string;
  priority: number; // 1 = la plus haute
  estimatedMinutes: number;
  dueAt: number | null; // ms UTC
  createdAt: number; // ms UTC, sert à départager les égalités
};

export type EngineConfig = {
  timeZone: string;
  now: number; // rien n'est placé avant cet instant
  minBlockMinutes: number;
  maxBlockMinutes: number;
  transitionMinutes: number; // marge réservée après chaque bloc
  dailyWorkCapMinutes: number;
  maxLoadRatio: number; // au-delà, avertissement de surcharge
};

export const DEFAULT_CONFIG = {
  minBlockMinutes: 30,
  maxBlockMinutes: 120,
  transitionMinutes: 10,
  dailyWorkCapMinutes: 360,
  maxLoadRatio: 0.8,
};

export type PlannedBlock = {
  taskId: string;
  start: number;
  end: number;
  preserved?: boolean;
};

/** Bloc déjà réalisé, passé, ou issu d'un planning validé : il n'est pas déplacé. */
export type LockedBlock = { taskId: string; start: number; end: number };

export type UnplacedReason =
  | "insufficient_time"
  | "deadline_incompatible"
  | "daily_capacity_exceeded"
  | "invalid_task";

export type UnplacedTask = {
  taskId: string;
  placedMinutes: number;
  remainingMinutes: number;
  reason: UnplacedReason;
  explanation: string;
};

export type PlanWarning = {
  code: "overload" | "locked_conflict";
  message: string;
};

export type PlanResult = {
  engineVersion: string;
  blocks: PlannedBlock[];
  unplaced: UnplacedTask[];
  warnings: PlanWarning[];
  load: {
    freeMinutes: number;
    requestedMinutes: number;
    placedMinutes: number;
    unplacedMinutes: number;
    loadRatio: number | null;
  };
};

function dayKey(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

// Ordre déterministe : priorité, échéance (sans échéance en dernier),
// ordre de création, puis identifiant.
export function compareTasks(a: EngineTask, b: EngineTask): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const da = a.dueAt ?? Number.POSITIVE_INFINITY;
  const db = b.dueAt ?? Number.POSITIVE_INFINITY;
  if (da !== db) return da < db ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const EXPLANATIONS: Record<UnplacedReason, string> = {
  insufficient_time: "Pas assez de temps libre dans la semaine.",
  deadline_incompatible:
    "Le temps libre disponible arrive après l'échéance de la tâche.",
  daily_capacity_exceeded:
    "La capacité de travail quotidienne est atteinte sur les jours disponibles.",
  invalid_task: "La durée estimée de la tâche n'est pas valide.",
};

/**
 * Place des tâches dans des plages libres. Fonction pure : mêmes entrées
 * et même configuration donnent toujours le même résultat.
 * Les plages libres doivent déjà exclure les événements fixes, le sommeil,
 * les repas et les autres plages protégées.
 * Les blocs verrouillés (passés ou déjà réalisés) sont recopiés tels quels.
 */
export function planTasks(
  tasks: EngineTask[],
  freeIntervals: Interval[],
  config: EngineConfig,
  locked: LockedBlock[] = []
): PlanResult {
  const preserved = locked
    .filter((b) => b.end > b.start)
    .map((b) => ({ taskId: b.taskId, start: b.start, end: b.end }));

  const clipped = mergeIntervals(freeIntervals)
    .map((s) => ({ start: Math.max(s.start, config.now), end: s.end }))
    .filter((s) => s.end > s.start);

  const slots: Interval[] = subtractIntervals(
    clipped,
    preserved.map((b) => ({
      start: b.start,
      end: b.end + config.transitionMinutes * MINUTE_MS,
    }))
  );

  const freeMinutes = totalMinutes(slots);
  const sorted = [...tasks].sort(compareTasks);
  const blocks: PlannedBlock[] = preserved.map((b) => ({
    taskId: b.taskId,
    start: b.start,
    end: b.end,
    preserved: true,
  }));
  const unplaced: UnplacedTask[] = [];
  const dayLoad = new Map<string, number>();
  const lockedMinutes = new Map<string, number>();
  for (const block of preserved) {
    const minutes = Math.round((block.end - block.start) / MINUTE_MS);
    lockedMinutes.set(block.taskId, (lockedMinutes.get(block.taskId) ?? 0) + minutes);
    const day = dayKey(block.start, config.timeZone);
    dayLoad.set(day, (dayLoad.get(day) ?? 0) + minutes);
  }
  let requestedMinutes = 0;
  let placedTotal = 0;

  for (const task of sorted) {
    if (
      !Number.isInteger(task.estimatedMinutes) ||
      task.estimatedMinutes <= 0
    ) {
      unplaced.push({
        taskId: task.id,
        placedMinutes: 0,
        remainingMinutes: 0,
        reason: "invalid_task",
        explanation: EXPLANATIONS.invalid_task,
      });
      continue;
    }

    requestedMinutes += task.estimatedMinutes;
    const already = Math.min(
      lockedMinutes.get(task.id) ?? 0,
      task.estimatedMinutes
    );
    if (already >= task.estimatedMinutes) {
      placedTotal += task.estimatedMinutes;
      continue;
    }
    let remaining = task.estimatedMinutes - already;
    let placed = already;
    placedTotal += already;
    let sawCap = false;
    let sawDue = false;
    let i = 0;

    while (remaining > 0 && i < slots.length) {
      const slot = slots[i];
      let limitEnd = slot.end;

      if (task.dueAt !== null) {
        if (task.dueAt <= slot.start) {
          sawDue = true;
          i++;
          continue;
        }
        if (task.dueAt < slot.end) {
          limitEnd = task.dueAt;
          sawDue = true;
        }
      }

      const slotMinutes = Math.floor((limitEnd - slot.start) / MINUTE_MS);
      const day = dayKey(slot.start, config.timeZone);
      const dayLeft = config.dailyWorkCapMinutes - (dayLoad.get(day) ?? 0);
      const needed = Math.min(config.minBlockMinutes, remaining);
      const chunk = Math.min(
        remaining,
        config.maxBlockMinutes,
        slotMinutes,
        dayLeft
      );

      if (chunk < needed) {
        if (dayLeft < needed && slotMinutes >= needed) sawCap = true;
        i++;
        continue;
      }

      const start = slot.start;
      const end = start + chunk * MINUTE_MS;
      blocks.push({ taskId: task.id, start, end });
      dayLoad.set(day, (dayLoad.get(day) ?? 0) + chunk);
      remaining -= chunk;
      placed += chunk;
      placedTotal += chunk;

      const nextStart = end + config.transitionMinutes * MINUTE_MS;
      if (nextStart < slot.end) {
        slots[i] = { start: nextStart, end: slot.end };
      } else {
        slots.splice(i, 1);
      }
    }

    if (remaining > 0) {
      const reason: UnplacedReason = sawCap
        ? "daily_capacity_exceeded"
        : sawDue
          ? "deadline_incompatible"
          : "insufficient_time";
      unplaced.push({
        taskId: task.id,
        placedMinutes: placed,
        remainingMinutes: remaining,
        reason,
        explanation: EXPLANATIONS[reason],
      });
    }
  }

  const loadRatio = freeMinutes > 0 ? requestedMinutes / freeMinutes : null;
  const warnings: PlanWarning[] = [];
  const orderedLocks = [...preserved].sort(
    (a, b) => a.start - b.start || a.end - b.end
  );
  for (let i = 1; i < orderedLocks.length; i++) {
    if (orderedLocks[i].start < orderedLocks[i - 1].end) {
      warnings.push({
        code: "locked_conflict",
        message:
          "Des blocs conservés se chevauchent. Le planning validé doit être vérifié.",
      });
      break;
    }
  }
  if (
    requestedMinutes > 0 &&
    (loadRatio === null || loadRatio > config.maxLoadRatio)
  ) {
    warnings.push({
      code: "overload",
      message:
        "La charge demandée dépasse la marge de sécurité prévue pour les imprévus.",
    });
  }

  return {
    engineVersion: ENGINE_VERSION,
    blocks,
    unplaced,
    warnings,
    load: {
      freeMinutes,
      requestedMinutes,
      placedMinutes: placedTotal,
      unplacedMinutes: unplaced.reduce((s, u) => s + u.remainingMinutes, 0),
      loadRatio,
    },
  };
}
