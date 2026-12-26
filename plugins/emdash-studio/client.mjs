import { clientError, studioRequest } from "./studio-request.mjs";
import { canonical } from "./json.mjs";

const changed = () => clientError("REVIEW_CHANGED", "The draft or connection changed. Review the current input.");
const incompatible = () =>
	clientError("CLIENT_INCOMPATIBLE", "Update the client or extension to match this ability.");

function freeze(value) {
	if (value && typeof value === "object") {
		for (const item of Object.values(value)) freeze(item);
		Object.freeze(value);
	}
	return value;
}

// Each mounted form owns its handle. The submitted wire value stays separate
// from the server's normalized preview, which may include additional defaults.
export function bindAbility(name, { protocolVersion, contractVersion } = {}) {
	if (
		typeof name !== "string" ||
		!/^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/.test(name) ||
		protocolVersion !== 1 ||
		!Number.isSafeInteger(contractVersion) ||
		contractVersion < 1
	)
		throw incompatible();
	const path = "playground/" + name;
	const versions = { protocolVersion, contractVersion };
	let pending, controller;
	function invalidate() {
		pending = undefined;
		controller?.abort();
		controller = undefined;
	}
	function check(meta, expected) {
		if (
			meta?.name !== name ||
			meta.protocolVersion !== protocolVersion ||
			meta.contractVersion !== contractVersion ||
			typeof meta.extensionVersion !== "string" ||
			!meta.extensionVersion ||
			(expected && meta.extensionVersion !== expected)
		)
			throw incompatible();
	}
	async function submit(step, body) {
		const request = new AbortController();
		controller = request;
		try {
			const response = await studioRequest(path + "/" + step, body, request.signal);
			if (request.signal.aborted) throw changed();
			return response;
		} catch (error) {
			if (request.signal.aborted) throw changed();
			throw error;
		}
	}
	return {
		invalidate,
		async review(input) {
			invalidate();
			const wire = canonical(input);
			const response = submit("review", { input: JSON.parse(wire), ...versions });
			const origin = controller;
			const review = await response;
			if (origin !== controller) throw changed();
			check(review);
			if (
				!Number.isSafeInteger(review.reviewedAt) ||
				typeof review.reviewKey !== "string" ||
				review.reviewKey.length !== 64
			)
				throw incompatible();
			pending = { review: freeze(review), wire };
			return review;
		},
		async runReviewed(review, currentInput) {
			const original = pending;
			pending = undefined;
			if (!original || review !== original.review) throw changed();
			let wire;
			try {
				wire = canonical(currentInput);
			} catch {
				throw changed();
			}
			if (wire !== original.wire) throw changed();
			const response = submit("run", {
				mode: "live",
				input: JSON.parse(wire),
				confirmed: true,
				reviewedAt: review.reviewedAt,
				reviewKey: review.reviewKey,
				...versions,
			});
			const origin = controller;
			const value = await response;
			if (origin !== controller) throw changed();
			check(value?.meta, review.extensionVersion);
			if (value.ok !== true || !Object.hasOwn(value, "result")) throw incompatible();
			return value;
		},
	};
}
