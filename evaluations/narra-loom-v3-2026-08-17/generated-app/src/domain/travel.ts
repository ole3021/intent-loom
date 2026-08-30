export type Locale = "zh-CN" | "en";
export type ActivityKind = "experience" | "place" | "meal" | "lodging" | "transport" | "note";

export interface Coordinates {
  latitude: number;
  longitude: number;
  source: { kind: "geocoding" | "manual" | "imported"; provider: string };
}

export interface Activity {
  id: string;
  sequence: number;
  kind: ActivityKind;
  title: string;
  description?: string;
  location?: { name: string; coordinates?: Coordinates };
}

export interface TravelDocument {
  protocol: "travel";
  version: "1.0.0";
  locale: Locale;
  trip: {
    id: string;
    title: string;
    days: Array<{
      id: string;
      sequence: number;
      title?: string;
      activities: Activity[];
    }>;
  };
}

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
}

export type ValidationResult =
  | { valid: true; value: Readonly<TravelDocument>; issues: readonly ValidationIssue[] }
  | { valid: false; issues: readonly ValidationIssue[] };

const rootKeys = new Set(["protocol", "version", "locale", "trip"]);
const tripKeys = new Set(["id", "title", "days"]);
const dayKeys = new Set(["id", "sequence", "title", "activities"]);
const activityKeys = new Set(["id", "sequence", "kind", "title", "description", "location"]);
const kinds = new Set<ActivityKind>(["experience", "place", "meal", "lodging", "transport", "note"]);

export function validateTravelDocument(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!record(input)) return invalid("TRAVEL_SCHEMA_INVALID", "", "Document must be an object.");
  unknownKeys(input, rootKeys, "", issues);
  if (input.protocol !== "travel") issues.push(issue("TRAVEL_SCHEMA_INVALID", "/protocol", "protocol must be travel."));
  if (input.version !== "1.0.0") issues.push(issue("TRAVEL_VERSION_UNSUPPORTED", "/version", "version must be 1.0.0."));
  if (input.locale !== "zh-CN" && input.locale !== "en") issues.push(issue("TRAVEL_LOCALE_INVALID", "/locale", "locale must be zh-CN or en."));
  if (!record(input.trip)) issues.push(issue("TRAVEL_SCHEMA_INVALID", "/trip", "trip is required."));
  else {
    unknownKeys(input.trip, tripKeys, "/trip", issues);
    nonBlank(input.trip.id, "/trip/id", issues);
    nonBlank(input.trip.title, "/trip/title", issues);
    if (!Array.isArray(input.trip.days) || input.trip.days.length === 0) issues.push(issue("TRAVEL_SCHEMA_INVALID", "/trip/days", "at least one day is required."));
    else validateDays(input.trip.days, issues);
  }
  if (issues.length > 0) return { valid: false, issues };
  return { valid: true, value: deepFreeze(structuredClone(input) as unknown as TravelDocument), issues: [] };
}

function validateDays(days: unknown[], issues: ValidationIssue[]): void {
  const ids = new Set<string>();
  days.forEach((rawDay, dayIndex) => {
    const base = `/trip/days/${dayIndex}`;
    if (!record(rawDay)) { issues.push(issue("TRAVEL_SCHEMA_INVALID", base, "day must be an object.")); return; }
    unknownKeys(rawDay, dayKeys, base, issues);
    uniqueId(rawDay.id, `${base}/id`, ids, issues);
    if (rawDay.sequence !== dayIndex + 1) issues.push(issue("TRAVEL_SEQUENCE_INVALID", `${base}/sequence`, "day sequence must match array order."));
    if (!Array.isArray(rawDay.activities) || rawDay.activities.length === 0) issues.push(issue("TRAVEL_SCHEMA_INVALID", `${base}/activities`, "day requires activities."));
    else rawDay.activities.forEach((rawActivity, activityIndex) => {
      const path = `${base}/activities/${activityIndex}`;
      if (!record(rawActivity)) { issues.push(issue("TRAVEL_SCHEMA_INVALID", path, "activity must be an object.")); return; }
      unknownKeys(rawActivity, activityKeys, path, issues);
      uniqueId(rawActivity.id, `${path}/id`, ids, issues);
      if (rawActivity.sequence !== activityIndex + 1) issues.push(issue("TRAVEL_SEQUENCE_INVALID", `${path}/sequence`, "activity sequence must match array order."));
      if (!kinds.has(rawActivity.kind as ActivityKind)) issues.push(issue("TRAVEL_SCHEMA_INVALID", `${path}/kind`, "unsupported activity kind."));
      nonBlank(rawActivity.title, `${path}/title`, issues);
      if (rawActivity.location !== undefined) validateLocation(rawActivity.location, `${path}/location`, issues);
    });
  });
}

function validateLocation(value: unknown, path: string, issues: ValidationIssue[]): void {
  if (!record(value) || typeof value.name !== "string" || value.name.trim() === "") { issues.push(issue("TRAVEL_SCHEMA_INVALID", path, "location requires a name.")); return; }
  if (value.coordinates === undefined) return;
  const c = value.coordinates;
  if (!record(c) || typeof c.latitude !== "number" || c.latitude < -90 || c.latitude > 90 || typeof c.longitude !== "number" || c.longitude < -180 || c.longitude > 180 || !record(c.source) || typeof c.source.provider !== "string") {
    issues.push(issue("TRAVEL_COORDINATES_INVALID", `${path}/coordinates`, "coordinates and provenance are invalid."));
  }
}

function unknownKeys(value: Record<string, unknown>, allowed: Set<string>, base: string, issues: ValidationIssue[]): void {
  for (const key of Object.keys(value).sort()) if (!allowed.has(key)) issues.push(issue("TRAVEL_SCHEMA_INVALID", `${base}/${key}`, "unknown core field."));
}
function uniqueId(value: unknown, path: string, ids: Set<string>, issues: ValidationIssue[]): void {
  if (typeof value !== "string" || value.trim() === "") { issues.push(issue("TRAVEL_SCHEMA_INVALID", path, "id is required.")); return; }
  if (ids.has(value)) issues.push(issue("TRAVEL_DUPLICATE_ID", path, "id must be unique."));
  ids.add(value);
}
function nonBlank(value: unknown, path: string, issues: ValidationIssue[]): void { if (typeof value !== "string" || value.trim() === "") issues.push(issue("TRAVEL_SCHEMA_INVALID", path, "non-empty string required.")); }
function issue(code: string, path: string, message: string): ValidationIssue { return { code, path, message }; }
function invalid(code: string, path: string, message: string): ValidationResult { return { valid: false, issues: [issue(code, path, message)] }; }
function record(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function deepFreeze<T>(value: T): T { if (value !== null && typeof value === "object") { Object.freeze(value); for (const child of Object.values(value)) deepFreeze(child); } return value; }
