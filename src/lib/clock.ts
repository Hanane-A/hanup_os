// Lecture de l'heure courante, isolée pour garder les pages "pures"
// et pouvoir fixer l'heure dans les tests.
export function currentTimeMs(): number {
  return Date.now();
}
