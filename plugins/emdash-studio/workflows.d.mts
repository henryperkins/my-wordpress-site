import type { z } from "zod";
import type { AbilityDefinition, Extension, Actor, Usage } from "./sdk.mjs";

export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
type Fields = z.ZodObject;
type Header<I extends Fields, O extends Fields> = {
	name: string;
	version: string;
	label: string;
	description: string;
	input: I;
	output: O;
	examples?: readonly { id: string; label: string; input: z.input<I> }[];
};
declare const workflow: unique symbol;
export type WorkflowDefinition<I extends Fields = Fields, O extends Fields = Fields> = Readonly<
	Header<I, O>
> & { readonly [workflow]: true };
export type WorkflowInput<W extends WorkflowDefinition> = z.input<W["input"]>;
export type WorkflowOutput<W extends WorkflowDefinition> = z.output<W["output"]>;
type Context<I, S> = DeepReadonly<{ input: I; steps: S }>;
type Maybe<T> = { status: "done"; value: T } | { status: "skipped" };
type Mapper<I, S, A extends AbilityDefinition> = {
	map: (ctx: Context<I, S>) => DeepReadonly<z.input<A["input"]>>;
	fixture?: A["kind"] extends "model" ? string : never;
};
type NewKey<K, S> = string extends K ? never : K extends keyof S ? never : K;
interface Builder<I extends Fields, O extends Fields, S> {
	step<const K extends string, A extends AbilityDefinition>(
		id: NewKey<K, S>,
		ability: A,
		options: Mapper<z.output<I>, S, A>,
	): Builder<I, O, S & Record<K, z.output<A["output"]>>>;
	when<const K extends string, A extends AbilityDefinition>(
		id: NewKey<K, S>,
		ability: A,
		options: Mapper<z.output<I>, S, A> & { if: (ctx: Context<z.output<I>, S>) => boolean },
	): Builder<I, O, S & Record<K, Maybe<z.output<A["output"]>>>>;
	finish(fn: (ctx: Context<z.output<I>, S>) => DeepReadonly<z.input<O>>): WorkflowDefinition<I, O>;
}
export function defineWorkflow<I extends Fields, O extends Fields>(header: Header<I, O>): Builder<I, O, {}>;

export interface WorkflowOptions {
	definitions: readonly WorkflowDefinition[];
	pure?: readonly Extract<AbilityDefinition, { kind: "local" }>[];
	models?: readonly Extract<AbilityDefinition, { kind: "model" }>[];
}
export type WorkflowCatalog = { extensions?: readonly Extension[]; workflows?: WorkflowOptions };
export type ManifestStep = {
	id: string;
	label: string;
	conditional: boolean;
	ability: string;
	kind: "local" | "model";
	extension: string;
	extensionVersion: string;
	contractVersion: number;
	permission: string;
	fixture: { id: string; label: string } | null;
	input_schema: Record<string, unknown>;
	output_schema: Record<string, unknown>;
};
export type WorkflowManifest = {
	name: string;
	label: string;
	description: string;
	version: string;
	namespace: string;
	workflowProtocol: 1;
	examples: readonly { id: string; label: string }[];
	maxCalls: number;
	missingFixtures: readonly string[];
	steps: readonly ManifestStep[];
	input_schema: Record<string, unknown>;
	output_schema: Record<string, unknown>;
};
export type WorkflowPlan = Readonly<{
	name: string;
	version: string;
	manifest: WorkflowManifest;
	steps: readonly { id: string; info: ManifestStep }[];
}>;
export function compileWorkflows(catalog: WorkflowCatalog): ReadonlyMap<string, WorkflowPlan>;
export type WorkflowMode = "local" | "mock" | "reviewed" | "unattended";
export type PreviewOptions = {
	mode?: "local" | "mock";
	signal?: AbortSignal;
	actor?: Actor;
	now?: () => number;
	authorize?: (ability: AbilityDefinition, input: unknown) => void | Promise<void>;
};
export type WorkflowFailure = { code: string; path: (string | number)[] };
export type JournalEntry = {
	id: string;
	status: "passed" | "fixture" | "skipped" | "prepared" | "failed";
	input?: unknown;
	output?: unknown;
	fixture?: { id: string; label: string; ability: string };
	attempts?: number;
	elapsed?: number;
	usage?: Usage;
	error?: WorkflowFailure;
};
export type WorkflowTrace<T = unknown> = {
	mode: "local" | "mock";
	steps: JournalEntry[];
	elapsed: number;
	attempts: 0;
} & (
	| { ok: true; state: "succeeded"; input: unknown; result: T }
	| { ok: false; state: "failed"; error: WorkflowFailure }
);
export function runWorkflow(
	plan: WorkflowPlan,
	input: unknown,
	options?: PreviewOptions,
): Promise<WorkflowTrace>;
export function evaluateBoundary(
	plan: WorkflowPlan,
	snapshot: { input: unknown; steps: readonly JournalEntry[] },
	options?: Omit<PreviewOptions, "mode"> & { mode?: WorkflowMode; recheck?: boolean },
): Promise<JournalEntry | { status: "succeeded"; result: unknown; elapsed: number }>;
export const workflowLimits: Readonly<{
	input: 81920;
	wrapper: 16384;
	envelope: 98304;
	output: 65536;
	retained: 524288;
}>;

export interface DurableAdapter {
	handle(
		action: string,
		ctx: unknown,
		body: Record<string, unknown>,
		plans: ReadonlyMap<string, WorkflowPlan>,
		services: unknown,
	): Promise<Record<string, unknown>>;
}
export type WorkflowEventHandler = (
	event: Readonly<{
		runId: string;
		name: string;
		version: string;
		mode: WorkflowMode;
		state: string;
		stepId?: string;
		invocationId?: string;
		code?: string;
		reservedCalls: number;
		reservedTokens: number;
		usage?: Usage;
	}>,
) => void | Promise<void>;
