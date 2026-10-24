export const PRIORITIES = [
  { value: 1, label: "1 - Critique" },
  { value: 2, label: "2 - Haute" },
  { value: 3, label: "3 - Normale" },
  { value: 4, label: "4 - Basse" },
];

export const TASK_STATUSES = [
  { value: "todo", label: "À faire" },
  { value: "in_progress", label: "En cours" },
  { value: "done", label: "Terminée" },
  { value: "postponed", label: "Reportée" },
  { value: "cancelled", label: "Annulée" },
];

export function statusLabel(value: string) {
  return TASK_STATUSES.find((s) => s.value === value)?.label ?? value;
}

export function priorityLabel(value: number) {
  return PRIORITIES.find((p) => p.value === value)?.label ?? String(value);
}
