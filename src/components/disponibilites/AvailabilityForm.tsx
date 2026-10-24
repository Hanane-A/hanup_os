"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { RULE_TYPES, WEEKDAYS } from "@/lib/availability";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function AvailabilityForm({
  workspaceId,
  userId,
}: {
  workspaceId: string;
  userId: string;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [days, setDays] = useState<number[]>([]);
  const [ruleType, setRuleType] = useState("school");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [validFrom, setValidFrom] = useState(today);
  const [validUntil, setValidUntil] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleDay(d: number) {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (days.length === 0) {
      setError("Choisis au moins un jour.");
      return;
    }
    if (start === end) {
      setError("L'heure de début et de fin doivent être différentes.");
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
    const { error } = await createClient()
      .from("availability_rules")
      .insert(rows);
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDays([]);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="rule-type" className="block text-sm font-medium">
          Type
        </label>
        <select
          id="rule-type"
          value={ruleType}
          onChange={(e) => setRuleType(e.target.value)}
          className={inputClass}
        >
          {RULE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className="block text-sm font-medium">Jours</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => (
            <label
              key={d.value}
              className="flex items-center gap-2 rounded border border-gray-300 px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={days.includes(d.value)}
                onChange={() => toggleDay(d.value)}
              />
              {d.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="start" className="block text-sm font-medium">
            Début
          </label>
          <input
            id="start"
            type="time"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="end" className="block text-sm font-medium">
            Fin
          </label>
          <input
            id="end"
            type="time"
            required
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <p className="text-sm text-gray-600">
        Pour le sommeil, une fin plus petite que le début (par exemple 23:00 à
        07:00) signifie que la plage passe minuit.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="valid-from" className="block text-sm font-medium">
            Valable à partir du
          </label>
          <input
            id="valid-from"
            type="date"
            required
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="valid-until" className="block text-sm font-medium">
            Jusqu&apos;au (facultatif)
          </label>
          <input
            id="valid-until"
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Ajout..." : "Ajouter cette plage"}
      </button>
    </form>
  );
}

