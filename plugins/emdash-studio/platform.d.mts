import type { WorkflowOptions, DurableAdapter, WorkflowEventHandler } from "./workflows.mjs";
import type { PluginDescriptor, ResolvedPlugin } from "emdash";
import type {
	Extension,
	StudioProvider,
	StudioConverter,
	InspectConnection,
	QuotaPolicy,
	RunEvent,
} from "./sdk.mjs";

export type PlatformOptions = Record<string, never>;
export interface StudioServices {
	extensions?: readonly Extension[];
	workflows?: WorkflowOptions & { durable?: (ctx: unknown) => DurableAdapter };
	onWorkflowEvent?: WorkflowEventHandler;
	provider?: StudioProvider;
	converter?: StudioConverter;
	inspectConnection?: InspectConnection;
	defaultModel?: string;
	allowedModels?: readonly string[];
	quota?: QuotaPolicy;
	onRun?: (event: RunEvent) => void | Promise<void>;
}
export function studioPlatform(options?: { entrypoint?: string }): PluginDescriptor<PlatformOptions>;
export function createStudio(options?: PlatformOptions, services?: StudioServices): ResolvedPlugin;
export { createStudio as createPlugin };
export default createStudio;
