"use client";

import { useEffect, useId, useRef, useState } from "react";

const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

const DOWS = ["lu", "ma", "me", "je", "ve", "sa", "di"];
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function parseDay(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function dayValue(date: Date) {
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

function labelDay(value: string) {
  const date = parseDay(value);
  if (!date) return "Choisir une date";
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) close();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export function DateField({
  id,
  value,
  onChange,
  label,
  allowEmpty = true,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  allowEmpty?: boolean;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const today = new Date();
  const selected = parseDay(value);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => selected ?? today);
  const close = () => setOpen(false);
  const ref = useDismiss(open, close);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstPad = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: firstPad }, () => null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ];

  return (
    <div className="when" ref={ref}>
      <button
        id={fieldId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={"when-field" + (value ? "" : " is-empty")}
        onClick={() => {
          setCursor(selected ?? today);
          setOpen((current) => !current);
        }}
      >
        <span>{label ? label + " · " : ""}{labelDay(value)}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="when-pop" role="dialog" aria-label="Choisir une date">
          <div className="when-nav">
            <button type="button" aria-label="Mois précédent" onClick={() => setCursor(new Date(year, month - 1, 1))}>
              ‹
            </button>
            <span className="capitalize">
              {MONTHS[month]} {year}
            </span>
            <button type="button" aria-label="Mois suivant" onClick={() => setCursor(new Date(year, month + 1, 1))}>
              ›
            </button>
          </div>
          <div className="when-grid mb-1 text-center text-[11px] font-bold uppercase tracking-wide text-[#8aa0b8]">
            {DOWS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="when-grid">
            {cells.map((day, index) => {
              if (!day) return <span key={"e" + index} />;
              const next = dayValue(new Date(year, month, day));
              const on = next === value;
              const isToday = dayValue(today) === next;
              return (
                <button
                  key={next}
                  type="button"
                  className={"when-day" + (on ? " is-on" : "") + (isToday ? " is-today" : "")}
                  onClick={() => {
                    onChange(next);
                    setOpen(false);
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between">
            <button type="button" className="text-sm font-semibold text-[#0f8f8a]" onClick={() => { onChange(dayValue(today)); setOpen(false); }}>
              Aujourd&apos;hui
            </button>
            {allowEmpty && value && (
              <button type="button" className="text-sm text-[#5c6b80]" onClick={() => { onChange(""); setOpen(false); }}>
                Effacer
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function TimeField({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useDismiss(open, close);
  const match = /^(\d{2}):(\d{2})/.exec(value);
  const hour = match ? Number(match[1]) : 9;
  const minute = match ? Number(match[2]) : 0;

  function pick(nextHour: number, nextMinute: number) {
    onChange(pad(nextHour) + ":" + pad(nextMinute));
  }

  return (
    <div className="when" ref={ref}>
      <button
        id={fieldId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={"when-field" + (value ? "" : " is-empty")}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{value ? value.slice(0, 5) : "Choisir une heure"}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="when-pop" role="dialog" aria-label="Choisir une heure">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#8aa0b8]">Heure</p>
          <div className="when-hours">
            {Array.from({ length: 24 }, (_, index) => (
              <button
                key={index}
                type="button"
                className={"when-chip" + (index === hour ? " is-on" : "")}
                onClick={() => pick(index, minute)}
              >
                {pad(index)}
              </button>
            ))}
          </div>
          <p className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-[#8aa0b8]">Minutes</p>
          <div className="when-hours">
            {MINUTES.map((step) => (
              <button
                key={step}
                type="button"
                className={"when-chip" + (step === minute ? " is-on" : "")}
                onClick={() => {
                  pick(hour, step);
                  setOpen(false);
                }}
              >
                {pad(step)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function DateTimeField({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [date, time] = value.includes("T") ? value.split("T") : [value.slice(0, 10), value.slice(11, 16)];
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
  const clock = /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : "";

  function commit(nextDay: string, nextClock: string) {
    if (!nextDay && !nextClock) {
      onChange("");
      return;
    }
    onChange((nextDay || dayValue(new Date())) + "T" + (nextClock || "09:00"));
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <DateField id={id} value={day} allowEmpty={false} onChange={(next) => commit(next, clock)} />
        <TimeField value={clock} onChange={(next) => commit(day, next)} />
      </div>
      {value && (
        <button type="button" className="text-sm text-[#5c6b80]" onClick={() => onChange("")}>
          Effacer
        </button>
      )}
    </div>
  );
}
