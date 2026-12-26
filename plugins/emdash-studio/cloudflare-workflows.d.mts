import type { OptionsRepository } from "emdash";
import type { Actor, ConnectionStatus } from "./sdk.mjs";
import type { StudioServices } from "./platform.mjs";
import type { DurableRunner, DurableAdapter, RunStore, RunRef } from "./workflows.mjs";

export interface WorkflowHost {
	site: string;
	environment: string;
	origin: string;
	alias: string;
	deployment: string;
	runnerId: string;
	storageId: string;
	connectionRevision: string;
	storageNotice: string;
	maintenance: boolean;
	/** For the full editing plugin only. Must match its configured default model. */
	fullPluginModel?: string;
	resolveOwner(id: string): Promise<{ user: Actor & { disabled?: boolean }; settings: unknown }>;
	reconcileGrant?(grantKey: string): Promise<boolean>;
	inspectWorkflows?(): { status: ConnectionStatus };
	noRetries?: true;
	unattended?: {
		revision: string;
		grants: readonly {
			workflow: string;
			version: string;
			modelId: string;
			serviceId: "workers-ai";
			steps: readonly { id: string; ability: string; contractVersion: number; maxOutputTokens: number }[];
			budget: { maxCalls: number; maxRequestedOutputTokens: number };
		}[];
	};
}
interface Instance {
	status(): Promise<{ status: string }>;
	sendEvent(event: { type: string; payload: Record<string, never> }): Promise<unknown>;
	terminate(): Promise<unknown>;
}
interface Binding {
	create(options: { id: string; params: RunRef }): Promise<unknown>;
	get(id: string): Promise<Instance>;
}
interface DB {
	prepare(sql: string): unknown;
}
export interface WorkflowEnvironment {
	STUDIO_RUNS: DB;
	STUDIO_WORKFLOWS: Binding;
}
type Config = { env: WorkflowEnvironment; host: WorkflowHost };
type Setup = Config & { catalog: StudioServices };
export function createEmDashWorkflowAccess(
	db:
		| ConstructorParameters<typeof OptionsRepository>[0]
		| (() => ConstructorParameters<typeof OptionsRepository>[0]),
): WorkflowHost["resolveOwner"];
export function createRunStore(
	db: DB,
	host: WorkflowHost,
): RunStore & {
	provision(): Promise<boolean>;
	control(): Promise<{
		revision: number;
		generation: string | null;
		heartbeat: number | null;
		testedAt: number | null;
	} | null>;
};
export function inspectWorkflows(config: Setup): {
	status: ConnectionStatus;
	services: { id: string; status: ConnectionStatus }[];
};
export function createWorkflowBinding(binding: Binding): DurableRunner;
export function createCloudflareRunner(
	config: Config,
): DurableAdapter & { inspectWorkflows(catalog: StudioServices): ReturnType<typeof inspectWorkflows> };
export function runStudioWorkflow(
	options: Setup & {
		event: { instanceId: string; payload: RunRef; workflowName?: string };
		step: { do: Function; waitForEvent: Function };
	},
): Promise<{ state: string }>;
export function maintainStudioRuns(
	options: Config & { catalog?: StudioServices; scheduledTime?: number },
): Promise<{ status: string; removed?: number; recovered?: number; backlog?: boolean }>;
