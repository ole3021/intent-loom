import type { PublicationService, PublishInput } from "../application/publication.ts";

export class MachineFacade {
  constructor(private readonly publications: PublicationService) {}
  getProtocol(): object {
    return {
      protocol: "travel",
      version: "1.0.0",
      carrier: "json",
      operations: ["get_protocol", "publish_artifact"],
      rules: ["validate before publish", "reuse one idempotency key after confirmation", "only a complete receipt means published"],
      renderers: ["travel.list", "travel.map"]
    };
  }
  async publishArtifact(input: PublishInput) { return this.publications.publish(input); }
}
