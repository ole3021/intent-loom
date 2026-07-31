import { parse, stringify } from "yaml";

const serializationOptions = {
	aliasDuplicateObjects: false,
	indent: 2,
	lineWidth: 0,
} as const;

export function parseYaml(content: string): unknown {
	return parse(content);
}

export function stringifyYaml(value: unknown): string {
	return stringify(value, serializationOptions);
}
