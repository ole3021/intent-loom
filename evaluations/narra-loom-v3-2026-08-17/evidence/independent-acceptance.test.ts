import { describe, expect, test } from "bun:test";
import {
  InMemoryPublicationStore,
  Localizer,
  MachineFacade,
  PublicationService,
  RendererCatalog,
  TravelConverter,
  validateTravelDocument,
  type ConversionPort,
  type GeocodingPort,
  type TravelDocument,
} from "../generated-app/src/index.ts";

const source: TravelDocument = {
  protocol: "travel",
  version: "1.0.0",
  locale: "zh-CN",
  trip: {
    id: "trip-independent",
    title: "独立验收旅行",
    days: [{
      id: "day-1",
      sequence: 1,
      activities: [
        { id: "activity-1", sequence: 1, kind: "place", title: "外滩", location: { name: "外滩", coordinates: { latitude: 31.24, longitude: 121.49, source: { kind: "manual", provider: "oracle" } } } },
        { id: "activity-2", sequence: 2, kind: "meal", title: "午餐", location: { name: "本地餐厅" } },
      ],
    }],
  },
};

function publications() {
  const service = new PublicationService(new InMemoryPublicationStore(), new RendererCatalog(), "https://share.example");
  return { service, machine: new MachineFacade(service) };
}

describe("independent business oracle", () => {
  test("rejects unknown core fields and duplicate identities", () => {
    const unknown = structuredClone(source) as TravelDocument & { injected?: boolean };
    unknown.injected = true;
    expect(validateTravelDocument(unknown).valid).toBe(false);
    const duplicate = structuredClone(source);
    duplicate.trip.days[0]!.activities[1]!.id = "activity-1";
    expect(validateTravelDocument(duplicate).valid).toBe(false);
  });

  test("bounds source size and performs no more than one repair", async () => {
    let repairs = 0;
    const port: ConversionPort = {
      async convert() { return {}; },
      async repair() { repairs += 1; return {}; },
    };
    const converter = new TravelConverter(port, undefined, 8);
    await expect(converter.execute("012345678", "en")).rejects.toThrow("REQUEST_TOO_LARGE");
    await expect(converter.execute("short", "en")).rejects.toThrow("TRAVEL_CONVERSION_INVALID");
    expect(repairs).toBe(1);
  });

  test("bounds geocoding and preserves content when enhancement fails", async () => {
    const many = structuredClone(source);
    many.trip.days[0]!.activities = Array.from({ length: 20 }, (_, index) => ({
      id: `activity-${index}`,
      sequence: index + 1,
      kind: "place" as const,
      title: `Place ${index}`,
      location: { name: `Place ${index}` },
    }));
    const conversion: ConversionPort = { async convert() { return many; }, async repair() { throw new Error("unexpected repair"); } };
    let lookups = 0;
    const geocoding: GeocodingPort = { async resolve() { lookups += 1; throw new Error("provider unavailable"); } };
    const result = await new TravelConverter(conversion, geocoding, 1024, 5).execute("bounded", "zh-CN");
    expect(lookups).toBe(5);
    expect(result.document.trip.days[0]!.activities).toHaveLength(20);
    expect(result.issues).toHaveLength(5);
  });

  test("keeps every activity in list/map and falls back deterministically", () => {
    const catalog = new RendererCatalog();
    expect(catalog.render(source, "travel.map").items).toHaveLength(2);
    expect(catalog.render(source, "travel.map").markers).toHaveLength(1);
    const fallback = catalog.render(source, "unknown.renderer");
    expect(fallback.rendererId).toBe("travel.list");
    expect(fallback.fallback).toBe(true);
  });

  test("translation failure is explicit and returns intact source content", async () => {
    const view = await new Localizer({ async translate() { throw new Error("timeout"); } }).localize(source, "en");
    expect(view.status).toBe("failed");
    expect(view.fallback).toBe(true);
    expect(view.document).toEqual(source);
  });

  test("publication is immutable and response-loss replay is stable", async () => {
    const { service } = publications();
    const input = { document: source, rendererId: "travel.map", idempotencyKey: "oracle-replay-001", confirmed: true };
    const first = await service.publish(input);
    source.trip.title = "caller mutation after publish";
    const replay = await service.publish({ ...input, document: { ...source, trip: { ...source.trip, title: "独立验收旅行" } } });
    expect(replay.publicationId).toBe(first.publicationId);
    expect(replay.deleteToken).toBe(first.deleteToken);
    expect(replay.replayed).toBe(true);
    expect((await service.get(first.slug, "en")).record.document.trip.title).toBe("独立验收旅行");
  });

  test("conflicting idempotency reuse and unauthorized deletion fail safely", async () => {
    const { service } = publications();
    const first = await service.publish({ document: source, rendererId: "travel.list", idempotencyKey: "oracle-conflict-001", confirmed: true });
    await expect(service.publish({ document: { ...source, trip: { ...source.trip, title: "different" } }, rendererId: "travel.list", idempotencyKey: "oracle-conflict-001", confirmed: true })).rejects.toThrow("IDEMPOTENCY_CONFLICT");
    expect(await service.delete(first.slug, "wrong-credential")).toBe(false);
    expect(await service.delete(first.slug, first.deleteToken!)).toBe(true);
    await expect(service.get(first.slug, "zh-CN")).rejects.toThrow("PUBLICATION_NOT_FOUND");
  });

  test("machine discovery is exact and approval is not a publication receipt", async () => {
    const { machine } = publications();
    expect(machine.getProtocol()).toMatchObject({ operations: ["get_protocol", "publish_artifact"] });
    await expect(machine.publishArtifact({ document: source, rendererId: "travel.list", idempotencyKey: "oracle-machine-001", confirmed: false })).rejects.toThrow("PUBLICATION_NOT_CONFIRMED");
    const receipt = await machine.publishArtifact({ document: source, rendererId: "travel.list", idempotencyKey: "oracle-machine-001", confirmed: true });
    expect(receipt.url).toContain(`/p/${receipt.slug}`);
  });
});
