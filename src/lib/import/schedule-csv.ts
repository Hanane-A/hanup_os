import { zonedToUtc } from "@/lib/planning/recurrence";
import { EVENT_TYPES } from "@/lib/events";

export type ParsedSlot = {
  title: string;
  eventType: string;
  startAt: string;
  endAt: string;
  confidence: "high" | "medium" | "low";
  issues: string[];
};

const TYPES = new Set(EVENT_TYPES.map((t) => t.value));

function delimiter(header: string) {
  const commas = header.split(",").length;
  const semis = header.split(";").length;
  return semis > commas ? ";" : ",";
}

function unquote(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

function localIso(y: number, m: number, d: number, hh: number, mm: number, timeZone: string) {
  return new Date(zonedToUtc(y, m, d, hh, mm, timeZone)).toISOString();
}

function parseStamp(value: string, timeZone: string): {
  iso: string | null;
  confidence: "high" | "medium" | "low";
  issues: string[];
} {
  const raw = value.trim();
  if (!raw) return { iso: null, confidence: "low", issues: ["Horaire incomplet."] };
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw))) {
    return { iso: new Date(raw).toISOString(), confidence: "high", issues: [] };
  }
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (iso) {
    return {
      iso: localIso(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], timeZone),
      confidence: "high",
      issues: [],
    };
  }
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{2}):(\d{2}))?/);
  if (dmy) {
    if (!dmy[4]) {
      return { iso: null, confidence: "low", issues: ["Horaire incomplet."] };
    }
    const day = +dmy[1];
    const month = +dmy[2];
    const ambiguous = day <= 12 && month <= 12 && day !== month;
    return {
      iso: localIso(+dmy[3], month, day, +dmy[4], +dmy[5], timeZone),
      confidence: ambiguous ? "low" : "medium",
      issues: ambiguous
        ? ["Date ambiguë interprétée en jour/mois/année."]
        : ["Date lue en jour/mois/année."],
    };
  }
  return { iso: null, confidence: "low", issues: ["Date illisible."] };
}

/**
 * CSV attendu : title, event_type, start_at, end_at.
 * Séparateur virgule ou point-virgule. Les heures sans fuseau sont lues dans `timeZone`.
 */
export function parseScheduleCsv(text: string, timeZone: string): {
  slots: ParsedSlot[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    return { slots: [], warnings: ["Le fichier ne contient aucune ligne de créneau."] };
  }
  const sep = delimiter(lines[0]);
  const header = lines[0].split(sep).map((c) => unquote(c).toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col("title") < 0 || col("start_at") < 0 || col("end_at") < 0) {
    return {
      slots: [],
      warnings: ["Colonnes attendues : title, event_type, start_at, end_at."],
    };
  }
  const slots: ParsedSlot[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map(unquote);
    const title = cells[col("title")] ?? "";
    const eventType = (cells[col("event_type")] ?? "appointment").toLowerCase();
    const start = parseStamp(cells[col("start_at")] ?? "", timeZone);
    const end = parseStamp(cells[col("end_at")] ?? "", timeZone);
    const issues = [...start.issues, ...end.issues];
    if (!title) issues.push("Titre manquant.");
    if (!TYPES.has(eventType)) issues.push("Type d'événement inconnu.");
    if (!start.iso || !end.iso) {
      warnings.push("Ligne ignorée : horaire incomplet ou illisible" + (title ? " (" + title + ")." : "."));
      continue;
    }
    if (Date.parse(end.iso) <= Date.parse(start.iso)) {
      warnings.push("Ligne ignorée : la fin n'est pas après le début (" + title + ").");
      continue;
    }
    const confidence =
      issues.length === 0
        ? start.confidence === "high" && end.confidence === "high"
          ? "high"
          : "medium"
        : "low";
    slots.push({
      title: title || "Sans titre",
      eventType: TYPES.has(eventType) ? eventType : "appointment",
      startAt: start.iso,
      endAt: end.iso,
      confidence,
      issues,
    });
  }
  if (slots.length === 0) warnings.push("Aucun créneau exploitable.");
  return { slots, warnings };
}
