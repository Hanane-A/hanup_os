export type SlotLike = {
  title: string;
  eventType: string;
  startAt: string;
  endAt: string;
};

export type Conflict = "duplicate" | "overlap" | null;

function sameMinute(a: string, b: string) {
  return Math.abs(Date.parse(a) - Date.parse(b)) < 60_000;
}

function overlaps(a: SlotLike, b: SlotLike) {
  return Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt);
}

/** Doublon : même type et mêmes bornes à la minute. Sinon chevauchement. */
export function annotateConflicts<T extends SlotLike>(
  candidates: T[],
  existing: SlotLike[]
): (T & { conflict: Conflict })[] {
  return candidates.map((candidate, index) => {
    const others = [
      ...existing,
      ...candidates.filter((_, i) => i < index),
    ];
    const duplicate = others.some(
      (other) =>
        other.eventType === candidate.eventType &&
        sameMinute(other.startAt, candidate.startAt) &&
        sameMinute(other.endAt, candidate.endAt)
    );
    if (duplicate) return { ...candidate, conflict: "duplicate" as const };
    const overlap = others.some((other) => overlaps(candidate, other));
    return { ...candidate, conflict: overlap ? ("overlap" as const) : null };
  });
}
