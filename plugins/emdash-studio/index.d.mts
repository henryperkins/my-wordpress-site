import type { PluginDescriptor, PluginRoute, ResolvedPlugin, RouteContext } from "emdash";
import { PluginRouteError } from "emdash";
import type { z } from "zod";

type Awaitable<T> = T | Promise<T>;
type Permission = NonNullable<PluginRoute["permission"]>;
type Theme = {
	canvas: string;
	surface: string;
	sunken: string;
	border: string;
	ink: string;
	muted: string;
	link: string;
	type: "site" | "editorial" | "reader" | "classic" | "modern" | "system";
	typeScale: "compact" | "regular" | "large";
	headingWeight: "regular" | "refined" | "strong";
	radius: "sharp" | "subtle" | "rounded" | "soft";
	space: "compact" | "regular" | "generous";
	action?: string;
	actionInk?: string;
	nightCanvas?: string;
	nightSurface?: string;
	nightInk?: string;
	nightLink?: string;
};
type ThemeTokenSlot =
	| "canvas"
	| "surface"
	| "sunken"
	| "border"
	| "borderSubtle"
	| "ink"
	| "muted"
	| "link"
	| "display"
	| "body"
	| "fsBody"
	| "lhBody"
	| "fsHero"
	| "fsPageTitle"
	| "fsSectionTitle"
	| "fwBold"
	| "fwExtrabold"
	| "lsHeading"
	| "radiusSm"
	| "radiusMd"
	| "radiusLg"
	| "radiusXl"
	| "radius2xl"
	| "desktop"
	| "mobile"
	| "action"
	| "actionHover"
	| "actionInk"
	| "nightCanvas"
	| "nightSurface"
	| "nightSunken"
	| "nightBorder"
	| "nightBorderSubtle"
	| "nightInk"
	| "nightMuted"
	| "nightLink";
export interface ThemePolicy {
	allowActions?: boolean;
	allowNight?: boolean;
	nightSelector?: string;
}
export interface PreviewPage {
	path: string;
	label: string;
}
export interface StudioOptions {
	adminEntry?: string;
	model?: string;
	voice?: string;
	collection?: string;
	titleField?: string;
	excerptField?: string | null;
	bodyField?: string;
	baseTheme?: Partial<Theme>;
	tokens?: Partial<Record<ThemeTokenSlot, string[]>>;
	themePolicy?: ThemePolicy;
	previewPages?: PreviewPage[];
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
export interface SiteIntelligenceScopeOptions {
	collection?: string;
	locale?: string;
	titleField?: string;
	summaryField?: string | null;
	keywordsField?: string | null;
	titleLabel?: string;
	summaryLabel?: string;
	keywordsLabel?: string;
	keywordsDetailLabel?: string;
	description?: string;
	noun?: string;
	excludes?: string;
	compareWith?: string;
	exampleCount?: number;
}
export interface SiteIntelligencePassage {
	location: string;
	field?: string;
	text: string;
}
export interface SiteIntelligenceLink {
	href: string;
	location: string;
	field?: string;
}
export interface SiteIntelligenceReadResult {
	excluded?: boolean;
	passages?: SiteIntelligencePassage[];
	links?: SiteIntelligenceLink[];
	skipped?: boolean;
	skippedDetails?: string[];
}
export interface SiteIntelligenceRawEntry {
	id: string;
	collection?: string;
	slug?: string | null;
	label?: string;
	version?: string;
	fields: Record<string, unknown>;
}
export interface SiteIntelligenceReferenceRule {
	id?: string;
	label?: string;
	kind?: string;
	approved?: string;
	detect?: string[];
	requires?: string[];
	contradictions?: string[];
	note?: string;
}
export interface SiteIntelligenceReference {
	label?: string;
	version?: string;
	approvedText?: string;
	rules?: SiteIntelligenceReferenceRule[];
	prohibited?: Array<{
		id?: string;
		label?: string;
		patterns?: string[];
		note?: string;
	}>;
}
export interface SiteIntelligenceLinkCollection {
	collection: string;
	noun?: string;
	label?: string;
	readEntry(
		fields: Record<string, unknown>,
		meta: { id: string; slug: string | null; collection?: string },
	): SiteIntelligenceReadResult;
	paths?(meta: { collection?: string | null; id?: string; slug?: string | null }):
		| string
		| { path: string; aliases?: string[] };
}
export interface StudioSiteIntelligenceLinks {
	description?: string;
	noun?: string;
	excludes?: string;
	exampleLabel?: string;
	collections: SiteIntelligenceLinkCollection[];
	example?(): Awaitable<SiteIntelligenceRawEntry[]>;
}
export interface SiteIntelligenceConnectionContext {
	site?: string;
}
/** A host reader and optional user-bound read connection for Site intelligence. */
export interface StudioSiteIntelligence {
	scope?: SiteIntelligenceScopeOptions;
	exampleLabel?: string;
	liveLabel?: string;
	liveTimeoutMs?: number;
	example?(): Awaitable<SiteIntelligenceRawEntry[]>;
	readEntry(
		fields: Record<string, unknown>,
		meta: { id: string; slug: string | null },
	): SiteIntelligenceReadResult;
	links?: StudioSiteIntelligenceLinks;
	reference?: SiteIntelligenceReference;
	liveAvailable?(userId: string, context?: SiteIntelligenceConnectionContext): Awaitable<boolean>;
	connect?(userId: string, context?: SiteIntelligenceConnectionContext): Awaitable<{
		userId: string;
		client: {
			listTools(params?: { cursor?: string }): Promise<{ tools: unknown[]; nextCursor?: string }>;
			callTool(params: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
			close(): Promise<void>;
		};
	} | null>;
}

export function createPlugin(
	options?: StudioOptions,
	services?: {
		sdk?: import("./platform.mjs").StudioServices;
		assistant?: StudioAssistant;
		siteIntelligence?: StudioSiteIntelligence;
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
