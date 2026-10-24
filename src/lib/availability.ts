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
  { value: "school", label: "École" },
  { value: "work", label: "Travail (restaurant)" },
  { value: "transport", label: "Transport" },
  { value: "sleep", label: "Sommeil" },
  { value: "meal", label: "Repas" },
  { value: "sport", label: "Sport" },
  { value: "rest", label: "Repos" },
  { value: "personal", label: "Contrainte personnelle" },
  { value: "available", label: "Disponible pour travailler" },
];

export function ruleTypeLabel(value: string) {
  return RULE_TYPES.find((t) => t.value === value)?.label ?? value;
}
