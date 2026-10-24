export const EVENT_TYPES = [
  { value: "appointment", label: "Rendez-vous" },
  { value: "school", label: "École (exceptionnel)" },
  { value: "work", label: "Travail (exceptionnel)" },
  { value: "transport", label: "Transport" },
  { value: "personal", label: "Obligation personnelle" },
  { value: "unavailable", label: "Indisponibilité" },
];

export function eventTypeLabel(value: string) {
  return EVENT_TYPES.find((t) => t.value === value)?.label ?? value;
}
