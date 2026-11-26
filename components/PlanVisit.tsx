"use client";

import { useEffect, useState } from "react";
import { supabasePublic } from "@/lib/supabase/public";
import { directionLabel } from "@/lib/admin/transport";

type Service = { id: string; name: string; time: string; short: string; weekday: number; hour: number; minute: number };
type Trip = { id: string; route: string; departs: string; place: string; seatsLeft: number };
type Step = 1 | 2 | 3 | 4;

const SERVICES: Service[] = [
  { id: "sunday", name: "Sunday Service", time: "7:20 AM WAT · Main service", short: "7:20 AM", weekday: 0, hour: 7, minute: 20 },
  { id: "tuesday", name: "Tuesday Bible Study", time: "6:15 PM WAT", short: "6:15 PM", weekday: 2, hour: 18, minute: 15 },
  { id: "thursday", name: "Thursday Prayer Meeting", time: "6:15 PM WAT", short: "6:15 PM", weekday: 4, hour: 18, minute: 15 },
];

// TODO: set your real church location
const DIRECTIONS_URL =
  "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("University of Ilorin");

type FormData = {
  serviceId: string;
  date: string; // YYYY-MM-DD
  name: string;
  phone: string;
  people: number;
  firstTime: boolean;
  notes: string;
  transport: "own" | "bus";
  tripId: string | null;
};

const PHONE_REGEX = /^0\d{10}$/;
const cleanPhone = (v: string) => v.replace(/\s+/g, "");

function upcomingDates(weekday: number, count = 3): string[] {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + ((weekday - d.getDay() + 7) % 7));
  return Array.from({ length: count }, (_, i) => {
    const n = new Date(d);
    n.setDate(d.getDate() + i * 7);
    return n.toISOString().slice(0, 10);
  });
}

function formatDate(iso: string, withYear = false): string {
  const d = new Date(`${iso}T12:00:00`);
  const day = d.toLocaleDateString("en-GB", { weekday: "short" });
  const rest = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: withYear ? "numeric" : undefined });
  return `${day}, ${rest}`;
}

// Builds an ICS (iCalendar) file as a data URL for "Add to calendar"
function buildIcsUrl(s: Service, date: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = date.replace(/-/g, "");
  const start = `${day}T${pad(s.hour)}${pad(s.minute)}00`;
  const end = `${day}T${pad(s.hour + 2)}${pad(s.minute)}00`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `DTSTART;TZID=Africa/Lagos:${start}`,
    `DTEND;TZID=Africa/Lagos:${end}`,
    `SUMMARY:${s.name} - RCF Unilorin PS`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

const lagosTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(iso))
    .toUpperCase();

// Open trips on the chosen date (Lagos time), with live seats left
async function loadTrips(date: string): Promise<Trip[]> {
  const { data, error } = await supabasePublic()
    .from("trip_availability")
    .select("id, direction, departs_at, pickup, seats_left")
    .eq("is_open", true)
    .gt("departs_at", new Date().toISOString())
    .gte("departs_at", `${date}T00:00:00+01:00`)
    .lte("departs_at", `${date}T23:59:59+01:00`)
    .order("departs_at");
  if (error) throw error;
  return (data ?? []).map((t) => ({
    id: t.id,
    route: directionLabel[t.direction as keyof typeof directionLabel],
    departs: lagosTime(t.departs_at),
    place: t.pickup,
    seatsLeft: Math.max(0, Number(t.seats_left)),
  }));
}

const initial: FormData = {
  serviceId: SERVICES[0].id,
  date: upcomingDates(SERVICES[0].weekday)[0],
  name: "",
  phone: "",
  people: 1,
  firstTime: true,
  notes: "",
  transport: "bus",
  tripId: null,
};

export default function PlanVisit() {
  const [step, setStep] = useState<Step>(1);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<FormData>(initial);
  const [trips, setTrips] = useState<Trip[] | null>(null); // null = loading
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Load live trips whenever the visitor reaches step 3 (or the date changes)
  useEffect(() => {
    if (step !== 3) return;
    let live = true;
    loadTrips(data.date)
      .then((t) => {
        if (!live) return;
        setTrips(t);
        setError(null);
      })
      .catch(() => {
        if (!live) return;
        setTrips([]);
        setError("Couldn’t load bus trips. Check your connection.");
      });
    return () => {
      live = false;
    };
  }, [step, data.date, reloadKey]);

  const service = SERVICES.find((s) => s.id === data.serviceId)!;
  const dates = upcomingDates(service.weekday);
  const phoneValid = PHONE_REGEX.test(cleanPhone(data.phone));
  const nameValid = data.name.trim().length > 1;
  const phoneError = touched && !phoneValid;
  const trip = trips?.find((t) => t.id === data.tripId) ?? null;
  const tripOk = !!trip && trip.seatsLeft >= data.people;
  const canConfirm = data.transport === "own" || tripOk;

  const update = <K extends keyof FormData>(k: K, v: FormData[K]) => setData((p) => ({ ...p, [k]: v }));

  const next = () => {
    if (step === 2) {
      setTouched(true);
      if (!phoneValid || !nameValid) return;
    }
    setStep((s) => (s + 1) as Step);
  };

  const confirm = async () => {
    if (!canConfirm || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/plan-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: data.serviceId,
          date: data.date,
          name: data.name,
          phone: cleanPhone(data.phone),
          people: data.people,
          firstTime: data.firstTime,
          notes: data.notes,
          tripId: data.transport === "bus" ? data.tripId : null,
        }),
      });
      const { status } = (await res.json()) as { status: string };
      if (status === "ok") {
        setStep(4);
      } else if (status === "trip_full" || status === "trip_closed") {
        update("tripId", null);
        setReloadKey((k) => k + 1); // refresh seats left
        setError(
          status === "trip_full"
            ? "That trip just filled up. Pick another or go your own way."
            : "That trip is no longer available. Pick another or go your own way."
        );
      } else if (status === "invalid") {
        setError("Some details look wrong. Go back and check them.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setData(initial);
    setTouched(false);
    setTrips(null);
    setError(null);
    setStep(1);
  };

  const field = "w-full rounded-full border bg-[#e8e8e8] px-5 py-3 text-sm outline-none focus:border-sky-500";
  const circleBtn = "h-10 w-10 rounded-full border border-neutral-300 bg-[#e8e8e8]";
  const outlineBtn =
    "flex flex-1 items-center justify-center gap-2 rounded-xl border border-sky-500 py-3 text-xs font-medium text-sky-500";

  // ---------- Confirmation ----------
  if (step === 4) {
    const rows: [string, string][] = [
      ["Service", `${service.name} · ${service.short}`],
      ["Date", formatDate(data.date, true)],
      ["People", `${data.people} · ${data.firstTime ? "First visit" : "Returning"}`],
      ["Bus", data.transport === "bus" && trip ? `${trip.route} · ${trip.departs} · ${data.people} seat${data.people > 1 ? "s" : ""}` : "Own way"],
      ["Contact", data.phone],
    ];
    return (
      <div className="w-full max-w-[600px] rounded-[32px] bg-white px-6 py-10 sm:px-12">
        <div className="flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e3ebd3] text-xl text-green-700">✓</span>
          <h2 className="mt-6 font-serif text-4xl text-neutral-900">
            You’re on the list, {data.name.trim().split(" ")[0]}!
          </h2>
          <p className="mt-3 text-sm text-neutral-500">
            We saved you a seat for {service.name} on {formatDate(data.date).split(", ")[1]} at {service.short} WAT.
          </p>
        </div>

        <dl className="mt-8 rounded-2xl bg-[#e8e8e8] px-5 py-2 text-xs">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-neutral-300 py-3 last:border-0">
              <dt className="text-neutral-400">{k}</dt>
              <dd className="text-right font-semibold text-neutral-900">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex gap-3">
          <a href={buildIcsUrl(service, data.date)} download="rcf-visit.ics" className={outlineBtn}>
            Add to calendar
          </a>
          <a href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer" className={outlineBtn}>
            Get directions
          </a>
        </div>

        <p className="mt-6 text-xs text-neutral-900">What to expect</p>
        <ol className="mt-3 space-y-3 text-xs text-neutral-800">
          {[
            "We’ll send a reminder before the service.",
            "Arrive a little early. Someone will welcome you at the door.",
            "Need to change your plans? Reply to the reminder or plan a new visit.",
          ].map((t, i) => (
            <li key={t} className="flex items-center gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[10px] text-white">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>

        <button type="button" onClick={reset} className="mx-auto mt-6 block text-xs text-sky-500">
          Plan another visit
        </button>
      </div>
    );
  }

  // ---------- Steps 1–3 ----------
  const heading = {
    1: ["Which service will you join?", "Pick a service and a date. We’ll save you a seat."],
    2: ["Tell us about you", "So we can welcome you properly on the day."],
    3: ["How will you get there?", "The church bus runs one route, in two directions. Reserve a seat or make your own way."],
  }[step];

  return (
    <div className="w-full max-w-[600px] rounded-[32px] bg-white px-6 py-10 sm:px-12">
      <div className="flex flex-col items-center text-center">
        <span className="rounded-full border border-sky-500 px-3 py-1 text-[10px] uppercase tracking-widest text-sky-500">
          Plan your visit
        </span>
        <h2 className="mt-5 font-serif text-4xl text-neutral-900">{heading[0]}</h2>
        <p className="mt-3 text-sm text-neutral-500">{heading[1]}</p>
        <div className="mt-6 flex w-[240px] gap-2">
          {[1, 2, 3].map((n) => (
            <span key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-sky-500" : "bg-neutral-200"}`} />
          ))}
        </div>
        <p className="mt-2 text-[10px] uppercase tracking-widest text-neutral-400">
          Step {step} of 3 · {["Service", "About you", "Getting there"][step - 1]}
        </p>
      </div>

      <div className="mt-8">
        {step === 1 && (
          <>
            <div role="radiogroup" className="space-y-3">
              {SERVICES.map((s) => {
                const active = s.id === data.serviceId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      setData((p) => ({ ...p, serviceId: s.id, date: upcomingDates(s.weekday)[0], tripId: null }))
                    }
                    className={`flex w-full items-center gap-4 rounded-2xl border px-5 py-4 text-left ${
                      active ? "border-sky-500 bg-sky-50" : "border-neutral-300 bg-[#e8e8e8]"
                    }`}
                  >
                    <Radio active={active} />
                    <span>
                      <span className="block font-serif text-lg font-semibold text-neutral-900">{s.name}</span>
                      <span className="block text-xs text-neutral-500">{s.time}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-6 text-xs text-neutral-900">Choose a date</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {dates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setData((p) => ({ ...p, date: d, tripId: null }))}
                  className={`rounded-full border px-4 py-2 text-xs ${
                    d === data.date ? "border-sky-500 bg-sky-500 text-white" : "border-neutral-300 bg-[#e8e8e8] text-neutral-900"
                  }`}
                >
                  {formatDate(d)}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <label className="block text-xs text-neutral-900">
              Full name
              <input
                className={`${field} mt-2 border-neutral-300`}
                value={data.name}
                onChange={(e) => update("name", e.target.value)}
                placeholder="Tomiwa Adeyemi"
              />
            </label>
            <div>
              <label className="block text-xs text-neutral-900">
                Phone or WhatsApp
                <div className="relative mt-2">
                  <input
                    className={`${field} ${phoneError ? "border-red-500" : "border-neutral-300"}`}
                    inputMode="tel"
                    value={data.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    placeholder="0803 456 1142"
                  />
                  {phoneValid && <span className="absolute right-5 top-1/2 -translate-y-1/2 text-neutral-500">✓</span>}
                </div>
              </label>
              {phoneError && (
                <p className="mt-2 text-xs text-red-600">Enter a full phone number, for example 0803 456 1142.</p>
              )}
            </div>
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="text-xs text-neutral-900">How many people are coming?</p>
                <div className="mt-2 flex items-center gap-4">
                  <button type="button" aria-label="Decrease" className={circleBtn} onClick={() => update("people", Math.max(1, data.people - 1))}>−</button>
                  <span className="w-4 text-center font-serif text-2xl">{data.people}</span>
                  <button type="button" aria-label="Increase" className={circleBtn} onClick={() => update("people", Math.min(20, data.people + 1))}>+</button>
                </div>
              </div>
              <div>
                <p className="text-xs text-neutral-900">Have you visited before?</p>
                <div className="mt-2 inline-flex rounded-full bg-neutral-200 p-1 text-[10px] uppercase tracking-wider">
                  {[
                    { label: "First time", value: true },
                    { label: "Visited before", value: false },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => update("firstTime", o.value)}
                      className={`rounded-full px-4 py-2 ${data.firstTime === o.value ? "bg-sky-500 text-white" : "text-sky-500"}`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <label className="block text-xs text-neutral-900">
              Anything we should know? (optional)
              <textarea
                className="mt-2 h-24 w-full resize-none rounded-2xl border border-neutral-300 bg-[#e8e8e8] px-5 py-3 text-sm outline-none focus:border-sky-500"
                value={data.notes}
                onChange={(e) => update("notes", e.target.value)}
                placeholder="e.g. I’m coming with a friend, or I need step-free access"
              />
            </label>
          </div>
        )}

        {step === 3 && (
          <>
            <div role="radiogroup" className="grid grid-cols-2 gap-3">
              {([
                ["own", "I’ll make my own way"],
                ["bus", "Reserve a bus seat"],
              ] as const).map(([value, label]) => {
                const active = data.transport === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => update("transport", value)}
                    className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left font-serif text-base font-semibold ${
                      active ? "border-sky-500 bg-sky-50" : "border-neutral-300 bg-[#e8e8e8]"
                    }`}
                  >
                    <Radio active={active} />
                    {label}
                  </button>
                );
              })}
            </div>

            {data.transport === "bus" && (
              <>
                <p className="mt-6 text-xs text-neutral-900">Choose a trip · {formatDate(data.date)}</p>
                {trips === null && <p className="mt-2 text-xs text-neutral-400">Loading trips…</p>}
                {trips?.length === 0 && !error && (
                  <p className="mt-2 text-xs text-neutral-500">
                    No bus trips are scheduled for this date. You can still make your own way.
                  </p>
                )}
                <div className="mt-2 space-y-3">
                  {(trips ?? []).map((t) => {
                    const disabled = t.seatsLeft < data.people;
                    const active = t.id === data.tripId;
                    const low = t.seatsLeft <= 5;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => update("tripId", t.id)}
                        className={`flex w-full items-center justify-between rounded-2xl border px-5 py-3 text-left disabled:opacity-60 ${
                          active ? "border-sky-500 bg-sky-50" : "border-neutral-300 bg-[#e8e8e8]"
                        }`}
                      >
                        <span>
                          <span className="block text-sm text-neutral-900">{t.route}</span>
                          <span className="block text-[11px] text-neutral-500">Departs {t.departs} · {t.place}</span>
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wide text-white ${
                            t.seatsLeft === 0 || low ? "bg-red-500" : "bg-green-700"
                          }`}
                        >
                          {t.seatsLeft === 0 ? "Full" : `${t.seatsLeft} seats left`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-4 text-center text-[11px] text-neutral-400">
                  {data.tripId && !tripOk
                    ? "Not enough seats on this trip for your group. Pick another or go your own way."
                    : `Reserving ${data.people} seat${data.people > 1 ? "s" : ""}. Nothing to pay online. You pay on the bus.`}
                </p>
              </>
            )}

            {error && <p className="mt-3 text-center text-xs text-red-600">{error}</p>}
          </>
        )}
      </div>

      <div className="mt-8 flex gap-3">
        {step > 1 && (
          <button
            type="button"
            onClick={() => setStep((s) => (s - 1) as Step)}
            className="rounded-xl border border-neutral-800 px-8 py-3 text-sm"
          >
            Back
          </button>
        )}
        <button
          type="button"
          disabled={submitting || (step === 3 && !canConfirm)}
          onClick={step === 3 ? confirm : next}
          className="flex-1 rounded-xl bg-sky-500 py-3 text-sm font-medium text-white hover:bg-sky-600 disabled:opacity-50"
        >
          {step === 3 ? (submitting ? "Saving…" : "Confirm my visit") : "Continue"}
        </button>
      </div>

      {step === 1 && (
        <p className="mt-4 text-center text-[11px] text-neutral-400">Takes about a minute. No account needed.</p>
      )}
    </div>
  );
}

function Radio({ active }: { active: boolean }) {
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
        active ? "border-sky-500" : "border-neutral-400 bg-white"
      }`}
    >
      {active && <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />}
    </span>
  );
}
