"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { zonedToUtc } from "@/lib/planning/recurrence";
import { validateBlockEdit, type BlockRange } from "@/lib/planning/block-edit";
import { DateField, TimeField } from "@/components/ui/WhenPicker";

const tones = [
  { bg: "#0b1f17", edge: "#00d678" },
  { bg: "#10142a", edge: "#6b8cff" },
  { bg: "#1f1908", edge: "#ffb020" },
  { bg: "#221019", edge: "#ff5c9a" },
  { bg: "#0d1c22", edge: "#3fd0e0" },
];

function toneOf(id: string) {
  let n = 0;
  for (const char of id) n = (n + char.charCodeAt(0)) % tones.length;
  return tones[n];
}

const dayKey = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));

const timeKey = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));

function toUtc(date: string, time: string, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  if ([y, m, d, hh, mm].some((n) => !Number.isFinite(n))) return NaN;
  return zonedToUtc(y, m, d, hh, mm, tz);
}

export default function BlockEditor({
  block,
  taskId,
  title,
  tz,
  editable,
  executable = false,
  taskStatus = "todo",
  allBlocks,
  protectedIntervals,
}: {
  block: BlockRange;
  taskId: string;
  title: string;
  tz: string;
  editable: boolean;
  /** Planning validé : on coche ou reporte la tâche, sans toucher au bloc. */
  executable?: boolean;
  taskStatus?: string;
  allBlocks: BlockRange[];
  protectedIntervals: { start: number; end: number }[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(dayKey(block.start, tz));
  const [start, setStart] = useState(timeKey(block.start, tz));
  const [end, setEnd] = useState(timeKey(block.end, tz));
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function reset() {
    setEditing(false);
    setDate(dayKey(block.start, tz));
    setStart(timeKey(block.start, tz));
    setEnd(timeKey(block.end, tz));
    setErrors([]);
    setWarnings([]);
    setApiError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setApiError(null);
    const edit: BlockRange = {
      id: block.id,
      start: toUtc(date, start, tz),
      end: toUtc(date, end, tz),
    };
    const check = validateBlockEdit(
      edit,
      allBlocks,
      protectedIntervals,
      Date.now()
    );
    setErrors(check.errors);
    if (check.errors.length > 0) {
      setWarnings([]);
      return;
    }
    // Avertissement : une première validation l'affiche, la seconde le confirme
    if (check.warnings.length > 0 && warnings.join() !== check.warnings.join()) {
      setWarnings(check.warnings);
      return;
    }
    setLoading(true);
    const { error } = await createClient()
      .from("plan_task_assignments")
      .update({
        scheduled_start: new Date(edit.start).toISOString(),
        scheduled_end: new Date(edit.end).toISOString(),
        assignment_status: "moved",
        placement_reason: "Modifié manuellement",
      })
      .eq("id", block.id);
    setLoading(false);
    if (error) {
      setApiError(error.message);
      return;
    }
    setEditing(false);
    setWarnings([]);
    router.refresh();
  }

  async function mark(status: "done" | "postponed" | "todo") {
    setLoading(true);
    setApiError(null);
    const supabase = createClient();
    const { error } = await supabase.from("tasks").update({ status }).eq("id", taskId);
    if (error) {
      setApiError(error.message);
      setLoading(false);
      return;
    }
    // Un planning validé est figé : seuls les brouillons voient leurs blocs changer.
    if (editable && status === "postponed") {
      const { error: removeError } = await supabase
        .from("plan_task_assignments")
        .delete()
        .eq("id", block.id);
      if (removeError) setApiError(removeError.message);
    } else if (editable) {
      const { error: updateError } = await supabase
        .from("plan_task_assignments")
        .update({ assignment_status: status === "done" ? "done" : "planned" })
        .eq("id", block.id);
      if (updateError) setApiError(updateError.message);
    }
    setLoading(false);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm("Supprimer ce bloc du planning ?")) return;
    setLoading(true);
    setApiError(null);
    const { error } = await createClient()
      .from("plan_task_assignments")
      .delete()
      .eq("id", block.id);
    setLoading(false);
    if (error) {
      setApiError(error.message);
      return;
    }
    router.refresh();
  }

  const tone = toneOf(taskId);

  if (!editing) {
    const done = taskStatus === "done";
    const postponed = taskStatus === "postponed";
    const canAct = editable || executable;
    return (
      <li
        className="mx-2 mb-2 rounded px-3 py-2 text-sm"
        style={{ background: tone.bg, borderLeft: "3px solid " + tone.edge, opacity: done ? 0.55 : 1 }}
      >
        <div className="flex items-start gap-2">
          {canAct && (
            <input
              type="checkbox"
              aria-label={done ? "Marquer comme à faire" : "Marquer comme fait"}
              checked={done}
              disabled={loading}
              onChange={() => mark(done ? "todo" : "done")}
              className="mt-1 h-4 w-4 shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className={"font-semibold " + (done ? "line-through" : "")}>{title}</div>
            <div className="mono mt-0.5 text-xs text-[#5c6b80]">
              {timeKey(block.start, tz)} – {timeKey(block.end, tz)}
              {postponed ? " · reportée" : ""}
            </div>
          </div>
        </div>
        {apiError && (
          <p role="alert" className="mt-1 text-red-600">
            {apiError}
          </p>
        )}
        {canAct && !done && (
          <div className="mt-2 flex flex-wrap gap-1">
            {!postponed && (
              <button onClick={() => mark("postponed")} disabled={loading} className="rounded border border-gray-300 px-2 py-1 text-xs">
                Reporter
              </button>
            )}
            {editable && (
              <button onClick={() => setEditing(true)} className="rounded border border-gray-300 px-2 py-1 text-xs">
                Déplacer
              </button>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <li className="px-4 py-3 text-sm">
      <div className="mb-2 font-medium">{title}</div>
      <form onSubmit={save} className="space-y-2">
        <div>
          <label className="block text-xs font-medium" htmlFor={"d-" + block.id}>
            Jour
          </label>
          <DateField
            id={"d-" + block.id}
            value={date}
            onChange={(value) => {
              setDate(value);
              setWarnings([]);
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium" htmlFor={"s-" + block.id}>
              Début
            </label>
            <TimeField
              id={"s-" + block.id}
              value={start}
              onChange={(value) => {
                setStart(value);
                setWarnings([]);
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium" htmlFor={"e-" + block.id}>
              Fin
            </label>
            <TimeField
              id={"e-" + block.id}
              value={end}
              onChange={(value) => {
                setEnd(value);
                setWarnings([]);
              }}
            />
          </div>
        </div>
        {errors.map((m) => (
          <p key={m} role="alert" className="text-red-600">
            {m}
          </p>
        ))}
        {warnings.map((m) => (
          <p key={m} role="alert" className="text-amber-700">
            {m} Clique à nouveau sur « Confirmer » pour l&apos;enregistrer quand
            même.
          </p>
        ))}
        {apiError && (
          <p role="alert" className="text-red-600">
            {apiError}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-gray-900 px-3 py-1 text-white disabled:opacity-50"
          >
            {warnings.length > 0 ? "Confirmer" : "Enregistrer"}
          </button>
          <button
            type="button"
            onClick={reset}
            className="rounded border border-gray-300 px-3 py-1"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={loading}
            className="rounded border border-red-300 px-3 py-1 text-red-700 disabled:opacity-50"
          >
            Supprimer le bloc
          </button>
        </div>
      </form>
    </li>
  );
}
