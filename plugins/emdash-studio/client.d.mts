import type { z } from "zod";
import type { AbilityDefinition, Usage } from "./sdk.mjs";

type Model = Extract<AbilityDefinition, { kind: "model" }>;
interface Versions {
	name: string;
	protocolVersion: 1;
	contractVersion: number;
	extensionVersion: string;
}
export type Review<A extends Model> = Readonly<
	Versions & {
		input: z.output<A["input"]>;
		instructions: string;
		schema: Record<string, unknown>;
		provider: string;
		model: string;
		transport: string;
		gateway: string | null;
		processingNotice: string;
		configRevision: string;
		reviewedAt: number;
		reviewKey: string;
	}
>;
export interface ReviewedAbility<A extends Model> {
	invalidate(): void;
	review(input: z.input<A["input"]>): Promise<Review<A>>;
	runReviewed(
		review: Review<A>,
		currentInput: z.input<A["input"]>,
	): Promise<{
		ok: true;
		result: z.output<A["output"]>;
		meta: Versions & {
			mode: "live";
			runId: string;
			elapsed: number;
			transport: string;
			usage?: Usage;
			validation: "passed";
			stages: readonly { stage: string; status: string; elapsed?: number }[];
		};
	}>;
}
export function bindAbility<A extends Model>(
	name: string,
	versions: Pick<Versions, "protocolVersion" | "contractVersion">,
): ReviewedAbility<A>;
