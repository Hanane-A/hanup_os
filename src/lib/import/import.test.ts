import { describe, expect, it } from "vitest";
import { annotateConflicts } from "./conflicts";
import { checkImportFile } from "./files";
import { parseProspectsCsv } from "./prospects-csv";
import { parseScheduleCsv } from "./schedule-csv";

describe("checkImportFile", () => {
  it("refuse un fichier trop lourd ou inconnu", () => {
    expect(checkImportFile("a.csv", "text/csv", 0).ok).toBe(false);
    expect(checkImportFile("a.csv", "text/csv", 6 * 1024 * 1024).ok).toBe(false);
    expect(checkImportFile("a.exe", "application/octet-stream", 10).ok).toBe(false);
  });

  it("accepte un csv et signale un pdf sans extraction", () => {
    expect(checkImportFile("emploi.csv", "text/csv", 100)).toMatchObject({ ok: true, kind: "csv" });
    const pdf = checkImportFile("emploi.pdf", "application/pdf", 100);
    expect(pdf.ok).toBe(true);
    if (pdf.ok) expect(pdf.warnings.length).toBeGreaterThan(0);
  });
});

describe("parseScheduleCsv", () => {
  it("lit un csv et ignore une ligne incomplète", () => {
    const text = [
      "title,event_type,start_at,end_at",
      "Cours,school,2026-10-26T08:00,2026-10-26T10:00",
      "Trou,school,2026-10-27,",
    ].join("\n");
    const r = parseScheduleCsv(text, "Europe/Paris");
    expect(r.slots).toHaveLength(1);
    expect(r.slots[0].confidence).toBe("high");
    expect(r.slots[0].eventType).toBe("school");
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("signale une date ambiguë", () => {
    const text = [
      "title;event_type;start_at;end_at",
      "RDV;appointment;03/04/2026 09:00;03/04/2026 10:00",
    ].join("\n");
    const r = parseScheduleCsv(text, "Europe/Paris");
    expect(r.slots[0].confidence).toBe("low");
    expect(r.slots[0].issues.join(" ")).toMatch(/ambiguë/);
  });
});

describe("annotateConflicts", () => {
  it("détecte un doublon et un chevauchement", () => {
    const rows = annotateConflicts(
      [
        { title: "Cours", eventType: "school", startAt: "2026-10-26T08:00:00.000Z", endAt: "2026-10-26T10:00:00.000Z" },
        { title: "Autre", eventType: "appointment", startAt: "2026-10-26T09:00:00.000Z", endAt: "2026-10-26T11:00:00.000Z" },
      ],
      [
        { title: "Cours", eventType: "school", startAt: "2026-10-26T08:00:30.000Z", endAt: "2026-10-26T10:00:00.000Z" },
      ]
    );
    expect(rows[0].conflict).toBe("duplicate");
    expect(rows[1].conflict).toBe("overlap");
  });
});

describe("parseProspectsCsv", () => {
  it("refuse une étape inconnue et signale un doublon", () => {
    const text = [
      "name,kind,product_slug,stage",
      "Salon Martin,company,hanup-desk,a_contacter",
      "Salon Martin,company,hanup-desk,a_contacter",
      "Inconnu,company,autre,etape-inventee",
    ].join("\n");
    const r = parseProspectsCsv(text, ["hanup-desk"], ["Salon Martin"]);
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0].issues.join(" ")).toMatch(/déjà/);
    expect(r.rows[1].issues.join(" ")).toMatch(/Doublon/);
    expect(r.rows[2].issues.join(" ")).toMatch(/inconnue/);
    expect(r.rows[2].stage).toBe("identifie");
  });
});
