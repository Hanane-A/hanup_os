// Import de relevés : CSV de n'importe quelle banque, ou texte copié-collé.
// Logique pure, testée dans import.test.ts. Rien n'est écrit en base ici.

export type ParsedRow = {
  occurredOn: string; // AAAA-MM-JJ
  label: string;
  amountCents: number; // positif = entrée, négatif = sortie
};

export type Mapping = {
  date: number;
  label: number;
  label2: number | null; // colonne complémentaire ajoutée au libellé
  amount: number | null; // colonne signée
  debit: number | null; // ou deux colonnes débit / crédit
  credit: number | null;
};

// ---------- Lecture CSV ----------

export function detectDelimiter(text: string): string {
  const firstLines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  const candidates = [";", ",", "\t", "|"];
  let best = ";";
  let bestScore = -1;
  for (const d of candidates) {
    const counts = firstLines.map((l) => splitCsvLine(l, d).length);
    const min = Math.min(...counts);
    const consistent = counts.every((c) => c === counts[0]);
    const score = (consistent ? 100 : 0) + min;
    if (min > 1 && score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

export function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const clean = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(clean);
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  const table = lines.map((l) => splitCsvLine(l, delimiter));
  // L'en-tête est la première ligne qui ne contient ni date ni montant.
  let headerIndex = table.findIndex((cells) => cells.length > 1 && !cells.some((c) => parseDate(c) || /\d+[.,]\d{2}$/.test(c)));
  if (headerIndex < 0) headerIndex = -1;
  const width = Math.max(...table.map((r) => r.length), 0);
  const header =
    headerIndex >= 0 ? table[headerIndex] : Array.from({ length: width }, (_, i) => "Colonne " + (i + 1));
  const rows = table.slice(headerIndex + 1).filter((r) => r.length >= 2);
  return { header, rows };
}

// ---------- Dates et montants ----------

// 27/11/2026 · 27-11-2026 · 27.11.26 · 2026-11-27 · 2026-11-27T10:00:00Z
export function parseDate(input: string, fallbackYear?: number): string | null {
  const s = input.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
  if (m) {
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return valid(year, +m[2], +m[1]);
  }
  m = s.match(/^(\d{1,2})[/.](\d{1,2})$/);
  if (m && fallbackYear) return valid(fallbackYear, +m[2], +m[1]);
  return null;
}

function valid(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1) return null;
  return date.toISOString().slice(0, 10);
}

// "-12,50" · "12.50-" · "1 234,56 €" · "(12,50)" · "+300" → centimes signés, ou null.
export function parseSignedAmount(input: string): number | null {
  let s = input.trim().replace(/[\s  €$]|EUR/gi, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    negative = true;
    s = s.slice(1);
  } else if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1);
  } else if (s.startsWith("+")) s = s.slice(1);
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const dec = lastComma > lastDot ? "," : ".";
    s = s.split(dec === "," ? "." : ",").join("").replace(dec, ".");
  } else if (lastComma >= 0) {
    s = s.replace(",", ".");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

// ---------- Association des colonnes ----------

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

function findColumn(header: string[], patterns: RegExp[], exclude: number[] = []): number | null {
  for (const pattern of patterns) {
    const index = header.findIndex((h, i) => !exclude.includes(i) && pattern.test(norm(h)));
    if (index >= 0) return index;
  }
  return null;
}

// Devine les colonnes à partir de l'en-tête (formats BNP, Deblock, Trade Republic et la plupart des banques).
export function guessMapping(header: string[], rows: string[][]): Mapping {
  const date =
    findColumn(header, [/^date( d'?operation| operation)?$/, /^date/, /datetime/, /^jour$/]) ??
    firstColumnWhere(rows, (c) => parseDate(c) !== null) ??
    0;
  const debit = findColumn(header, [/^debit/, /sortie/]);
  const credit = findColumn(header, [/^credit/, /entree/]);
  const amount =
    debit !== null && credit !== null
      ? null
      : findColumn(header, [/^montant/, /^amount$/, /^somme$/, /montant/], [date]) ??
        firstColumnWhere(rows, (c) => parseSignedAmount(c) !== null && /[.,]\d{2}/.test(c), [date]);
  const label =
    findColumn(header, [/^libelle/, /^description$/, /^name$/, /^nom$/, /libelle|description|intitule|operation|detail/], [date]) ??
    widestTextColumn(rows, [date, amount ?? -1, debit ?? -1, credit ?? -1]);
  const label2 = findColumn(header, [/counterparty_name/, /beneficiaire|contrepartie|tiers/], [date, label]);
  return { date, label, label2, amount, debit, credit };
}

function firstColumnWhere(rows: string[][], test: (cell: string) => boolean, exclude: number[] = []): number | null {
  const sample = rows.slice(0, 10);
  const width = Math.max(0, ...sample.map((r) => r.length));
  for (let i = 0; i < width; i++) {
    if (exclude.includes(i)) continue;
    if (sample.length && sample.filter((r) => r[i] !== undefined && test(r[i])).length >= Math.ceil(sample.length * 0.7)) return i;
  }
  return null;
}

function widestTextColumn(rows: string[][], exclude: number[]): number {
  const sample = rows.slice(0, 10);
  const width = Math.max(0, ...sample.map((r) => r.length));
  let best = 0;
  let bestLength = -1;
  for (let i = 0; i < width; i++) {
    if (exclude.includes(i)) continue;
    const avg = sample.reduce((s, r) => s + (r[i]?.length ?? 0), 0) / Math.max(1, sample.length);
    if (avg > bestLength) {
      best = i;
      bestLength = avg;
    }
  }
  return best;
}

export function applyMapping(
  rows: string[][],
  mapping: Mapping,
  invertSigns = false
): { parsed: ParsedRow[]; rejected: number } {
  const parsed: ParsedRow[] = [];
  let rejected = 0;
  for (const row of rows) {
    const occurredOn = parseDate(row[mapping.date] ?? "");
    let amount: number | null = null;
    if (mapping.amount !== null) {
      amount = parseSignedAmount(row[mapping.amount] ?? "");
    } else if (mapping.debit !== null || mapping.credit !== null) {
      const d = mapping.debit !== null ? parseSignedAmount(row[mapping.debit] ?? "") : null;
      const c = mapping.credit !== null ? parseSignedAmount(row[mapping.credit] ?? "") : null;
      if (d) amount = -Math.abs(d);
      else if (c) amount = Math.abs(c);
    }
    const main = (row[mapping.label] ?? "").replace(/\s+/g, " ").trim();
    const extra = mapping.label2 !== null ? (row[mapping.label2] ?? "").replace(/\s+/g, " ").trim() : "";
    const label = [main, extra && !main.includes(extra) ? extra : ""].filter(Boolean).join(" · ");
    if (!occurredOn || !amount || !label) {
      rejected++;
      continue;
    }
    parsed.push({ occurredOn, label, amountCents: invertSigns ? -amount : amount });
  }
  return { parsed, rejected };
}

// ---------- Texte copié-collé depuis l'espace bancaire ----------
// Une opération par ligne : une date au début, un montant à la fin, le libellé au milieu.
// Les lignes sans date se rattachent au libellé de l'opération précédente.
export function parsePastedText(text: string, year: number): { parsed: ParsedRow[]; rejected: number } {
  const parsed: ParsedRow[] = [];
  let rejected = 0;
  const amountAtEnd = /([+\-−]?\s?\d{1,3}(?:[\s  .]\d{3})*(?:,\d{2}|\.\d{2}))\s*(?:€|EUR)?\s*$/i;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, " ").replace(/\s+/g, " ").trim();
    if (!line) continue;
    const dateMatch = line.match(/^(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{4}-\d{2}-\d{2})\s+(.*)$/);
    if (!dateMatch) {
      rejected++;
      continue;
    }
    const occurredOn = parseDate(dateMatch[1], year);
    let rest = dateMatch[2];
    // une deuxième date (date de valeur) est ignorée
    rest = rest.replace(/^\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\s+/, "");
    const amountMatch = rest.match(amountAtEnd);
    const amount = amountMatch ? parseSignedAmount(amountMatch[1]) : null;
    const label = amountMatch ? rest.slice(0, amountMatch.index).trim() : "";
    if (!occurredOn || !amount || !label) {
      rejected++;
      continue;
    }
    parsed.push({ occurredOn, label, amountCents: amount });
  }
  return { parsed, rejected };
}

// ---------- Anti-doublon ----------
// Empreinte stable d'une ligne. Deux lignes identiques le même jour reçoivent
// un rang (1, 2…) : elles sont importées toutes les deux, et un second import du même relevé ne crée rien.
export function importHashes(rows: ParsedRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = row.occurredOn + "|" + row.amountCents + "|" + norm(row.label).replace(/[^a-z0-9]/g, "");
    const rank = (seen.get(key) ?? 0) + 1;
    seen.set(key, rank);
    return hash53(key + "|" + rank);
  });
}

function hash53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ---------- Classement automatique ----------
// Règles par mots du libellé. Le nom renvoyé doit correspondre à une catégorie ou une source existante.
const EXPENSE_RULES: [RegExp, string][] = [
  [/navigo|ratp|sncf|transilien|uber(?! ?eats)|bolt|heetch|blablacar|total ?energies|essence|carburant|peage|lime\b/, "Transport"],
  [/lidl|carrefour|auchan|leclerc|intermarche|franprix|monoprix|aldi|casino|picard|g20|super ?u|biocoop|naturalia|grand frais/, "Courses"],
  [/uber ?eats|deliveroo|just ?eat|mcdo|mc ?donald|burger ?king|kfc|starbucks|restaurant|brasserie|boulangerie|o'?tacos|sushi|pizza/, "Restaurants et sorties"],
  [/netflix|spotify|deezer|disney|prime video|amazon prime|canal\+?|youtube premium|apple\.com|icloud|playstation|xbox|crunchyroll/, "Abonnements"],
  [/free mobile|freebox|sfr|orange|bouygues|sosh|red by sfr|b ?& ?you/, "Téléphone et internet"],
  [/loyer|crous|edf|engie|assurance habitation/, "Logement"],
  [/pharmacie|doctolib|medecin|dentiste|mutuelle|cpam|ameli|opticien/, "Santé"],
  [/vercel|supabase|twilio|cursor|anthropic|claude\.ai|openai|github|ovh|hostinger|o2switch|namecheap|google ?(workspace|cloud)|notion|figma|upstash/, "HANUP : outils et hébergement"],
  [/facebk|facebook ads|meta ads|tiktok ads|google ads|canva/, "HANUP : marketing"],
  [/blender|adobe|autodesk|unity|unreal|steam|fl studio|ableton|splice|cgtrader|turbosquid|sketchfab|ldlc|materiel\.net/, "Matériel et logiciels création"],
  [/frais|commission|cotisation carte|agios|impot|dgfip|urssaf/, "Impôts et frais bancaires"],
  [/zara|h ?& ?m|primark|nike|adidas|shein|vinted|amazon|fnac|decathlon|sephora/, "Shopping"],
];

const INCOME_RULES: [RegExp, string][] = [
  [/\bcaf\b|allocation|apl\b/, "APL"],
  [/pourboire|tips?\b/, "Pourboires"],
  [/salaire|paie|remuneration/, "Job étudiant"],
  [/youtube|google ireland|adsense/, "YouTube"],
  [/twitch/, "Twitch"],
];

export function suggestCategoryName(label: string, amountCents: number): string | null {
  const text = norm(label);
  const rules = amountCents > 0 ? INCOME_RULES : EXPENSE_RULES;
  for (const [pattern, name] of rules) if (pattern.test(text)) return name;
  return null;
}
