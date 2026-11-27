import { describe, expect, it } from "vitest";
import {
  applyMapping,
  guessMapping,
  importHashes,
  parseCsv,
  parseDate,
  parsePastedText,
  parseSignedAmount,
  suggestCategoryName,
} from "./import";

function importCsv(text: string) {
  const { header, rows } = parseCsv(text);
  const mapping = guessMapping(header, rows);
  return { header, mapping, ...applyMapping(rows, mapping) };
}

describe("import CSV", () => {
  it("lit un relevé type BNP (point-virgule, virgule décimale)", () => {
    const r = importCsv("Date opération;Libellé;Montant\n27/11/2026;CB LIDL PARIS;-12,50\n26/11/2026;VIR CAF APL;280,00");
    expect(r.parsed).toEqual([
      { occurredOn: "2026-11-27", label: "CB LIDL PARIS", amountCents: -1250 },
      { occurredOn: "2026-11-26", label: "VIR CAF APL", amountCents: 28000 },
    ]);
  });

  it("gère les colonnes débit et crédit séparées", () => {
    const r = importCsv("Date;Libellé;Débit;Crédit\n01/11/2026;NAVIGO;86,40;\n02/11/2026;SALAIRE;;742,00");
    expect(r.parsed.map((p) => p.amountCents)).toEqual([-8640, 74200]);
  });

  it("reconnaît l'export Trade Republic", () => {
    const header =
      '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"';
    const row = '"2026-11-20T10:00:00Z","2026-11-20","DEFAULT","CASH","CARD_TRANSACTION","","","","","","-23.40","","","EUR","","","","Carrefour City","abc","Carrefour","","",""';
    const r = importCsv(header + "\n" + row);
    expect(r.header[r.mapping.amount!]).toBe("amount");
    expect(r.parsed).toEqual([{ occurredOn: "2026-11-20", label: "Carrefour City", amountCents: -2340 }]);
  });

  it("fonctionne sans ligne d'en-tête", () => {
    const r = importCsv("27/11/2026,CB NETFLIX,-13.49\n28/11/2026,VIR SALAIRE,742.00");
    expect(r.parsed.map((p) => p.amountCents)).toEqual([-1349, 74200]);
  });
});

describe("texte collé", () => {
  it("trouve date, libellé et montant, et ignore les lignes sans date", () => {
    const r = parsePastedText(
      "27/11 CB LIDL PARIS -12,50 €\n26/11/2026 26/11/2026 VIR CAF APL +280,00 €\nSolde 1 234,56\n25.11.2026 Uber Eats −18,90",
      2026
    );
    expect(r.parsed).toEqual([
      { occurredOn: "2026-11-27", label: "CB LIDL PARIS", amountCents: -1250 },
      { occurredOn: "2026-11-26", label: "VIR CAF APL", amountCents: 28000 },
      { occurredOn: "2026-11-25", label: "Uber Eats", amountCents: -1890 },
    ]);
    expect(r.rejected).toBe(1);
  });
});

describe("anti-doublon", () => {
  it("distingue deux achats identiques le même jour et reste stable d'un import à l'autre", () => {
    const row = { occurredOn: "2026-11-26", label: "CB LIDL", amountCents: -1250 };
    const twice = importHashes([row, row]);
    expect(twice[0]).not.toBe(twice[1]);
    expect(importHashes([row])[0]).toBe(twice[0]);
  });
});

describe("montants et dates", () => {
  it("lit les montants signés de toutes les formes", () => {
    expect(parseSignedAmount("12.50-")).toBe(-1250);
    expect(parseSignedAmount("(3,00)")).toBe(-300);
    expect(parseSignedAmount("1 234,56 €")).toBe(123456);
    expect(parseSignedAmount("abc")).toBeNull();
  });
  it("refuse les dates impossibles", () => {
    expect(parseDate("2026-02-30")).toBeNull();
    expect(parseDate("05/01/26")).toBe("2026-01-05");
  });
});

describe("classement automatique", () => {
  it("propose une catégorie ou une source selon le libellé", () => {
    expect(suggestCategoryName("CB NAVIGO ANNUEL", -8640)).toBe("Transport");
    expect(suggestCategoryName("VIR CAF DE PARIS", 28000)).toBe("APL");
    expect(suggestCategoryName("UBER EATS", -1890)).toBe("Restaurants et sorties");
    expect(suggestCategoryName("PRLV VERCEL INC", -2000)).toBe("HANUP : outils et hébergement");
    expect(suggestCategoryName("XYZ", -100)).toBeNull();
  });
});
