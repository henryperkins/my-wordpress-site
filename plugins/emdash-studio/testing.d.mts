import type { Permission } from "@emdash-cms/auth";
import type { AbilityInfo, Actor, Extension, JsonValue } from "./sdk.mjs";

export type Fixture =
	JsonValue | ((args: { actor: Actor; input: Record<string, unknown>; signal: AbortSignal }) => unknown);
export function createTestStudio(options: {
	extensions: readonly Extension[];
	actor: Actor;
	permissions?: readonly Permission[];
	fixtures?: Record<string, Fixture>;
}): {
	list(): AbilityInfo[];
	run(name: string, value: unknown): Promise<unknown>;
	calls: { name: string; input: unknown }[];
};
