import { useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { addDays, format, parseISO } from "date-fns";
import { Input } from "@/components/ui/input";
import type { Vital } from "@shared/schema";
import { formatHistoryDate, localDateKey, localTodayKey, type HistoryCopyDocument } from "@/lib/history-actions";

export type VitalReadingKey = "weight" | "bp" | "hr" | "temp" | "sugar" | "o2";
export type VitalsRange = "all" | "30" | "90" | "year" | "custom";

export type VitalsFilterState = {
  range: VitalsRange;
  from: string;
  to: string;
  readings: VitalReadingKey[];
};

type ReadingDef = {
  key: VitalReadingKey;
  label: string;
  header: string;
  has: (v: Vital) => boolean;
  cell: (v: Vital) => string;
  text: (v: Vital) => string;
};

export const VITAL_READINGS: ReadingDef[] = [
  { key: "weight", label: "Weight", header: "Weight", has: (v) => !!v.weight, cell: (v) => v.weight || "—", text: (v) => `Weight: ${v.weight} lbs` },
  {
    key: "bp",
    label: "Blood pressure",
    header: "BP",
    has: (v) => !!(v.bloodPressureSystolic && v.bloodPressureDiastolic),
    cell: (v) => (v.bloodPressureSystolic && v.bloodPressureDiastolic ? `${v.bloodPressureSystolic}/${v.bloodPressureDiastolic}` : "—"),
    text: (v) => `BP: ${v.bloodPressureSystolic}/${v.bloodPressureDiastolic} mmHg`,
  },
  { key: "hr", label: "Heart rate", header: "HR", has: (v) => !!v.heartRate, cell: (v) => v.heartRate || "—", text: (v) => `HR: ${v.heartRate} bpm` },
  { key: "temp", label: "Temperature", header: "Temp", has: (v) => !!v.temperature, cell: (v) => (v.temperature ? `${v.temperature}°` : "—"), text: (v) => `Temp: ${v.temperature}°F` },
  { key: "sugar", label: "Blood sugar", header: "Sugar", has: (v) => !!v.bloodSugar, cell: (v) => v.bloodSugar || "—", text: (v) => `Sugar: ${v.bloodSugar} mg/dL` },
  { key: "o2", label: "Oxygen", header: "O2", has: (v) => !!v.oxygenSaturation, cell: (v) => (v.oxygenSaturation ? `${v.oxygenSaturation}%` : "—"), text: (v) => `O2: ${v.oxygenSaturation}%` },
];

/** "14:05" -> "2:05 PM"; empty for entries saved before times were recorded. */
export function formatVitalTime(time?: string | null): string {
  const m = (time || "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

const ALL_READINGS = VITAL_READINGS.map((r) => r.key);

const RANGES: Array<{ id: VitalsRange; label: string }> = [
  { id: "all", label: "All dates" },
  { id: "30", label: "Last 30 days" },
  { id: "90", label: "Last 90 days" },
  { id: "year", label: "This year" },
  { id: "custom", label: "Custom" },
];

export function useVitalsFilter() {
  return useState<VitalsFilterState>({ range: "all", from: "", to: "", readings: ALL_READINGS });
}

export function selectedReadings(state: VitalsFilterState): ReadingDef[] {
  return VITAL_READINGS.filter((r) => state.readings.includes(r.key));
}

function rangeBounds(state: VitalsFilterState): { from: string; to: string } {
  const today = localTodayKey();
  const shift = (days: number) => format(addDays(parseISO(today), -days), "yyyy-MM-dd");
  switch (state.range) {
    case "30": return { from: shift(29), to: today };
    case "90": return { from: shift(89), to: today };
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "custom": return { from: state.from, to: state.to };
    default: return { from: "", to: "" };
  }
}

export function applyVitalsFilter(vitals: Vital[], state: VitalsFilterState): Vital[] {
  const { from, to } = rangeBounds(state);
  const readings = selectedReadings(state);
  const allReadings = readings.length === VITAL_READINGS.length;
  return vitals.filter((v) => {
    const key = localDateKey(v.date);
    if (from && key < from) return false;
    if (to && key > to) return false;
    return allReadings || readings.some((r) => r.has(v));
  });
}

const shortDate = (key: string) => format(parseISO(key), "MMM d, yyyy");

export function vitalsFilterLabel(state: VitalsFilterState): string {
  let range: string;
  if (state.range === "custom") {
    const { from, to } = state;
    range = from && to ? `${shortDate(from)} – ${shortDate(to)}` : from ? `From ${shortDate(from)}` : to ? `Through ${shortDate(to)}` : "All dates";
  } else if (state.range === "all") {
    range = "All dates";
  } else {
    const { from, to } = rangeBounds(state);
    const name = RANGES.find((r) => r.id === state.range)!.label;
    range = `${name} (${shortDate(from)} – ${shortDate(to)})`;
  }
  const readings = selectedReadings(state);
  const readingText = readings.length === VITAL_READINGS.length ? "All readings" : readings.map((r) => r.header).join(", ");
  return `${range} · ${readingText}`;
}

export function buildVitalsHistoryDocument(vitals: Vital[], state: VitalsFilterState, profileName: string): HistoryCopyDocument {
  const readings = selectedReadings(state);
  const groups = vitals.reduce<Array<{ dateKey: string; entries: Vital[] }>>((all, v) => {
    const dateKey = localDateKey(v.date);
    const current = all[all.length - 1];
    if (current?.dateKey === dateKey) current.entries.push(v);
    else all.push({ dateKey, entries: [v] });
    return all;
  }, []);
  const line = (v: Vital) => {
    const parts = readings.filter((r) => r.has(v)).map((r) => r.text(v));
    const readingText = parts.length ? parts.join(" · ") : "No readings entered";
    const time = formatVitalTime(v.time);
    const reading = time ? `${time} — ${readingText}` : readingText;
    return v.notes ? `${reading}\nNotes: ${v.notes}` : reading;
  };
  return {
    title: "Vitals history",
    profileName,
    filterLabel: vitalsFilterLabel(state),
    blocks: groups.map((group) => ({ date: formatHistoryDate(group.dateKey), lines: group.entries.map(line) })),
  };
}

const chipClass = (active: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${
    active
      ? "border-blue-600 bg-blue-600 text-white shadow-sm"
      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
  }`;

export function VitalsHistoryFilter({ state, onChange }: { state: VitalsFilterState; onChange: (next: VitalsFilterState) => void }) {
  const toggleReading = (key: VitalReadingKey) => {
    const on = state.readings.includes(key);
    if (on && state.readings.length === 1) return; // keep at least one reading
    const next = on ? state.readings.filter((k) => k !== key) : [...state.readings, key];
    onChange({ ...state, readings: ALL_READINGS.filter((k) => next.includes(k)) });
  };

  const [open, setOpen] = useState(false);
  const isFiltered = state.range !== "all" || state.readings.length !== VITAL_READINGS.length;

  return (
    <div className="no-print space-y-3 min-w-0" data-testid="vitals-history-filter">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${
          isFiltered ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" : "border-border bg-card text-muted-foreground"
        }`}
        data-testid="button-vitals-filter-toggle"
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 leading-snug">Filter: {vitalsFilterLabel(state)}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (<>
      <div className="space-y-1.5 min-w-0">
        <p className="text-sm font-semibold text-muted-foreground" id="vitals-range-label">Dates</p>
        <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-labelledby="vitals-range-label">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              className={chipClass(state.range === r.id)}
              aria-pressed={state.range === r.id}
              onClick={() => onChange({ ...state, range: r.id })}
              data-testid={`filter-vitals-range-${r.id}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {state.range === "custom" && (
          <div className="grid grid-cols-2 gap-2 pt-1 min-w-0">
            <label className="min-w-0 space-y-1 text-sm font-semibold text-muted-foreground">
              From
              <Input type="date" value={state.from} max={state.to || undefined} onChange={(e) => onChange({ ...state, from: e.target.value })} className="h-11 text-base" data-testid="input-vitals-from" />
            </label>
            <label className="min-w-0 space-y-1 text-sm font-semibold text-muted-foreground">
              To
              <Input type="date" value={state.to} min={state.from || undefined} onChange={(e) => onChange({ ...state, to: e.target.value })} className="h-11 text-base" data-testid="input-vitals-to" />
            </label>
          </div>
        )}
      </div>
      <div className="space-y-1.5 min-w-0">
        <p className="text-sm font-semibold text-muted-foreground" id="vitals-readings-label">Readings</p>
        <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-labelledby="vitals-readings-label">
          {VITAL_READINGS.map((r) => (
            <button
              key={r.key}
              type="button"
              className={chipClass(state.readings.includes(r.key))}
              aria-pressed={state.readings.includes(r.key)}
              onClick={() => toggleReading(r.key)}
              data-testid={`filter-vitals-reading-${r.key}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {isFiltered && (
        <button
          type="button"
          onClick={() => onChange({ range: "all", from: "", to: "", readings: ALL_READINGS })}
          className="min-h-11 px-1 text-sm font-semibold text-primary hover:underline"
          data-testid="button-vitals-filter-reset"
        >
          Show all vitals
        </button>
      )}
      </>)}
    </div>
  );
}
