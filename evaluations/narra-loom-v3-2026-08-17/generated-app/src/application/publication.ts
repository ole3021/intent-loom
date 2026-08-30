import type { Locale, TravelDocument } from "../domain/travel.ts";
import { validateTravelDocument } from "../domain/travel.ts";
import { RendererCatalog } from "./render.ts";

export interface PublicationRecord {
  id: string;
  slug: string;
  idempotencyKey: string;
  requestDigest: string;
  document: Readonly<TravelDocument>;
  rendererId: "travel.list" | "travel.map";
  deletionDigest: string;
  createdAt: string;
  deletedAt?: string;
}
export interface PublicationStore {
  registerAttempt(key: string, max: number): Promise<boolean>;
  byKey(key: string): Promise<PublicationRecord | null>;
  bySlug(slug: string): Promise<PublicationRecord | null>;
  create(record: PublicationRecord): Promise<void>;
  delete(slug: string, deletionDigest: string, at: string): Promise<boolean>;
}
export interface PublishInput { document: unknown; rendererId: string; idempotencyKey: string; confirmed: boolean; }
export interface PublishReceipt { publicationId: string; slug: string; url: string; deleteToken?: string; rendererId: string; replayed: boolean; createdAt: string; }

export class PublicationService {
  constructor(private readonly store: PublicationStore, private readonly renderers: RendererCatalog, private readonly publicBaseUrl = "https://example.invalid", private readonly issuerSecret = "local-evaluation-secret") {}
  async publish(input: PublishInput): Promise<PublishReceipt> {
    if (!input.confirmed) throw new Error("PUBLICATION_NOT_CONFIRMED");
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(input.idempotencyKey)) throw new Error("IDEMPOTENCY_KEY_INVALID");
    const validation = validateTravelDocument(input.document);
    if (!validation.valid) throw new Error("TRAVEL_SCHEMA_INVALID");
    const rendered = this.renderers.render(validation.value, input.rendererId);
    const requestDigest = await digest(canonical({ document: validation.value, rendererId: rendered.rendererId }));
    const existing = await this.store.byKey(input.idempotencyKey);
    if (existing) {
      if (existing.requestDigest !== requestDigest) throw new Error("IDEMPOTENCY_CONFLICT");
      return this.receipt(existing, true);
    }
    if (!(await this.store.registerAttempt(input.idempotencyKey, 7))) throw new Error("PUBLICATION_ATTEMPTS_EXHAUSTED");
    const publicationId = crypto.randomUUID();
    const slug = publicationId.replaceAll("-", "").slice(0, 16);
    const deleteToken = await this.issue(publicationId, input.idempotencyKey);
    const createdAt = new Date().toISOString();
    const record: PublicationRecord = { id: publicationId, slug, idempotencyKey: input.idempotencyKey, requestDigest, document: validation.value, rendererId: rendered.rendererId, deletionDigest: await digest(deleteToken), createdAt };
    await this.store.create(record);
    return this.receipt(record, false);
  }
  async get(slug: string, requestedLocale: Locale): Promise<{ record: PublicationRecord; requestedLocale: Locale; resolvedLocale: Locale; fallback: boolean }> {
    const record = await this.store.bySlug(slug);
    if (!record || record.deletedAt) throw new Error("PUBLICATION_NOT_FOUND");
    return { record: structuredClone(record), requestedLocale, resolvedLocale: record.document.locale, fallback: requestedLocale !== record.document.locale };
  }
  async delete(slug: string, deleteToken: string): Promise<boolean> { return this.store.delete(slug, await digest(deleteToken), new Date().toISOString()); }
  private async receipt(record: PublicationRecord, replayed: boolean): Promise<PublishReceipt> { return { publicationId: record.id, slug: record.slug, url: new URL(`/p/${record.slug}`, this.publicBaseUrl).toString(), deleteToken: await this.issue(record.id, record.idempotencyKey), rendererId: record.rendererId, replayed, createdAt: record.createdAt }; }
  private async issue(id: string, key: string): Promise<string> { return digest(`${this.issuerSecret}:${id}:${key}`); }
}

export class InMemoryPublicationStore implements PublicationStore {
  private readonly records = new Map<string, PublicationRecord>();
  private readonly keys = new Map<string, string>();
  private readonly attempts = new Map<string, number>();
  async registerAttempt(key: string, max: number): Promise<boolean> { const next = (this.attempts.get(key) ?? 0) + 1; this.attempts.set(key, next); return next <= max; }
  async byKey(key: string): Promise<PublicationRecord | null> { const id = this.keys.get(key); return id ? clone(this.records.get(id)) : null; }
  async bySlug(slug: string): Promise<PublicationRecord | null> { return clone([...this.records.values()].find((record) => record.slug === slug)); }
  async create(record: PublicationRecord): Promise<void> { if (this.keys.has(record.idempotencyKey)) throw new Error("IDEMPOTENCY_CONFLICT"); this.records.set(record.id, structuredClone(record)); this.keys.set(record.idempotencyKey, record.id); }
  async delete(slug: string, deletionDigest: string, at: string): Promise<boolean> { const record = [...this.records.values()].find((item) => item.slug === slug); if (!record || record.deletedAt || !constantTimeEqual(record.deletionDigest, deletionDigest)) return false; record.deletedAt = at; return true; }
}
function clone(record: PublicationRecord | undefined): PublicationRecord | null { return record ? structuredClone(record) : null; }
function canonical(value: unknown): string { if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`; if (value !== null && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`; return JSON.stringify(value); }
async function digest(value: string): Promise<string> { const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
function constantTimeEqual(left: string, right: string): boolean { let different = left.length ^ right.length; const length = Math.max(left.length, right.length); for (let index = 0; index < length; index += 1) different |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0); return different === 0; }
