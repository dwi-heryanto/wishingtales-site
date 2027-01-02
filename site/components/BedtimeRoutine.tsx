"use client";

import { useEffect, useRef, useState } from "react";

const STEPS = [
  { id: "screens", label: "Screens away" },
  { id: "pyjamas", label: "Pyjamas and teeth" },
  { id: "lights", label: "Lights low" },
  { id: "story", label: "Choose tonight’s story" },
  { id: "read", label: "Read or listen together" },
] as const;

type StepId = (typeof STEPS)[number]["id"];

const STEP_IDS = new Set<string>(STEPS.map((step) => step.id));
const ROUTINE_KEY = "wt:bedtime-routine";
const TIME_KEY = "wt:bedtime-time";
const DEFAULT_BEDTIME = "20:30";

function localDateKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function readRoutine(dateKey: string): StepId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(ROUTINE_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return [];
    if (!("date" in raw) || raw.date !== dateKey) return [];
    if (!("done" in raw) || !Array.isArray(raw.done)) return [];
    return [
      ...new Set(raw.done.filter((item): item is StepId => typeof item === "string" && STEP_IDS.has(item))),
    ];
  } catch {
    return [];
  }
}

function writeRoutine(dateKey: string, done: StepId[]): void {
  try {
    localStorage.setItem(ROUTINE_KEY, JSON.stringify({ date: dateKey, done }));
  } catch {
    /* private mode — the checklist still works for this page view */
  }
}

function readBedtime(): string {
  try {
    const stored = localStorage.getItem(TIME_KEY);
    return stored !== null && isValidTime(stored) ? stored : DEFAULT_BEDTIME;
  } catch {
    return DEFAULT_BEDTIME;
  }
}

function timeLabel(value: string): string {
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit" }).format(date);
}

function countdownLabel(bedtime: string, now: Date): string {
  const [hours, minutes] = bedtime.split(":").map(Number);
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  const remaining = target.getTime() - now.getTime();
  if (remaining <= 0) return `Past ${timeLabel(bedtime)} — story first, then sleep.`;
  const minutesLeft = Math.ceil(remaining / 60_000);
  if (minutesLeft < 60) return `${minutesLeft} min until lights out.`;
  const wholeHours = Math.floor(minutesLeft / 60);
  const rest = minutesLeft % 60;
  return rest === 0
    ? `${wholeHours} h until lights out.`
    : `${wholeHours} h ${rest} min until lights out.`;
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function icsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Fold one iCalendar content line at 75 octets (RFC 5545), never splitting a code point. */
function foldIcsLine(line: string): string[] {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = character;
      bytes = size;
    } else {
      current += character;
      bytes += size;
    }
  }
  parts.push(current);
  return parts.map((part, index) => (index === 0 ? part : " " + part));
}

/**
 * Tonight's wind-down routine: a local checklist, a lights-out countdown and an
 * .ics reminder for the phone calendar. Nothing is uploaded; the date key resets
 * the checklist on the next local day.
 */
export function BedtimeRoutine({ storyTitle, storyUrl }: { storyTitle: string; storyUrl: string }) {
  const [done, setDone] = useState<StepId[]>([]);
  const [bedtime, setBedtime] = useState(DEFAULT_BEDTIME);
  const [now, setNow] = useState<Date | null>(null);
  const [dayKey, setDayKey] = useState("");
  const dayKeyRef = useRef("");

  useEffect(() => {
    const tick = () => {
      const today = localDateKey();
      setNow(new Date());
      if (dayKeyRef.current === today) return;
      dayKeyRef.current = today;
      setDayKey(today);
      setDone(readRoutine(today));
    };
    tick();
    setBedtime(readBedtime());
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleStep = (id: StepId) => {
    const today = localDateKey();
    const base = dayKeyRef.current === today ? done : readRoutine(today);
    const next = base.includes(id) ? base.filter((step) => step !== id) : [...base, id];
    dayKeyRef.current = today;
    setDayKey(today);
    setDone(next);
    writeRoutine(today, next);
  };

  const reset = () => {
    const today = localDateKey();
    dayKeyRef.current = today;
    setDayKey(today);
    setDone([]);
    writeRoutine(today, []);
  };

  const changeBedtime = (value: string) => {
    if (!isValidTime(value)) return;
    setBedtime(value);
    try {
      localStorage.setItem(TIME_KEY, value);
    } catch {
      /* private mode */
    }
    setNow(new Date());
  };

  const downloadReminder = () => {
    const [hours, minutes] = bedtime.split(":").map(Number);
    const start = new Date();
    start.setHours(hours, minutes, 0, 0);
    const end = new Date(start.getTime() + 30 * 60_000);
    const origin = window.location.origin;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//WishingTales//Bedtime routine//EN",
      "BEGIN:VEVENT",
      `UID:wt-bedtime-${localDateKey()}@wishingtales.tech`,
      `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:${escapeIcs("Bedtime story: " + storyTitle)}`,
      `DESCRIPTION:${escapeIcs("Wind down and read tonight's story: " + origin + storyUrl)}`,
      `URL:${origin + storyUrl}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    const folded = lines.flatMap(foldIcsLine);
    const blob = new Blob([folded.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "wishingtales-bedtime.ics";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const countdown = now ? countdownLabel(bedtime, now) : "Checking the clock…";

  return (
    <section className="routine" aria-labelledby="routine-heading">
      <div className="routine__intro">
        <h2 className="section__title" id="routine-heading">
          Tonight’s wind-down routine
        </h2>
        <p className="routine__note">
          A small routine, kept on this device. Tick things off as you go.
        </p>
      </div>

      <div className="routine__grid">
        <fieldset className="routine__steps">
          <legend className="routine__legend">Bedtime checklist</legend>
          <ul className="routine__list">
            {STEPS.map((step) => (
              <li key={step.id} className="routine__item">
                <label className="routine__check">
                  <input
                    type="checkbox"
                    checked={done.includes(step.id)}
                    onChange={() => toggleStep(step.id)}
                  />
                  <span>{step.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="routine__progress">
            {dayKey ? `${done.length} of ${STEPS.length} done tonight` : `${STEPS.length} small steps`}
          </p>
          {done.length > 0 ? (
            <button type="button" className="btn btn--quiet" onClick={reset}>
              Reset tonight
            </button>
          ) : null}
        </fieldset>

        <div className="routine__timer">
          <h3 className="routine__subheading">Lights out</h3>
          <label className="routine__time-label" htmlFor="bedtime-time">
            Bedtime
          </label>
          <input
            id="bedtime-time"
            className="routine__time"
            type="time"
            value={bedtime}
            onChange={(event) => changeBedtime(event.target.value)}
          />
          <p className="routine__count">{countdown}</p>
          <button type="button" className="btn btn--quiet" onClick={downloadReminder}>
            Add to calendar (.ics)
          </button>
        </div>
      </div>
    </section>
  );
}
