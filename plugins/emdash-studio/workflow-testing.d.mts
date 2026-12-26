import type { WorkflowPlan, PreviewOptions, WorkflowTrace } from "./workflows.mjs";
export function createClock(initial?: number): { now(): number; advance(ms: number): void };
export function checkDeterminism(
	plan: WorkflowPlan,
	input: unknown,
	options?: PreviewOptions,
): Promise<WorkflowTrace>;
import type { ActivationPin, RunStore, DurableRunner } from "./workflows.mjs";
export function runStoreConformance(store: RunStore, pin: ActivationPin, now?: number): Promise<true>;
export function runRunnerConformance(runner: DurableRunner): Promise<true>;
