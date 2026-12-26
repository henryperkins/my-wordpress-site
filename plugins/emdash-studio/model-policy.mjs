import { z } from "zod";
import { StudioError } from "./sdk.mjs";
import { bytes, canonical } from "./sdk-schema.mjs";

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
const label = z.string().trim().min(1).max(200);
const parameters = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));
export const identity = z.object({
	id: slug,
	name: label,
	transport: slug,
	adapterVersion: label,
	configRevision: label,
	destinationId: label,
	processingNotice: z.string().trim().min(1).max(2000),
	effectiveOptions: parameters,
});
export const modelSchema = z.object({
	id: label,
	label,
	status: z.enum(["available", "unavailable", "retired"]),
	structuredOutput: z.enum(["none", "json-schema"]),
	maxOutputTokens: z.number().int().positive().optional(),
	reasoning: z.array(label).max(32).optional(),
	tuning: parameters,
	executionProfile: z.record(z.string(), z.unknown()),
	retiresAt: z.number().int().nonnegative().optional(),
});

export const changed = () =>
	new StudioError("REVIEW_CHANGED", "Configuration or review changed. Review again.", 409);
export const unavailable = () =>
	new StudioError("PROVIDER_UNAVAILABLE", "Check the connection in Model Studio.", 503);
export const retired = () =>
	new StudioError("MODEL_RETIRED", "This model has retired. Select and test a current model.", 410);
export const expired = (model) =>
	model?.status === "retired" || (model?.retiresAt != null && Date.now() >= model.retiresAt);

export async function fingerprint(value) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(value)));
	return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
}

const reasons = new Set([
	"binding-missing",
	"binding-incompatible",
	"public-schema",
	"configuration-invalid",
	"rest-incomplete",
	"gateway-required",
	"gateway-invalid",
	"inspection-unavailable",
	"inspection-failed",
	"disabled",
	"unsupported",
	"presence-only",
]);
const statuses = new Set(["detected", "missing", "incomplete", "unknown", "unsupported"]);

function inspect(service, hook) {
	const { id, transport } = service;
	const fallback = (reason) => ({ transport, services: [{ id, status: "unknown", reason }] });
	if (hook === undefined) return { report: fallback("inspection-unavailable"), ready: true };
	try {
		if (typeof hook !== "function") throw unavailable();
		const result = hook();
		if (typeof result?.then === "function") {
			// Inspectors must be synchronous. Discard a late rejection here so
			// provider details cannot reach the host's unhandled rejection logger.
			void Promise.resolve(result).catch(() => {});
			throw unavailable();
		}
		if (result?.transport !== transport || !Array.isArray(result.services) || result.services.length > 8)
			throw unavailable();
		const allowed = new Set([id, "ai-gateway", "ai-search", "markdown", "catalog", "schema"]);
		const services = result.services.map(({ id, status, reason }) => {
			if (!allowed.delete(id) || !statuses.has(status)) throw unavailable();
			return { id, status, ...(reasons.has(reason) && { reason }) };
		});
		if (allowed.has(id)) throw unavailable();
		const detected = (key) => services.some((s) => s.id === key && s.status === "detected");
		const needsGateway = service.effectiveOptions.gatewayRequired || service.effectiveOptions.gatewayId;
		return { report: { transport, services }, ready: detected(id) && (!needsGateway || detected("ai-gateway")) };
	} catch {
		return { report: fallback("inspection-failed"), ready: false };
	}
}

export async function describe(services, inherited) {
	const parsed = identity.safeParse(services.provider);
	if (
		!parsed.success ||
		typeof services.provider.generateObject !== "function" ||
		typeof services.provider.listModels !== "function"
	)
		return { source: null, ready: false, report: { transport: "none", services: [] } };
	const service = parsed.data;
	const { name, ...material } = service;
	const source = await fingerprint({ ...material, inherited: inherited ?? null });
	return { service, source, ...inspect(service, services.inspectConnection) };
}

function normalize(value) {
	const result = modelSchema.safeParse(value);
	if (!result.success) throw unavailable();
	try {
		if (bytes(value.executionProfile) > 8192 || bytes(result.data) > 16384) throw unavailable();
		return structuredClone(result.data);
	} catch {
		throw unavailable();
	}
}

export async function selection(value, source) {
	const model = normalize(value);
	const { label, ...profile } = model;
	return { model, key: await fingerprint({ source, profile }) };
}

export function eligible(model, services, inherited) {
	return (
		model.status === "available" &&
		model.structuredOutput === "json-schema" &&
		!expired(model) &&
		(!inherited || model.id === inherited) &&
		(!services.allowedModels || services.allowedModels.includes(model.id))
	);
}

export async function checkSelection(choice, source, services, inherited) {
	if (!choice) throw changed();
	const { model, key } = await selection(choice.model, source);
	if (key !== choice.key) throw changed();
	if (expired(model)) throw retired();
	if (!eligible(model, services, inherited)) throw unavailable();
	return model;
}

export async function readCatalog(provider, signal, priorities = []) {
	const catalog = await provider.listModels(signal, priorities);
	if (
		!["complete", "partial", "stale"].includes(catalog?.completeness) ||
		!Array.isArray(catalog.models) ||
		catalog.models.length > 3200
	)
		throw unavailable();
	const models = new Map();
	for (const entry of catalog.models) {
		const model = normalize(entry);
		if (models.has(model.id)) throw unavailable();
		models.set(model.id, model);
	}
	return { models, completeness: catalog.completeness };
}

export function publicModel(model) {
	const { id, label, status, structuredOutput, retiresAt } = model;
	return { id, label, status: expired(model) ? "retired" : status, structuredOutput, retiresAt };
}
