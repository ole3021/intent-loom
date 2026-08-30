import { describe, expect, test } from "bun:test";
import { DeterministicTextConversion, InMemoryPublicationStore, Localizer, MachineFacade, PublicationService, RendererCatalog, TravelConverter, validateTravelDocument } from "../src/index.ts";

const markdown = `# 苏州一日\n## 上午\n- [place] 拙政园 @31.324,120.628\n- [meal] 苏式午餐\n## 下午\n- [experience] 平江路漫步`;

describe("travel content", () => {
  test("converts bounded markdown into a validated immutable document", async () => {
    const result = await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN");
    expect(result.document.trip.days).toHaveLength(2);
    expect(result.document.trip.days.flatMap((day) => day.activities)).toHaveLength(3);
    expect(Object.isFrozen(result.document)).toBeTrue();
  });
  test("rejects duplicate ids, sequence drift, unknown fields and unsupported versions", () => {
    const invalid = {
      protocol: "travel",
      version: "9",
      locale: "en",
      surprise: true,
      trip: {
        id: "x",
        title: "x",
        days: [
          {
            id: "x",
            sequence: 2,
            activities: [
              { id: "x", sequence: 3, kind: "place", title: "x" },
            ],
          },
        ],
      },
    };
    const result = validateTravelDocument(invalid);
    expect(result.valid).toBeFalse();
    if (!result.valid) expect(new Set(result.issues.map((issue) => issue.code))).toEqual(new Set(["TRAVEL_SCHEMA_INVALID", "TRAVEL_VERSION_UNSUPPORTED", "TRAVEL_SEQUENCE_INVALID", "TRAVEL_DUPLICATE_ID"]));
  });
  test("keeps original content when geocoding fails", async () => {
    const converter = new TravelConverter(new DeterministicTextConversion(), { resolve: async () => { throw new Error("offline"); } });
    const result = await converter.execute("# Trip\n- Museum", "en");
    expect(result.document.trip.days[0]?.activities[0]?.location?.name).toBe("Museum");
    expect(result.issues[0]?.code).toBe("TRAVEL_GEOCODING_UNAVAILABLE");
  });
  test("list and map preserve every activity while map only marks known coordinates", async () => {
    const document = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    const catalog = new RendererCatalog();
    expect(catalog.render(document, "travel.list").items).toHaveLength(3);
    const map = catalog.render(document, "travel.map");
    expect(map.items).toHaveLength(3);
    expect(map.markers).toHaveLength(1);
    expect(catalog.render(document, "unknown")).toMatchObject({ rendererId: "travel.list", fallback: true });
  });
});

describe("localization", () => {
  test("translates controlled text while preserving ids, sequence and coordinates", async () => {
    const source = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    const view = await new Localizer({ translate: async (units) => units.map((unit) => ({ id: unit.id, text: `EN ${unit.text}` })) }).localize(source, "en");
    expect(view).toMatchObject({ status: "ready", fallback: false, resolvedLocale: "en" });
    expect(view.document.trip.days.map((day) => day.id)).toEqual(source.trip.days.map((day) => day.id));
    expect(view.document.trip.days[0]?.activities[0]?.location?.coordinates).toEqual(source.trip.days[0]?.activities[0]?.location?.coordinates);
  });
  test("returns source with explicit fallback on provider failure or absence", async () => {
    const source = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    expect(await new Localizer().localize(source, "en")).toMatchObject({ status: "missing", fallback: true, resolvedLocale: "zh-CN" });
    expect(await new Localizer({ translate: async () => { throw new Error("offline"); } }).localize(source, "en")).toMatchObject({ status: "failed", fallback: true });
  });
});

describe("publication and machine boundary", () => {
  test("publishes one immutable record, replays safely and rejects conflicting reuse", async () => {
    const source = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    const service = new PublicationService(new InMemoryPublicationStore(), new RendererCatalog(), "https://share.example");
    const input = { document: source, rendererId: "travel.map", idempotencyKey: "confirm-session-001", confirmed: true };
    const first = await service.publish(input);
    const replay = await service.publish(input);
    expect(replay).toMatchObject({ publicationId: first.publicationId, slug: first.slug, deleteToken: first.deleteToken, replayed: true });
    await expect(service.publish({ ...input, document: { ...source, trip: { ...source.trip, title: "changed" } } })).rejects.toThrow("IDEMPOTENCY_CONFLICT");
  });
  test("requires confirmation and deletes only with the issued credential", async () => {
    const source = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    const service = new PublicationService(new InMemoryPublicationStore(), new RendererCatalog());
    await expect(service.publish({ document: source, rendererId: "travel.list", idempotencyKey: "confirm-session-002", confirmed: false })).rejects.toThrow("PUBLICATION_NOT_CONFIRMED");
    const receipt = await service.publish({ document: source, rendererId: "travel.list", idempotencyKey: "confirm-session-002", confirmed: true });
    expect(await service.delete(receipt.slug, "wrong")).toBeFalse();
    expect(await service.delete(receipt.slug, receipt.deleteToken ?? "")).toBeTrue();
    await expect(service.get(receipt.slug, "en")).rejects.toThrow("PUBLICATION_NOT_FOUND");
  });
  test("discovers the protocol and returns only actual publication receipts", async () => {
    const source = (await new TravelConverter(new DeterministicTextConversion()).execute(markdown, "zh-CN")).document;
    const machine = new MachineFacade(new PublicationService(new InMemoryPublicationStore(), new RendererCatalog()));
    expect(machine.getProtocol()).toMatchObject({ protocol: "travel", operations: ["get_protocol", "publish_artifact"] });
    const receipt = await machine.publishArtifact({ document: source, rendererId: "travel.list", idempotencyKey: "machine-session-001", confirmed: true });
    expect(receipt.publicationId).toBeString();
  });
});
