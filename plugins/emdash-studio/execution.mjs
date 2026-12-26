import { StudioError } from "./sdk.mjs";
import { changed, expired, fingerprint, retired, unavailable } from "./model-policy.mjs";

const codes = {
	RATE_LIMITED: [429, "Usage limit reached. Try again later."],
	POLICY_DENIED: [403, "The provider policy denied this request."],
	TIMEOUT: [504, "The operation timed out. Usage may still be billed."],
	ABORTED: [408, "The operation was canceled. Usage may still be billed."],
	REFUSED: [502, "The provider refused this request."],
	INCOMPLETE: [502, "The model returned an incomplete result."],
	INVALID_OUTPUT: [502, "The model returned invalid output."],
	PROVIDER_FAILED: [502, "The provider could not complete the request."],
	UNSUPPORTED: [503, "This operation is unsupported."],
};

export function providerError(error) {
	if (error?.code === "MODEL_RETIRED") return retired();
	if (error?.code === "PROVIDER_UNAVAILABLE") return unavailable();
	const code = Object.hasOwn(codes, error?.code) ? error.code : "PROVIDER_FAILED";
	const [status, message] = codes[code];
	const seconds = error?.retryAfterSeconds;
	return new StudioError(
		code,
		message,
		status,
		code === "RATE_LIMITED" && Number.isSafeInteger(seconds) && seconds >= 0
			? { retryAfterSeconds: seconds }
			: undefined,
	);
}

function assertSignal(signal) {
	if (signal?.aborted)
		throw providerError({ code: signal.reason?.name === "TimeoutError" ? "TIMEOUT" : "ABORTED" });
}

// A provider or policy may ignore AbortSignal. Stop waiting and never retry it.
export async function bounded(parent, ms, work) {
	const controller = new AbortController();
	const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
	const timer = setTimeout(() => controller.abort(new DOMException("Deadline", "TimeoutError")), ms);
	let onAbort;
	try {
		assertSignal(signal);
		const abort = new Promise((_, reject) => {
			onAbort = () => {
				try {
					assertSignal(signal);
				} catch (error) {
					reject(error);
				}
			};
			signal.addEventListener("abort", onAbort, { once: true });
		});
		return await Promise.race([work(signal), abort]);
	} finally {
		clearTimeout(timer);
		if (onAbort) signal.removeEventListener("abort", onAbort);
	}
}

export async function permit(services, args, signal) {
	if (!services.quota) return;
	let result;
	try {
		result = await bounded(signal, 5000, (signal) => services.quota(Object.freeze({ ...args, signal })));
	} catch {
		assertSignal(signal);
		throw unavailable();
	}
	if (result?.allow === false)
		throw providerError({ code: "RATE_LIMITED", retryAfterSeconds: result.retryAfterSeconds });
	if (result?.allow !== true) throw unavailable();
}

export const versions = (info) => ({
	name: info.name,
	protocolVersion: info.protocolVersion,
	contractVersion: info.contractVersion,
	extensionVersion: info.extensionVersion,
});

export async function buildReview(ctx, ability, input, state, reviewedAt = Date.now()) {
	const { model, choice, revision, service } = state;
	const review = {
		...versions(ability.info),
		input,
		instructions: ability.instructions,
		schema: ability.info.output_schema,
		provider: service.name,
		...(model ? { model: model.id } : { converter: service.name }),
		transport: service.transport,
		gateway: service.effectiveOptions.gatewayId ?? null,
		processingNotice: service.processingNotice,
		configRevision: service.configRevision,
		reviewedAt,
	};
	const reviewKey = await fingerprint({
		site: ctx.request ? new URL(ctx.request.url).origin : null,
		actor: ctx.user.id,
		review,
		revision,
		selection: choice.key,
		inputSchema: ability.info.input_schema,
	});
	return { ...review, reviewKey };
}

function fresh(review) {
	if (!review) return;
	const age = Date.now() - review.reviewedAt;
	if (age < 0 || age >= 300000) throw changed();
}

// The host resolves the approved service first. Both external operations then
// share confirmation, cancellation, quota, expiry and the final revision check.
export async function dispatchApproved(ctx, services, state, args, operation, send) {
	const { ability, input, surface, review, runId = crypto.randomUUID() } = args;
	const { service, model } = state;
	if ((surface === "settings" || surface === "playground") && !review) throw changed();
	if (review) {
		fresh(review);
		const expected = await buildReview(ctx, ability, input, state, review.reviewedAt);
		if (expected.reviewKey !== review.reviewKey || review.confirmed !== true) throw changed();
	}
	return bounded(ctx.request?.signal, 45000, async (signal) => {
		await permit(
			services,
			{
				runId,
				actorId: ctx.user.id,
				ability: ability.name,
				operation,
				surface,
				serviceId: service.id,
				destinationId: service.destinationId,
				...(model && { model: model.id }),
			},
			signal,
		);
		await state.recheck();
		assertSignal(signal);
		fresh(review);
		return send(signal, runId);
	});
}

export function approvedModelRequest(ability, model, input) {
	return {
		model: model.id,
		tuning: model.tuning,
		executionProfile: model.executionProfile,
		retiresAt: model.retiresAt,
		instructions: ability.instructions,
		input,
		schema: ability.info.output_schema,
	};
}

export async function dispatchModel(ctx, services, state, args) {
	const { ability, input, surface } = args;
	const { model } = state;
	const provider = services.provider;
	const operation = surface === "settings" ? "test" : "generate";
	return dispatchApproved(ctx, services, state, args, operation, async (signal, runId) => {
		if (expired(model)) {
			await state.revoke();
			throw retired();
		}
		if (provider !== services.provider) throw changed();
		const request = approvedModelRequest(ability, model, input);
		let response;
		try {
			response = await provider.generateObject({
				...structuredClone(request),
				extensionVersion: ability.info.extensionVersion,
				signal,
				runId,
				ability: ability.name,
			});
		} catch (error) {
			if (error?.code === "MODEL_RETIRED") await state.revoke();
			throw providerError(error);
		}
		assertSignal(signal);
		const usage = {};
		for (const key of ["inputTokens", "outputTokens"]) {
			const value = response?.usage?.[key];
			if (Number.isSafeInteger(value) && value >= 0) usage[key] = value;
		}
		return { value: response?.value, runId, ...(Object.keys(usage).length && { usage }) };
	});
}
