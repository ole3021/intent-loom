import type { Activity, ActivityKind, Locale, TravelDocument, ValidationIssue } from "../domain/travel.ts";
import { validateTravelDocument } from "../domain/travel.ts";

export interface ConversionPort { convert(source: string, locale: Locale, signal: AbortSignal): Promise<unknown>; repair(source: string, candidate: unknown, signal: AbortSignal): Promise<unknown>; }
export interface GeocodingPort { resolve(name: string, signal: AbortSignal): Promise<{ latitude: number; longitude: number; provider: string } | null>; }

export class TravelConverter {
  constructor(private readonly conversion: ConversionPort, private readonly geocoding?: GeocodingPort, private readonly maxBytes = 256 * 1024, private readonly maxLookups = 16) {}
  async execute(source: string, locale: Locale, signal = new AbortController().signal): Promise<{ document: Readonly<TravelDocument>; issues: readonly ValidationIssue[] }> {
    if (source.trim() === "") throw new Error("REQUEST_INVALID");
    if (new TextEncoder().encode(source).byteLength > this.maxBytes) throw new Error("REQUEST_TOO_LARGE");
    let candidate = await this.conversion.convert(source, locale, signal);
    let validation = validateTravelDocument(candidate);
    if (!validation.valid) { candidate = await this.conversion.repair(source, candidate, signal); validation = validateTravelDocument(candidate); }
    if (!validation.valid) throw new Error("TRAVEL_CONVERSION_INVALID");
    if (!this.geocoding) return { document: validation.value, issues: [] };
    const mutable = structuredClone(validation.value) as TravelDocument;
    const issues: ValidationIssue[] = [];
    const unresolved = mutable.trip.days.flatMap((day, di) => day.activities.map((activity, ai) => ({ activity, di, ai }))).filter(({ activity }) => activity.location && !activity.location.coordinates).slice(0, this.maxLookups);
    await Promise.all(unresolved.map(async ({ activity, di, ai }) => {
      try {
        const result = await this.geocoding?.resolve(activity.location?.name ?? "", signal);
        if (result && activity.location) activity.location.coordinates = { latitude: result.latitude, longitude: result.longitude, source: { kind: "geocoding", provider: result.provider } };
        else issues.push({ code: "TRAVEL_GEOCODING_UNAVAILABLE", path: `/trip/days/${di}/activities/${ai}/location`, message: "No reliable coordinates; original location preserved." });
      } catch { issues.push({ code: "TRAVEL_GEOCODING_UNAVAILABLE", path: `/trip/days/${di}/activities/${ai}/location`, message: "Geocoding failed; original location preserved." }); }
    }));
    const enriched = validateTravelDocument(mutable);
    return enriched.valid ? { document: enriched.value, issues } : { document: validation.value, issues: [...issues, { code: "TRAVEL_GEOCODING_INVALID", path: "/trip/days", message: "Invalid enrichment discarded." }] };
  }
}

export class DeterministicTextConversion implements ConversionPort {
  async convert(source: string, locale: Locale): Promise<unknown> { return parseText(source, locale); }
  async repair(source: string, _candidate: unknown, _signal: AbortSignal): Promise<unknown> { return parseText(source, source.match(/[\u3400-\u9fff]/u) ? "zh-CN" : "en"); }
}

function parseText(source: string, locale: Locale): TravelDocument {
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const title = lines.find((line) => line.startsWith("# "))?.slice(2).trim() ?? (locale === "zh-CN" ? "旅行计划" : "Travel plan");
  const days: TravelDocument["trip"]["days"] = [];
  let current: TravelDocument["trip"]["days"][number] | undefined;
  for (const line of lines) {
    if (/^##\s+/.test(line)) { current = { id: `day-${days.length + 1}`, sequence: days.length + 1, title: line.replace(/^##\s+/, ""), activities: [] }; days.push(current); continue; }
    const match = /^[-*]\s+(?:\[([a-z]+)\]\s+)?(.+?)(?:\s+@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?))?$/.exec(line);
    if (!match) continue;
    if (!current) { current = { id: "day-1", sequence: 1, activities: [] }; days.push(current); }
    const kind = isKind(match[1]) ? match[1] : "experience";
    const activity: Activity = { id: `activity-${days.length}-${current.activities.length + 1}`, sequence: current.activities.length + 1, kind, title: match[2]?.trim() ?? "Activity", location: { name: match[2]?.trim() ?? "Activity" } };
    if (match[3] && match[4] && activity.location) activity.location.coordinates = { latitude: Number(match[3]), longitude: Number(match[4]), source: { kind: "imported", provider: "text.input" } };
    current.activities.push(activity);
  }
  if (days.length === 0) days.push({ id: "day-1", sequence: 1, activities: [{ id: "activity-1-1", sequence: 1, kind: "note", title: lines.find((line) => !line.startsWith("#")) ?? title }] });
  for (const day of days) if (day.activities.length === 0) day.activities.push({ id: `activity-${day.sequence}-1`, sequence: 1, kind: "note", title: day.title ?? title });
  return { protocol: "travel", version: "1.0.0", locale, trip: { id: "trip-1", title, days } };
}
function isKind(value: string | undefined): value is ActivityKind { return value !== undefined && ["experience", "place", "meal", "lodging", "transport", "note"].includes(value); }
