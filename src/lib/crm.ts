export const STAGES = [
  { value: "identifie", label: "Identifié" },
  { value: "a_contacter", label: "À contacter" },
  { value: "contacte", label: "Contacté" },
  { value: "reponse", label: "Réponse obtenue" },
  { value: "qualifie", label: "Qualifié" },
  { value: "rdv", label: "Rendez-vous prévu" },
  { value: "demo", label: "Démonstration réalisée" },
  { value: "essai", label: "Essai en cours" },
  { value: "gagne", label: "Gagné" },
  { value: "perdu", label: "Perdu" },
] as const;

export const ACTIVITY_TYPES = [
  { value: "call", label: "Appel" },
  { value: "email", label: "Email" },
  { value: "message", label: "Message" },
  { value: "contact", label: "Contact" },
  { value: "response", label: "Réponse" },
  { value: "meeting", label: "Rendez-vous" },
  { value: "demo", label: "Démonstration" },
  { value: "trial", label: "Essai" },
  { value: "follow_up", label: "Relance" },
  { value: "note", label: "Note" },
] as const;

export const SUBSCRIPTION_STATUSES = [
  { value: "trial", label: "Essai gratuit" },
  { value: "active", label: "Payant" },
  { value: "past_due", label: "Paiement en retard" },
  { value: "paused", label: "En pause" },
  { value: "suspended", label: "Suspendu" },
  { value: "cancelled", label: "Résilié" },
  { value: "expired", label: "Expiré" },
] as const;

export function stageLabel(value: string) {
  return STAGES.find((s) => s.value === value)?.label ?? value;
}

export function activityLabel(value: string) {
  return ACTIVITY_TYPES.find((s) => s.value === value)?.label ?? value;
}

export function subscriptionLabel(value: string) {
  return SUBSCRIPTION_STATUSES.find((s) => s.value === value)?.label ?? value;
}

export const HORIZONS = [
  { value: "daily", label: "Quotidien" },
  { value: "weekly", label: "Hebdomadaire" },
  { value: "monthly", label: "Mensuel" },
  { value: "commercial", label: "Commercial" },
  { value: "development", label: "Développement" },
  { value: "study", label: "Scolaire" },
  { value: "personal", label: "Personnel" },
] as const;

export function horizonLabel(value: string) {
  return HORIZONS.find((h) => h.value === value)?.label ?? value;
}
