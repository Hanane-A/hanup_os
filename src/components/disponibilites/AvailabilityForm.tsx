"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { RULE_TONES, RULE_TYPES, WEEKDAYS } from "@/lib/availability";
import { DateField, TimeField } from "@/components/ui/WhenPicker";

export default function AvailabilityForm({
  workspaceId,
  userId,
}: {
  workspaceId: string;
  userId: string;
}) {
  const router = useRouter();
  const today = new Date();
  const todayKey =
    today.getFullYear() +
    "-" +
    String(today.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(today.getDate()).padStart(2, "0");
  const [days, setDays] = useState<number[]>([]);
  const [ruleType, setRuleType] = useState("work");
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("23:00");
  const [validFrom, setValidFrom] = useState(todayKey);
  const [validUntil, setValidUntil] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleDay(day: number) {
    setDays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day]));
  }

  function chooseType(value: string) {
    setRuleType(value);
    if (value === "work") {
      setStart("18:00");
      setEnd("23:00");
    } else if (value === "school") {
      setStart("08:00");
      setEnd("12:00");
    } else if (value === "sport") {
      setStart("07:00");
      setEnd("08:00");
    } else if (value === "available") {
      setStart("09:00");
      setEnd("12:00");
    } else if (value === "sleep") {
      setStart("23:00");
      setEnd("07:00");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (days.length === 0) {
      setError("Choisis au moins un jour.");
      return;
    }
    if (!start || !end || start === end) {
      setError("L'heure de début et de fin doivent être différentes.");
      return;
    }
    if (!validFrom) {
      setError("Choisis la date de début.");
      return;
    }
    if (validUntil && validUntil < validFrom) {
      setError("La date de fin doit être après la date de début.");
      return;
    }
    setLoading(true);
    const rows = days.map((weekday) => ({
      workspace_id: workspaceId,
      user_id: userId,
      weekday,
      start_time: start,
      end_time: end,
      rule_type: ruleType,
      valid_from: validFrom,
      valid_until: validUntil || null,
    }));
    const { error: insertError } = await createClient().from("availability_rules").insert(rows);
    setLoading(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setDays([]);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold">Type de créneau</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {RULE_TYPES.map((type) => {
            const tone = RULE_TONES[type.value];
            const on = ruleType === type.value;
            return (
              <button
                key={type.value}
                type="button"
                aria-pressed={on}
                onClick={() => chooseType(type.value)}
                className="rounded-full px-3 py-2 text-sm font-semibold"
                style={
                  on
                    ? { background: tone?.edge ?? "#e8e8e3", color: "#09090a" }
                    : { background: tone?.bg ?? "#141417", color: "#e8e8e3", border: "1px solid " + (tone?.edge ?? "#2c2c30") }
                }
              >
                {type.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-sm text-[#5c6b80]">
          Restaurant, cours, sport, sommeil et repas bloquent le planning. Prospérer est le temps où HANUP place ton travail.
        </p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">Jours</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEEKDAYS.map((day) => {
            const on = days.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(day.value)}
                className={
                  "rounded-full px-3 py-2 text-sm font-semibold " +
                  (on ? "bg-[#14233a] text-white" : "border border-gray-300 bg-white")
                }
              >
                {day.label.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="start" className="mb-1 block text-sm font-semibold">
            Début
          </label>
          <TimeField id="start" value={start} onChange={setStart} />
        </div>
        <div>
          <label htmlFor="end" className="mb-1 block text-sm font-semibold">
            Fin
          </label>
          <TimeField id="end" value={end} onChange={setEnd} />
        </div>
      </div>
      <p className="text-sm text-[#5c6b80]">
        Une fin plus tôt que le début, par exemple 23:00 à 07:00, passe minuit. Utile pour le sommeil.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="valid-from" className="mb-1 block text-sm font-semibold">
            À partir du
          </label>
          <DateField id="valid-from" value={validFrom} onChange={setValidFrom} />
        </div>
        <div>
          <label htmlFor="valid-until" className="mb-1 block text-sm font-semibold">
            Jusqu&apos;au, facultatif
          </label>
          <DateField id="valid-until" value={validUntil} onChange={setValidUntil} />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Ajout..." : "Ajouter ce créneau"}
      </button>
    </form>
  );
}
