import type { Locale, TravelDocument } from "../domain/travel.ts";
import { validateTravelDocument } from "../domain/travel.ts";

export interface TranslationPort { translate(units: readonly { id: string; text: string }[], target: Locale, signal: AbortSignal): Promise<readonly { id: string; text: string }[]>; }
export type LocalizationView = { status: "source" | "ready" | "failed" | "missing"; requestedLocale: Locale; resolvedLocale: Locale; fallback: boolean; document: Readonly<TravelDocument> };

export class Localizer {
  constructor(private readonly provider?: TranslationPort) {}
  async localize(source: Readonly<TravelDocument>, target: Locale, signal = new AbortController().signal): Promise<LocalizationView> {
    if (source.locale === target) return { status: "source", requestedLocale: target, resolvedLocale: target, fallback: false, document: source };
    if (!this.provider) return fallback(source, target, "missing");
    const units = collect(source);
    try {
      const translated = await this.provider.translate(units.map(({ id, text }) => ({ id, text })), target, signal);
      if (translated.length !== units.length || new Set(translated.map((unit) => unit.id)).size !== units.length) return fallback(source, target, "failed");
      const map = new Map(translated.map((unit) => [unit.id, unit.text.trim()]));
      if ([...map.values()].some((value) => value === "")) return fallback(source, target, "failed");
      const candidate = structuredClone(source) as TravelDocument;
      candidate.locale = target;
      candidate.trip.title = map.get("trip.title") ?? candidate.trip.title;
      candidate.trip.days.forEach((day, di) => { if (day.title) day.title = map.get(`day.${di}.title`) ?? day.title; day.activities.forEach((activity, ai) => { activity.title = map.get(`day.${di}.activity.${ai}.title`) ?? activity.title; if (activity.description) activity.description = map.get(`day.${di}.activity.${ai}.description`) ?? activity.description; if (activity.location) activity.location.name = map.get(`day.${di}.activity.${ai}.location`) ?? activity.location.name; }); });
      const validation = validateTravelDocument(candidate);
      return validation.valid ? { status: "ready", requestedLocale: target, resolvedLocale: target, fallback: false, document: validation.value } : fallback(source, target, "failed");
    } catch { return fallback(source, target, "failed"); }
  }
}
function fallback(source: Readonly<TravelDocument>, target: Locale, status: "failed" | "missing"): LocalizationView { return { status, requestedLocale: target, resolvedLocale: source.locale, fallback: true, document: source }; }
function collect(document: Readonly<TravelDocument>): Array<{ id: string; text: string }> { const units = [{ id: "trip.title", text: document.trip.title }]; document.trip.days.forEach((day, di) => { if (day.title) units.push({ id: `day.${di}.title`, text: day.title }); day.activities.forEach((activity, ai) => { units.push({ id: `day.${di}.activity.${ai}.title`, text: activity.title }); if (activity.description) units.push({ id: `day.${di}.activity.${ai}.description`, text: activity.description }); if (activity.location) units.push({ id: `day.${di}.activity.${ai}.location`, text: activity.location.name }); }); }); return units; }
