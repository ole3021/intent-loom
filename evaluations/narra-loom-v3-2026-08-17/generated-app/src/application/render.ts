import type { TravelDocument } from "../domain/travel.ts";

export type RenderResult = { rendererId: "travel.list" | "travel.map"; items: Array<{ id: string; title: string; located: boolean }>; markers?: Array<{ id: string; latitude: number; longitude: number }>; fallback: boolean };

export class RendererCatalog {
  render(document: Readonly<TravelDocument>, requested: string): RenderResult {
    const rendererId = requested === "travel.map" || requested === "travel.list" ? requested : "travel.list";
    const items = document.trip.days.flatMap((day) => day.activities.map((activity) => ({ id: activity.id, title: activity.title, located: activity.location?.coordinates !== undefined })));
    if (rendererId === "travel.list") return { rendererId, items, fallback: requested !== "travel.list" };
    const markers = document.trip.days.flatMap((day) => day.activities.flatMap((activity) => activity.location?.coordinates ? [{ id: activity.id, latitude: activity.location.coordinates.latitude, longitude: activity.location.coordinates.longitude }] : []));
    return { rendererId, items, markers, fallback: false };
  }
}
