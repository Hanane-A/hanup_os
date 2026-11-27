"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_TONE, RULE_TONES, RULE_TYPES, WEEKDAYS, ruleTypeLabel } from "@/lib/availability";
import { DateField, TimeField } from "@/components/ui/WhenPicker";

export type AvailabilityRule = {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  rule_type: string;
  valid_from: string;
  valid_until: string | null;
};

function clock(value: string) {
  return value.slice(0, 5);
}

function RuleCard({ rule }: { rule: AvailabilityRule }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [ruleType, setRuleType] = useState(rule.rule_type);
  const [weekday, setWeekday] = useState(rule.weekday);
  const [start, setStart] = useState(clock(rule.start_time));
  const [end, setEnd] = useState(clock(rule.end_time));
  const [validFrom, setValidFrom] = useState(rule.valid_from);
  const [validUntil, setValidUntil] = useState(rule.valid_until ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tone = RULE_TONES[rule.rule_type] ?? DEFAULT_TONE;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!start || !end || start === end) {
      setError("Les heures doivent être différentes.");
      return;
    }
    if (!validFrom || (validUntil && validUntil < validFrom)) {
      setError("Vérifie les dates.");
      return;
    }
    setLoading(true);
    const { error: updateError } = await createClient()
      .from("availability_rules")
      .update({
        weekday,
        start_time: start,
        end_time: end,
        rule_type: ruleType,
        valid_from: validFrom,
        valid_until: validUntil || null,
      })
      .eq("id", rule.id);
    setLoading(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm("Supprimer ce créneau ?")) return;
    setLoading(true);
    const { error: deleteError } = await createClient().from("availability_rules").delete().eq("id", rule.id);
    setLoading(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.refresh();
  }

  if (!editing) {
    return (
      <article className="rounded-xl px-3 py-2" style={{ background: tone.bg, borderLeft: "4px solid " + tone.edge }}>
        <div className="text-sm font-bold">
          {clock(rule.start_time)} – {clock(rule.end_time)}
        </div>
        <div className="text-xs font-semibold">{ruleTypeLabel(rule.rule_type)}</div>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => setEditing(true)} className="rounded border border-gray-300 bg-white px-2 py-1 text-xs">
            Modifier
          </button>
          <button type="button" onClick={remove} disabled={loading} className="rounded border border-gray-300 bg-white px-2 py-1 text-xs">
            Supprimer
          </button>
        </div>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </article>
    );
  }

  return (
    <form onSubmit={save} className="space-y-2 rounded border border-gray-200 bg-white p-2">
      <select value={ruleType} onChange={(event) => setRuleType(event.target.value)} className="w-full text-sm" aria-label="Type">
        {RULE_TYPES.map((type) => (
          <option key={type.value} value={type.value}>
            {type.label}
          </option>
        ))}
      </select>
      <select value={weekday} onChange={(event) => setWeekday(Number(event.target.value))} className="w-full text-sm" aria-label="Jour">
        {WEEKDAYS.map((day) => (
          <option key={day.value} value={day.value}>
            {day.label}
          </option>
        ))}
      </select>
      <TimeField value={start} onChange={setStart} />
      <TimeField value={end} onChange={setEnd} />
      <DateField value={validFrom} onChange={setValidFrom} />
      <DateField value={validUntil} onChange={setValidUntil} />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={loading} className="rounded bg-gray-900 px-3 py-1 text-xs text-white">
          {loading ? "..." : "Enregistrer"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="rounded border border-gray-300 px-3 py-1 text-xs">
          Annuler
        </button>
      </div>
    </form>
  );
}

export default function AvailabilityBoard({ rules }: { rules: AvailabilityRule[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {WEEKDAYS.map((day) => {
        const items = rules.filter((rule) => rule.weekday === day.value);
        return (
          <section key={day.value} className="rounded border border-gray-200 bg-white p-3">
            <h3 className="mb-2 text-sm font-bold tracking-wide">{day.label}</h3>
            <div className="space-y-2">
              {items.length === 0 ? (
                <p className="text-sm text-[#8aa0b8]">Aucun créneau</p>
              ) : (
                items.map((rule) => <RuleCard key={rule.id} rule={rule} />)
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
