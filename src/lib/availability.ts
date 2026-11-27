export const WEEKDAYS = [
  { value: 1, label: "Lundi" },
  { value: 2, label: "Mardi" },
  { value: 3, label: "Mercredi" },
  { value: 4, label: "Jeudi" },
  { value: 5, label: "Vendredi" },
  { value: 6, label: "Samedi" },
  { value: 7, label: "Dimanche" },
];

export const RULE_TYPES = [
  { value: "work", label: "Restaurant" },
  { value: "school", label: "Cours" },
  { value: "sport", label: "Sport" },
  { value: "available", label: "Prospérer" },
  { value: "sleep", label: "Sommeil" },
  { value: "meal", label: "Repas" },
  { value: "transport", label: "Transport" },
  { value: "rest", label: "Repos" },
  { value: "personal", label: "Personnel" },
];

// Fonds sombres teintés (thème Salle des marchés) et liseré vif.
// Le liseré sert aussi à l'affiche imprimée, sur fond blanc.
export const RULE_TONES: Record<string, { bg: string; edge: string }> = {
  work: { bg: "#22110e", edge: "#ff6a4d" },
  school: { bg: "#10142a", edge: "#6b8cff" },
  sport: { bg: "#0b1f17", edge: "#00d678" },
  available: { bg: "#1f1908", edge: "#ffb020" },
  sleep: { bg: "#15151a", edge: "#8f8f89" },
  meal: { bg: "#221019", edge: "#ff5c9a" },
  transport: { bg: "#141417", edge: "#6f6f6a" },
  rest: { bg: "#141417", edge: "#8f8f89" },
  personal: { bg: "#141417", edge: "#b5b5ae" },
};

export const EVENT_TONE = { bg: "#22110e", edge: "#ff6a4d" };
export const DEFAULT_TONE = { bg: "#141417", edge: "#6f6f6a" };

export function ruleTypeLabel(value: string) {
  return RULE_TYPES.find((t) => t.value === value)?.label ?? value;
}
