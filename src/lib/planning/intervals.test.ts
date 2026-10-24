import { describe, expect, it } from "vitest";
import {
  mergeIntervals,
  subtractIntervals,
  totalMinutes,
  type Interval,
} from "./intervals";

// Heure du lundi 26 octobre 2026, en UTC
const t = (h: number, m = 0) => Date.UTC(2026, 9, 26, h, m);
const iv = (h1: number, h2: number): Interval => ({ start: t(h1), end: t(h2) });

describe("mergeIntervals", () => {
  it("fusionne les intervalles qui se chevauchent", () => {
    expect(mergeIntervals([iv(9, 11), iv(10, 12)])).toEqual([iv(9, 12)]);
  });

  it("fusionne les intervalles qui se touchent", () => {
    expect(mergeIntervals([iv(9, 10), iv(10, 11)])).toEqual([iv(9, 11)]);
  });

  it("trie les intervalles désordonnés", () => {
    expect(mergeIntervals([iv(14, 15), iv(9, 10)])).toEqual([
      iv(9, 10),
      iv(14, 15),
    ]);
  });

  it("ignore les intervalles vides ou inversés", () => {
    expect(mergeIntervals([iv(9, 9), iv(12, 10), iv(13, 14)])).toEqual([
      iv(13, 14),
    ]);
  });

  it("ne modifie pas les données d'entrée", () => {
    const input = [iv(9, 11), iv(10, 12)];
    const copy = JSON.parse(JSON.stringify(input));
    mergeIntervals(input);
    expect(input).toEqual(copy);
  });
});

describe("subtractIntervals", () => {
  it("découpe une plage autour de plusieurs blocs", () => {
    expect(
      subtractIntervals([iv(8, 18)], [iv(9, 10), iv(12, 13)])
    ).toEqual([iv(8, 9), iv(10, 12), iv(13, 18)]);
  });

  it("laisse la plage intacte si rien ne la bloque", () => {
    expect(subtractIntervals([iv(8, 12)], [iv(14, 16)])).toEqual([iv(8, 12)]);
  });

  it("retourne vide si la plage est entièrement bloquée", () => {
    expect(subtractIntervals([iv(8, 12)], [iv(7, 13)])).toEqual([]);
  });

  it("gère un bloc qui dépasse le début de la plage", () => {
    expect(subtractIntervals([iv(9, 18)], [iv(7, 10)])).toEqual([iv(10, 18)]);
  });

  it("gère un bloc qui dépasse la fin de la plage", () => {
    expect(subtractIntervals([iv(9, 18)], [iv(17, 20)])).toEqual([iv(9, 17)]);
  });

  it("gère des blocs qui se chevauchent entre eux", () => {
    expect(subtractIntervals([iv(8, 18)], [iv(9, 11), iv(10, 12)])).toEqual([
      iv(8, 9),
      iv(12, 18),
    ]);
  });

  it("donne le même résultat quel que soit l'ordre des entrées", () => {
    const a = subtractIntervals([iv(8, 18)], [iv(9, 10), iv(12, 13)]);
    const b = subtractIntervals([iv(8, 18)], [iv(12, 13), iv(9, 10)]);
    expect(a).toEqual(b);
  });
});

describe("totalMinutes", () => {
  it("additionne les durées en minutes", () => {
    expect(totalMinutes([iv(9, 10), iv(14, 16)])).toBe(180);
  });
});
