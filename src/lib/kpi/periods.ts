import { addDays, weekdayOf, zonedToUtc } from "@/lib/planning/recurrence";

export type PeriodKind = "day" | "week" | "month";

export type Period = {
  kind: PeriodKind;
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
};

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

export function periodFrom(
  kind: PeriodKind,
  anchor: string,
  timeZone: string
): Period {
  let startDate = anchor;
  let endDate: string;
  if (kind === "week") {
    startDate = addDays(anchor, 1 - weekdayOf(anchor));
    endDate = addDays(startDate, 7);
  } else if (kind === "month") {
    const [y, m] = parts(anchor);
    startDate = y + "-" + String(m).padStart(2, "0") + "-01";
    const nextYear = m === 12 ? y + 1 : y;
    const nextMonth = m === 12 ? 1 : m + 1;
    endDate =
      nextYear + "-" + String(nextMonth).padStart(2, "0") + "-01";
  } else {
    endDate = addDays(anchor, 1);
  }
  const [y, m, d] = parts(startDate);
  const [ey, em, ed] = parts(endDate);
  return {
    kind,
    startDate,
    endDate,
    startMs: zonedToUtc(y, m, d, 0, 0, timeZone),
    endMs: zonedToUtc(ey, em, ed, 0, 0, timeZone),
  };
}

export function inRange(iso: string | null, period: Period): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= period.startMs && t < period.endMs;
}

export function inDates(date: string | null, period: Period): boolean {
  if (!date) return false;
  const day = date.slice(0, 10);
  return day >= period.startDate && day < period.endDate;
}
