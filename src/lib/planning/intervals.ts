// Intervalles de temps en millisecondes depuis l'epoch (UTC).
// Module pur : aucune dépendance à la base de données ni à l'interface.

export type Interval = { start: number; end: number };

export const MINUTE_MS = 60_000;

/**
 * Fusionne les intervalles qui se chevauchent ou se touchent.
 * Ignore les intervalles vides ou inversés. Ne modifie pas l'entrée.
 */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .map((i) => ({ start: i.start, end: i.end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const result: Interval[] = [];
  for (const current of sorted) {
    const last = result[result.length - 1];
    if (last && current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      result.push(current);
    }
  }
  return result;
}

/**
 * Retire les plages bloquées des plages de base.
 * Retourne les plages libres, triées et sans chevauchement.
 */
export function subtractIntervals(
  base: Interval[],
  blocked: Interval[]
): Interval[] {
  const blocks = mergeIntervals(blocked);
  const free: Interval[] = [];

  for (const slot of mergeIntervals(base)) {
    let cursor = slot.start;
    for (const block of blocks) {
      if (block.end <= cursor) continue;
      if (block.start >= slot.end) break;
      if (block.start > cursor) {
        free.push({ start: cursor, end: block.start });
      }
      cursor = Math.max(cursor, block.end);
      if (cursor >= slot.end) break;
    }
    if (cursor < slot.end) {
      free.push({ start: cursor, end: slot.end });
    }
  }
  return free;
}

export function durationMinutes(interval: Interval): number {
  return (interval.end - interval.start) / MINUTE_MS;
}

export function totalMinutes(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + durationMinutes(i), 0);
}
