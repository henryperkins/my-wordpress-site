import type { Permission } from "@emdash-cms/auth";
import type { z } from "zod";

export type Actor = { id: string; role: number };
type Awaitable<T> = T | Promise<T>;
type Guard<I extends z.ZodObject> = { input: z.output<I>; actor: Actor };

interface BaseDefinition<I extends z.ZodObject, O extends z.ZodObject> {
	/** Your extension's id, a slash, then its own name, such as "events/shorten-title". */
	name: string;
	/** A whole number, starting at 1. Raise it when the input or output changes. */
	contractVersion: number;
	/** The name people see. */
	label: string;
	/** One line that says what it does for them. */
	description: string;
	/** "plugins:read" is for editors and administrators, "plugins:manage" for administrators only. */
	permission: Permission;
	/** A strict object. Each field becomes a box in the form, labeled with its `.meta({ title })`. */
	input: I;
	/** A strict object. People get it as text they can read and copy. */
	output: O;
	/** Offers it to AI assistants over MCP. Off by default. */
	mcp?: boolean;
	playground?: {
		/** Gives it a page in Tools and the Playground, and lets other plugins review a call before it's sent. */
		enabled: boolean;
		/** Saved answers people can see without running anything. Mock and test runs use them too. */
		examples?: readonly { id: string; label: string; input: z.input<I>; output: z.input<O> }[];
	};
	/** Return false to refuse this person, or this input. */
	canExecute?(args: Guard<I>): Awaitable<boolean>;
}
type Local<I extends z.ZodObject, O extends z.ZodObject> = BaseDefinition<I, O> & {
	/** Your code. It runs on the site's server. */
	execute(args: Guard<I> & { signal: AbortSignal }): Awaitable<z.input<O>>;
	model?: never;
	instructions?: never;
};
type Model<I extends z.ZodObject, O extends z.ZodObject> = BaseDefinition<I, O> & {
	/** The one model an administrator approved for the whole site. */
	model: "default";
	permission: "plugins:manage";
	/** What the AI is told to do with the input. */
	instructions: string;
	execute?: never;
};
export type AbilityDefinition<I extends z.ZodObject = z.ZodObject, O extends z.ZodObject = z.ZodObject> =
	(Local<I, O> & { kind: "local" }) | (Model<I, O> & { kind: "model" });

export interface Extension {
	/** Lowercase letters, digits and hyphens. Every ability's name starts with it. */
	id: string;
	/** The name people see above its tools. */
	name: string;
	/** Such as "1.0.0". */
	version: string;
	abilities: readonly AbilityDefinition[];
}
export interface AbilityInfo {
	name: string;
	label: string;
	description: string;
	kind: "local" | "model";
	permission: Permission;
	category: string;
	extension: string;
	extensionName: string;
	extensionVersion: string;
	contractVersion: number;
	protocolVersion: 1;
	playground: boolean;
	tool: string | null;
	route: string;
	method: "POST";
	input_schema: Record<string, unknown>;
	output_schema: Record<string, unknown>;
	annotations: { readonly: boolean; destructive: boolean; idempotent: boolean };
}

export function defineAbility<I extends z.ZodObject, O extends z.ZodObject>(
	definition: Local<I, O>,
): Local<I, O> & { kind: "local" };
export function defineModelAbility<I extends z.ZodObject, O extends z.ZodObject>(
	definition: Model<I, O>,
): Model<I, O> & { kind: "model" };
export function defineExtension<const E extends Extension>(definition: E): E;
export class StudioError extends Error {
	constructor(code: string, message: string, status?: number, details?: Record<string, unknown>);
	code: string;
	status: number;
	details?: Record<string, unknown>;
}

export type JsonValue =
	null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
export type ExecutionProfile = Readonly<Record<string, JsonValue>>;

export type Options = Readonly<Record<string, string | number | boolean>>;
export type ServiceIdentity = {
	id: string;
	name: string;
	configRevision: string;
	processingNotice: string;
	transport: string;
	destinationId: string;
	adapterVersion: string;
	effectiveOptions: Options;
};
export type ModelInfo = {
	id: string;
	label: string;
	status: "available" | "unavailable" | "retired";
	structuredOutput: "json-schema" | "none";
	maxOutputTokens?: number;
	reasoning?: readonly string[];
	tuning: Options;
	executionProfile: ExecutionProfile;
	retiresAt?: number;
};
export type ModelCatalog = {
	models: readonly ModelInfo[];
	completeness: "complete" | "partial" | "stale";
};
export type Usage = { inputTokens?: number; outputTokens?: number };
export type RequestContext = { signal: AbortSignal; runId: string; ability: string; extensionVersion?: string };

export interface StudioProvider extends ServiceIdentity {
	listModels(signal: AbortSignal, preferred?: readonly string[]): Promise<ModelCatalog>;
	generateObject(
		request: RequestContext & {
			model: string;
			tuning: Options;
			executionProfile: ExecutionProfile;
			retiresAt?: number;
			instructions: string;
			input: Record<string, unknown>;
			schema: Record<string, unknown>;
		},
	): Promise<{ value: unknown; usage?: Usage }>;
}

export type Conversion = { format: "markdown" | "text" };
export interface StudioConverter extends ServiceIdentity {
	convert(
		request: RequestContext &
			Conversion & {
				html: string;
				selector: "article" | "main" | "auto";
			},
	): Promise<Conversion & { content: string; tokens?: number }>;
}

export type QuotaRequest = Readonly<{
	runId: string;
	actorId: string;
	ability: string;
	signal: AbortSignal;
	surface: "playground" | "http" | "mcp" | "settings";
	operation: "generate" | "convert" | "test";
	serviceId: string;
	destinationId: string;
	model?: string;
}>;
export type QuotaPolicy = (
	request: QuotaRequest,
) => Promise<{ allow: true } | { allow: false; retryAfterSeconds?: number }>;

export type ProviderError =
	| { code: "RATE_LIMITED"; retryAfterSeconds?: number }
	| {
			code:
				| "REFUSED"
				| "TIMEOUT"
				| "ABORTED"
				| "POLICY_DENIED"
				| "PROVIDER_UNAVAILABLE"
				| "UNSUPPORTED"
				| "INCOMPLETE"
				| "INVALID_OUTPUT"
				| "PROVIDER_FAILED"
				| "MODEL_RETIRED";
	  };

export type ConnectionStatus = "detected" | "missing" | "incomplete" | "unknown" | "unsupported";

export interface ConnectionInspection {
	transport: string;
	services: readonly {
		id: string;
		status: ConnectionStatus;
		reason?: string;
	}[];
}
export type InspectConnection = () => ConnectionInspection;

export type RunEvent = {
	runId: string;
	extension: string;
	ability: string;
	version: string;
	mode: "example" | "local" | "mock" | "live" | "test";
	providerId?: string;
	model?: string;
	elapsed: number;
	outcome: "success" | "error";
	code?: string;
	usage?: Usage;
};
