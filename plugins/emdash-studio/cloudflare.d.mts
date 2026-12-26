import type { StudioProvider, InspectConnection, Options } from "./sdk.mjs";

interface Binding {
	run(
		model: string,
		input: Record<string, unknown>,
		options: {
			// Cloudflare and DOM use different AbortSignal declaration families.
			// Limit this structural check to the options both hosts can name.
			returnRawResponse: true;
			gateway?: { id: string; skipCache: true; collectLog: false; metadata?: Record<string, string> };
		},
	): Promise<unknown>;
	models?(params: { page: number; per_page: number }): Promise<unknown[]>;
	schema?(name: string): Promise<unknown>;
}
type Common = {
	configRevision: string;
	processingNotice: string;
	tuning?: Options;
	preferredModels?: readonly string[];
	aiSearch?: () => unknown;
};
export type WorkersAIConfig = Common &
	(
		| {
				binding: Binding | undefined | (() => Binding | null | undefined);
				destinationId: string;
				gateway?: { id: string; metadata?: { environment: string } };
				accountId?: never;
				apiToken?: never;
		  }
		| {
				accountId: string;
				apiToken: string;
				binding?: never;
				destinationId?: never;
				gateway?: never;
		  }
	);
export function createWorkersAI(config: WorkersAIConfig): {
	provider: StudioProvider;
	inspectConnection: InspectConnection;
};
