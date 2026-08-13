import { type ExtensionDefinitionResolver, KernelError } from "#kernel/api";

export class ExtensionDefinitionRegistry {
	private readonly resolvers = new Map<string, ExtensionDefinitionResolver>();

	register(resolver: ExtensionDefinitionResolver): this {
		if (this.resolvers.has(resolver.id)) {
			throw new KernelError("DUPLICATE_EXTENSION", resolver.id);
		}
		this.resolvers.set(resolver.id, resolver);
		return this;
	}

	get(id: string): ExtensionDefinitionResolver {
		const resolver = this.resolvers.get(id);
		if (!resolver) throw new KernelError("EXTENSION_NOT_FOUND", id);
		return resolver;
	}
}
