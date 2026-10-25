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

export const RULE_TONES: Record<string, { bg: string; edge: string }> = {
  work: { bg: "#fff1ea", edge: "#e24e34" },
  school: { bg: "#eef2ff", edge: "#3b5bdb" },
  sport: { bg: "#e7f7f6", edge: "#0f8f8a" },
  available: { bg: "#fbf6e4", edge: "#d39212" },
  sleep: { bg: "#eef2f6", edge: "#14233a" },
  meal: { bg: "#fdeef3", edge: "#c2255c" },
  transport: { bg: "#f4f7fb", edge: "#8aa0b8" },
  rest: { bg: "#f4f7fb", edge: "#5c6b80" },
  personal: { bg: "#f4f7fb", edge: "#5c6b80" },
};

export function ruleTypeLabel(value: string) {
  return RULE_TYPES.find((t) => t.value === value)?.label ?? value;
}
