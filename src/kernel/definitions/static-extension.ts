import {
	type ExtensionDefinitionResolver,
	type ExtensionResourceLoader,
	type FixedExtensionBinding,
	type JsonObject,
	sha256,
} from "#kernel/api";

/** Fixes deterministic executors and all template resources they declare. */
export class StaticExtensionDefinitionResolver
	implements ExtensionDefinitionResolver
{
	constructor(
		readonly id: string,
		readonly version = "1.0.0",
	) {}

	async fix(
		config: JsonObject,
		loader: ExtensionResourceLoader,
	): Promise<FixedExtensionBinding> {
		const references = config.resources;
		if (
			references !== undefined &&
			(!Array.isArray(references) ||
				references.some((reference) => typeof reference !== "string"))
		) {
			throw new Error(`${this.id}.resources must be an array of resource IDs.`);
		}
		const resources = await Promise.all(
			(references ?? []).map(async (reference) => {
				const resource = await loader.load(reference as string);
				return { ...resource, digest: sha256(resource.content) };
			}),
		);
		return { id: this.id, version: this.version, config, resources };
	}
}
