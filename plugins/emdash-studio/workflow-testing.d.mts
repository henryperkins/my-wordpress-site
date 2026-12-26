import type { WorkflowPlan, PreviewOptions, WorkflowTrace } from "./workflows.mjs";
export function createClock(initial?: number): { now(): number; advance(ms: number): void };
export function checkDeterminism(
	plan: WorkflowPlan,
	input: unknown,
	options?: PreviewOptions,
): Promise<WorkflowTrace>;
