import type { Interval } from "./intervals";

export type RuleInput = {
  weekday: number; // 1 = lundi ... 7 = dimanche
  start_time: string; // "HH:MM" ou "HH:MM:SS"
  end_time: string;
  valid_from: string; // "YYYY-MM-DD"
  valid_until: string | null;
  rule_type: string;
  timezone: string;
};

export type Occurrence = { ruleType: string; interval: Interval };

function parseDate(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

function parseTime(time: string): [number, number] {
  const [h, m] = time.split(":").map(Number);
  return [h, m];
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// 1 = lundi ... 7 = dimanche
export function weekdayOf(date: string): number {
  const [y, m, d] = parseDate(date);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(utcMs))
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Convertit une heure locale (date + heure dans un fuseau) en millisecondes UTC.
 * Heure ambiguë (retour à l'heure d'hiver) : la première occurrence est retenue.
 * Heure inexistante (passage à l'heure d'été) : décalée vers l'avant.
 */
export function zonedToUtc(
  y: number,
  m: number,
  d: number,
  hh: number,
  mm: number,
  timeZone: string
): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - offsetMs(guess, timeZone);
  const second = guess - offsetMs(first, timeZone);
  return second;
}

/**
 * Transforme les règles récurrentes en plages datées pour la semaine
 * commençant le lundi `weekStart` ("YYYY-MM-DD"), dans le fuseau `timeZone`.
 * Les plages qui passent minuit sont gérées, y compris celles de la veille
 * qui se terminent dans la semaine. Le résultat est coupé aux bornes de la semaine.
 */
export function expandRules(
  rules: RuleInput[],
  weekStart: string,
  timeZone: string
): Occurrence[] {
  const [wy, wm, wd] = parseDate(weekStart);
  const windowStart = zonedToUtc(wy, wm, wd, 0, 0, timeZone);
  const [ey, em, ed] = parseDate(addDays(weekStart, 7));
  const windowEnd = zonedToUtc(ey, em, ed, 0, 0, timeZone);

  const result: Occurrence[] = [];

  for (let offset = -1; offset < 7; offset++) {
    const day = addDays(weekStart, offset);
    const weekday = weekdayOf(day);

    for (const rule of rules) {
      if (rule.weekday !== weekday) continue;
      if (day < rule.valid_from) continue;
      if (rule.valid_until && day > rule.valid_until) continue;

      const [sh, sm] = parseTime(rule.start_time);
      const [eh, emin] = parseTime(rule.end_time);
      const overnight = eh * 60 + emin <= sh * 60 + sm;
      const endDay = overnight ? addDays(day, 1) : day;

      const [y1, m1, d1] = parseDate(day);
      const [y2, m2, d2] = parseDate(endDay);
      const start = Math.max(
        zonedToUtc(y1, m1, d1, sh, sm, rule.timezone),
        windowStart
      );
      const end = Math.min(
        zonedToUtc(y2, m2, d2, eh, emin, rule.timezone),
        windowEnd
      );

      if (end > start) {
        result.push({ ruleType: rule.rule_type, interval: { start, end } });
      }
    }
  }

  return result.sort(
    (a, b) =>
      a.interval.start - b.interval.start ||
      a.interval.end - b.interval.end ||
      a.ruleType.localeCompare(b.ruleType)
  );
}
