import type { PluginDescriptor, PluginRoute, ResolvedPlugin, RouteContext } from "emdash";
import { PluginRouteError } from "emdash";
import type { z } from "zod";

type Awaitable<T> = T | Promise<T>;
type Permission = NonNullable<PluginRoute["permission"]>;
type Theme = {
	canvas: string;
	ink: string;
	link: string;
	type: "site" | "editorial" | "reader" | "system";
	space: "compact" | "regular" | "generous";
};
export interface StudioOptions {
	adminEntry?: string;
	model?: string;
	voice?: string;
	collection?: string;
	titleField?: string;
	excerptField?: string | null;
	bodyField?: string;
	baseTheme?: Theme;
	tokens?: Partial<Record<"canvas" | "ink" | "link" | "display" | "body" | "desktop" | "mobile", string[]>>;
}

interface AbilityInfo {
	name: string;
	label: string;
	category: string;
	description: string;
	permission: Permission;
	annotations: { readonly: boolean; destructive: boolean; idempotent: boolean };
	route: string;
	method: "POST";
	tool: string | null;
	input_schema: Record<string, unknown>;
	output_schema: Record<string, unknown>;
}
interface AbilityRegistry {
	registerCategory(category: { slug: string; label: string; description: string }): void;
	registerAbility<I, O>(
		definition: Pick<AbilityInfo, "name" | "label" | "category" | "description" | "permission"> & {
			input: z.ZodType<I>;
			output: z.ZodType<O>;
			annotations?: Partial<AbilityInfo["annotations"]>;
			mcp?: boolean;
			canExecute?(ctx: RouteContext, input: I): Awaitable<boolean>;
			execute(ctx: RouteContext, input: I): Awaitable<O>;
		},
	): void;
	get(name: string): AbilityInfo | undefined;
	list(category?: string): AbilityInfo[];
	unregister(name: string): boolean;
	execute(
		name: string,
		ctx: RouteContext,
		input: unknown,
		authorize: (permission: Permission, ctx: RouteContext) => Awaitable<boolean>,
	): Promise<unknown>;
	compile(): Pick<ResolvedPlugin, "routes" | "mcp">;
}

export class AbilityError extends PluginRouteError {
	constructor(message: string, status?: number);
}
export function createAbilityRegistry(): AbilityRegistry;
export function modelStudio(options?: StudioOptions): PluginDescriptor<StudioOptions>;
export type MediaContext = { site: string; userId: string; source: "example"; now: number };
export type MediaTarget =
	| { kind: "item"; id: string }
	| { kind: "page"; page: number; cursor: string; seen?: string[] };
export interface ExampleMedia {
	issue(context: MediaContext, target: MediaTarget): Promise<string>;
	resolve(context: MediaContext, ref: string, kind: MediaTarget["kind"]): Promise<MediaTarget | null>;
}
/** Each connection belongs to one verified caller and closes at the end of the turn. */
export interface StudioAssistant {
	source: "example" | "site";
	media?: () => Promise<ExampleMedia>;
	mediaTimeoutMs?: number;
	connect(userId: string): Awaitable<{
		userId: string;
		client: {
			listTools(params?: { cursor?: string }): Promise<{ tools: unknown[]; nextCursor?: string }>;
			callTool(
				params:
					| { name: "schema_get_collection"; arguments: { slug: string } }
					| { name: "media_list"; arguments: { mimeType: "image/"; limit: 12; cursor?: string } }
					| { name: "media_get"; arguments: { id: string } },
			): Promise<unknown>;
			close(): Promise<void>;
		};
	} | null>;
}
export function createPlugin(
	options?: StudioOptions,
	services?: {
		assistant?: StudioAssistant;
		getAI?(): Awaitable<
			| {
					source?: "rest" | "binding";
					models?(params: { page: number; per_page: number }): Promise<unknown[]>;
					schema?(name: string): Promise<unknown>;
					run(model: string, input: unknown, options?: { signal: AbortSignal; returnRawResponse?: boolean }): Promise<unknown>;
			  }
			| null
			| undefined
		>;
		purge?(): Awaitable<void>;
		registerAbilities?(registry: AbilityRegistry): void;
	},
): ResolvedPlugin;
export default createPlugin;
