import { STAGES } from "@/lib/crm";

export type ProspectRow = {
  name: string;
  kind: "company" | "person";
  email: string;
  phone: string;
  productSlug: string;
  stage: string;
  notes: string;
  issues: string[];
};

const STAGE_VALUES = new Set(STAGES.map((s) => s.value));

function delimiter(header: string) {
  return header.split(";").length > header.split(",").length ? ";" : ",";
}

function unquote(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

export function parseProspectsCsv(
  text: string,
  knownSlugs: string[],
  existingNames: string[]
): { rows: ProspectRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    return { rows: [], warnings: ["Le fichier ne contient aucune ligne."] };
  }
  const sep = delimiter(lines[0]);
  const header = lines[0].split(sep).map((c) => unquote(c).toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col("name") < 0) {
    return { rows: [], warnings: ["La colonne name est obligatoire."] };
  }
  const seen = new Set<string>();
  const known = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const slugs = new Set(knownSlugs);
  const rows: ProspectRow[] = [];

  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map(unquote);
    const name = cells[col("name")] ?? "";
    const issues: string[] = [];
    if (!name.trim()) {
      warnings.push("Ligne ignorée : nom manquant.");
      continue;
    }
    const key = name.trim().toLowerCase();
    if (seen.has(key)) issues.push("Doublon dans le fichier.");
    seen.add(key);
    if (known.has(key)) issues.push("Un compte porte déjà ce nom.");
    const kindRaw = (col("kind") >= 0 ? cells[col("kind")] : "company").toLowerCase();
    const kind = kindRaw === "person" ? "person" : "company";
    if (kindRaw && kindRaw !== "person" && kindRaw !== "company") {
      issues.push("Type inconnu, interprété comme entreprise.");
    }
    const stage = (col("stage") >= 0 ? cells[col("stage")] : "identifie").toLowerCase();
    if (!STAGE_VALUES.has(stage as (typeof STAGES)[number]["value"])) {
      issues.push("Étape inconnue.");
    }
    const productSlug = col("product_slug") >= 0 ? cells[col("product_slug")] : "";
    if (productSlug && !slugs.has(productSlug)) issues.push("Produit inconnu.");
    if (stage === "perdu") issues.push("Une opportunité perdue exige un motif, à saisir après import.");
    rows.push({
      name: name.trim(),
      kind,
      email: col("email") >= 0 ? cells[col("email")] : "",
      phone: col("phone") >= 0 ? cells[col("phone")] : "",
      productSlug,
      stage: STAGE_VALUES.has(stage as (typeof STAGES)[number]["value"]) ? stage : "identifie",
      notes: col("notes") >= 0 ? cells[col("notes")] : "",
      issues,
    });
  }
  return { rows, warnings };
}
