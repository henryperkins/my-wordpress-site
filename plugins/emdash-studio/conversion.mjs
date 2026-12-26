// Internal portable contract. No EmDash routes or Cloudflare converter are
// installed in this preview. A future adapter must provide its own grant store.
import { z } from "zod";
import { StudioError } from "./sdk.mjs";
import { checkOutput, prepare } from "./sdk-runtime.mjs";
import { buildReview, dispatchApproved, providerError } from "./execution.mjs";
import { changed, fingerprint, identity, unavailable } from "./model-policy.mjs";

const format = z.enum(["markdown", "text"]);
const name = "documents/preview-html";
const input = z.strictObject({
	html: z.string().max(32000).regex(/\S/),
	selector: z.enum(["article", "main", "auto"]).default("auto"),
	format: format.default("markdown"),
});
const output = z.strictObject({
	format,
	content: z.string().regex(/\S/),
	tokens: z.number().int().nonnegative().optional(),
});
const ability = {
	name,
	input,
	output,
	permission: "plugins:manage",
	instructions: "Send the whole document for direct conversion. The selector only filters the result.",
	info: {
		name,
		extensionVersion: "1.0.0",
		protocolVersion: 1,
		contractVersion: 1,
		input_schema: z.toJSONSchema(input, { target: "draft-7", io: "input" }),
		output_schema: z.toJSONSchema(output, { target: "draft-7", io: "output" }),
	},
};
const denied = () => new StudioError("POLICY_DENIED", "Direct conversion requires separate approval.", 403);

export function conversionPolicy(services, readGrant) {
	async function current() {
		const converter = services.converter;
		const result = identity.safeParse(converter);
		if (!result.success || typeof converter.convert !== "function") throw unavailable();
		const { name: label, ...fields } = result.data;
		if (fields.effectiveOptions.gatewayId || fields.effectiveOptions.gatewayRequired) throw denied();
		return { converter, service: result.data, source: await fingerprint({ operation: "convert", ...fields }) };
	}
	async function approved(ctx) {
		const grant = await readGrant(ctx);
		const state = await current();
		if (
			grant?.enabled !== true ||
			grant.source !== state.source ||
			typeof grant.revision !== "string" ||
			!grant.revision
		)
			throw denied();
		return {
			...state,
			revision: grant.revision,
			choice: { key: state.source },
			async recheck() {
				const next = await approved(ctx);
				if (next.revision !== grant.revision || next.converter !== state.converter || next.source !== state.source)
					throw changed();
			},
		};
	}
	return {
		identity: async () => (await current()).source,
		async review(ctx, value) {
			const { input } = await prepare(ability, ctx.user, value);
			return buildReview(ctx, ability, input, await approved(ctx));
		},
		async run(ctx, value, surface, review) {
			if (surface !== "http" && surface !== "playground") throw denied();
			const { input } = await prepare(ability, ctx.user, value);
			const state = await approved(ctx);
			return dispatchApproved(
				ctx,
				services,
				state,
				{ ability, input, surface, review },
				"convert",
				async (signal, runId) => {
					let result;
					try {
						result = await state.converter.convert({
							...input,
							ability: name,
							signal,
							runId,
							extensionVersion: ability.info.extensionVersion,
						});
					} catch (error) {
						throw providerError(error);
					}
					const parsed = checkOutput(ability, result);
					if (parsed.format !== input.format) throw providerError({ code: "INVALID_OUTPUT" });
					return parsed;
				},
			);
		},
	};
}
