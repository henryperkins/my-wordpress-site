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

import type { StudioProvider, ProviderError } from "./sdk.mjs";
export type ProviderCase =
	| ProviderError["code"]
	| "success"
	| "no-usage"
	| "invalid-output"
	| "unknown-error"
	| "wrong-profile"
	| "wrong-revision"
	| "retired"
	| "cancelled";
export type ProviderExample = { provider: StudioProvider; calls: unknown[] };
export function runProviderConformance(
	makeCase: (scenario: ProviderCase) => ProviderExample | Promise<ProviderExample>,
): Promise<ProviderCase[]>;
