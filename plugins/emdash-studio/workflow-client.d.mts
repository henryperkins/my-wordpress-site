import type {
	WorkflowDefinition,
	WorkflowInput,
	WorkflowOutput,
	WorkflowTrace,
	WorkflowManifest,
	WorkflowMode,
	JournalEntry,
	DeepReadonly,
} from "./workflows.mjs";
import type { Usage } from "./sdk.mjs";

export type Budget = { maxCalls: number; maxRequestedOutputTokens: number };
type Identity = { name: string; version: string; workflowProtocol: 1 };
export type Draft<W extends WorkflowDefinition> = { input: WorkflowInput<W> } & (
	{ mode: Exclude<WorkflowMode, "unattended">; budget?: never } | { mode: "unattended"; budget: Budget }
);
export type RunState =
	| "starting"
	| "running"
	| "waiting_review"
	| "ready_to_send"
	| "dispatching"
	| "succeeded"
	| "failed"
	| "canceled"
	| "expired"
	| "outcome_unknown";
export type Summary = Identity & {
	runId: string;
	state: RunState;
	revision: number;
	mode: WorkflowMode;
	stepId?: string | null;
	cursor: number;
	created: number;
	updated: number;
	expires: number;
	maxCalls: number;
	maxTokens: number;
	reservedCalls: number;
	reservedTokens: number;
	attempts: number;
	code?: string | null;
	usage: Usage & { partial?: boolean };
	/** The runner isn't available, so the run's content can't be read now. Hide what you already show. */
	redacted?: boolean;
};
export type Detail<W extends WorkflowDefinition> = Omit<Summary, "redacted"> &
	(
		| { redacted: true }
		| {
				redacted: false;
				input: WorkflowInput<W>;
				steps: JournalEntry[];
				prepared?: JournalEntry & { status: "prepared"; input: unknown; at: number; limit: number | null };
				result?: WorkflowOutput<W>;
		  }
	);
type Processing = {
	model: string;
	provider: string;
	transport: string;
	gateway: string | null;
	processingNotice: string;
};
type Disclosure = {
	stepId: string;
	ability: string;
	instructions: string;
	schema: Record<string, unknown>;
	limit?: number;
};
export type StartReview<W extends WorkflowDefinition> = DeepReadonly<
	Identity &
		Draft<W> & {
			quota: boolean;
			issued: number;
			requestId: string;
			admissionId: string;
			expires: number;
			storageNotice: string;
			target: Processing | null;
			calls: Disclosure[];
		}
>;
export type StepReview = DeepReadonly<
	Identity &
		Processing &
		Disclosure & {
			quota: boolean;
			runId: string;
			revision: number;
			reviewKey: string;
			reviewedAt: number;
			input: unknown;
		}
>;
export interface WorkflowClient<W extends WorkflowDefinition> {
	invalidate(): void;
	describe(
		signal?: AbortSignal,
	): Promise<
		WorkflowManifest & { examples: readonly { id: string; label: string; input: WorkflowInput<W> }[] }
	>;
	preview(
		input: WorkflowInput<W>,
		options?: { mode?: "local" | "mock"; signal?: AbortSignal },
	): Promise<WorkflowTrace<WorkflowOutput<W>>>;
	reviewStart(draft: Draft<W>, requestId: string): Promise<StartReview<W>>;
	start(review: StartReview<W>, currentDraft: Draft<W>): Promise<Summary>;
	recoverStart(currentDraft: Draft<W>): Promise<Summary>;
	list(cursor?: string, signal?: AbortSignal): Promise<{ items: Summary[]; cursor: string | null }>;
	status(runId: string, signal?: AbortSignal): Promise<Summary>;
	detail(runId: string, signal?: AbortSignal): Promise<Detail<W>>;
	review(runId: string, stepId: string, revision: number): Promise<StepReview>;
	confirm(review: StepReview, currentInput: unknown): Promise<Summary>;
	cancel(runId: string, revision: number): Promise<Summary>;
	sync(runId: string): Promise<Summary>;
	delete(runId: string, revision: number): Promise<Summary & { deleted: true }>;
}
export function bindWorkflow<W extends WorkflowDefinition>(
	name: string,
	identity: Omit<Identity, "name">,
): WorkflowClient<W>;
export function workflowRequest(
	action: "catalog",
	body?: undefined,
	signal?: AbortSignal,
): Promise<{ items: WorkflowManifest[] }>;
export function workflowRequest(
	action: "connection" | "test" | "activate" | "disable" | "disconnect" | "list",
	body?: Record<string, unknown>,
	signal?: AbortSignal,
): Promise<Record<string, unknown>>;
