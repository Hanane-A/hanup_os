"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { zonedToUtc } from "@/lib/planning/recurrence";
import { EVENT_TYPES } from "@/lib/events";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

function parseLocal(value: string, tz: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return NaN;
  return zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], tz);
}

export default function EventForm({
  workspaceId,
  userId,
  tz,
}: {
  workspaceId: string;
  userId: string;
  tz: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState("appointment");
  const [location, setLocation] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const startMs = parseLocal(start, tz);
    const endMs = parseLocal(end, tz);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      setError("Dates invalides.");
      return;
    }
    if (endMs <= startMs) {
      setError("La fin doit être après le début.");
      return;
    }
    setLoading(true);
    const { error } = await createClient()
      .from("calendar_events")
      .insert({
        workspace_id: workspaceId,
        user_id: userId,
        title: title.trim(),
        event_type: eventType,
        location: location.trim() || null,
        start_at: new Date(startMs).toISOString(),
        end_at: new Date(endMs).toISOString(),
        timezone: tz,
      });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setTitle("");
    setLocation("");
    setStart("");
    setEnd("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="ev-title" className="block text-sm font-medium">
          Titre
        </label>
        <input
          id="ev-title"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="ev-type" className="block text-sm font-medium">
            Type
          </label>
          <select
            id="ev-type"
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className={inputClass}
          >
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ev-loc" className="block text-sm font-medium">
            Lieu (facultatif)
          </label>
          <input
            id="ev-loc"
            maxLength={120}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="ev-start" className="block text-sm font-medium">
            Début
          </label>
          <input
            id="ev-start"
            type="datetime-local"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="ev-end" className="block text-sm font-medium">
            Fin
          </label>
          <input
            id="ev-end"
            type="datetime-local"
            required
            value={end}
            onChange={(e) => setEnd(e.target.value)}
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
        {loading ? "Ajout..." : "Ajouter l'événement"}
      </button>
    </form>
  );
}
