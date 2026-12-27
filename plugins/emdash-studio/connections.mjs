import { z } from "zod";
import { readPreferences } from "./ai-preferences.mjs";
import { StudioError } from "./sdk.mjs";
import { requireActor } from "./sdk-runtime.mjs";
import { bounded, buildReview, dispatchModel, providerError } from "./execution.mjs";
import {
	changed,
	checkSelection,
	describe,
	eligible,
	modelSchema,
	publicModel,
	readCatalog,
	selection,
	unavailable,
} from "./model-policy.mjs";

const key = "sdk-model-v1";
const admin = "plugins:manage";
const lifetime = 24 * 60 * 60 * 1000;
const disabled = () =>
	new StudioError(
		"POLICY_DENIED",
		"Shared AI is off for this site. An administrator can turn it on in Model Studio, under Settings.",
		403,
	);
const testAbility = {
	name: "studio/model-test",
	instructions: "Return a JSON object containing ok set to true.",
	info: {
		name: "studio/model-test",
		protocolVersion: 1,
		contractVersion: 1,
		extensionVersion: "1.0.0",
		input_schema: { type: "object", properties: {}, additionalProperties: false },
		output_schema: {
			type: "object",
			properties: { ok: { type: "boolean" } },
			required: ["ok"],
			additionalProperties: false,
		},
	},
};
const testResult = z.strictObject({ ok: z.literal(true) });
const mutation = z.strictObject({ revision: z.string().min(1).max(128).nullable() });
const testRequest = mutation.extend({
	confirmed: z.literal(true),
	reviewedAt: z.number().int().nonnegative(),
	reviewKey: z.string().length(64),
});

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const time = z.number().int().nonnegative();
const choiceSchema = z.strictObject({
	model: modelSchema,
	key: digest,
	actor: z.string().trim().min(1),
	grant: z.uuid(),
	at: time.optional(),
	passed: z.boolean().optional(),
});
const savedState = z.strictObject({
	enabled: z.boolean(),
	source: digest.optional(),
	active: choiceSchema.extend({ at: time, passed: z.literal(true) }).optional(),
	candidate: choiceSchema.optional(),
	lastTest: z.object({ model: z.string().max(200), at: time, passed: z.boolean() }).nullish(),
});

async function record(ctx) {
	const entry = await ctx.settings.getVersioned(key);
	const stored = savedState.safeParse(entry ? entry.value : { enabled: false });
	return {
		revision: entry?.revision ?? null,
		value: stored.success ? stored.data : { enabled: false },
		invalid: !stored.success,
	};
}
async function save(ctx, revision, value) {
	const saved = await ctx.settings.compareAndSet(key, revision, value);
	if (!saved.applied) throw changed();
	return saved.revision;
}
function tested(item) {
	const age = Date.now() - item?.at;
	return item?.passed === true && age >= 0 && age < lifetime;
}

export function connectionManager(services, legacy) {
	async function load(ctx) {
		let inherited,
			settingsRevision = null,
			switchedOff = false,
			veto = false;
		const foreign = !!legacy && services.provider?.id !== "workers-ai";
		if (legacy) {
			const stored = await readPreferences(ctx);
			inherited = stored.value.model ?? legacy.model;
			settingsRevision = stored.revision ?? null;
			switchedOff = !stored.invalid && !stored.value.enabled;
			veto = stored.invalid || switchedOff || foreign;
		}
		const [connection, entry] = await Promise.all([describe(services, inherited), record(ctx)]);
		const ready = connection.ready && !veto;
		const enabled = ready && entry.value.enabled === true && connection.source === entry.value.source;
		const usable = connection.ready && !foreign;
		return { ...entry, ...connection, ready, enabled, inherited, settingsRevision, switchedOff, usable };
	}

	// In a full install, an approval is only paused while AI is off or another model is the default. Saving
	// its own model as the default again brings it back without a new test. Name that model, so Settings can
	// say so before anyone saves.
	async function paused({ value, enabled, usable }) {
		const model = value.active?.model.id;
		if (!legacy || !model || enabled || !usable || !value.enabled) return null;
		const { source } = await describe(services, model);
		if (source !== value.source) return null;
		try {
			return (await checkSelection(value.active, source, services, model)).id;
		} catch (error) {
			if (!(error instanceof StudioError)) throw error;
			return null;
		}
	}

	async function status(ctx) {
		const loaded = await load(ctx);
		const { value, revision, service, enabled, ready, report, source, inherited, invalid, switchedOff } = loaded;
		let active, candidate;
		let state = !service
			? "missing"
			: invalid || !ready || (value.enabled && !enabled)
				? "attention"
				: enabled
					? "enabled"
					: "disabled";
		if (enabled) {
			// Inspect independently. A retired active model must not prevent recovery
			// with an already tested replacement, or vice versa. GET never writes.
			const valid = async (choice) => {
				if (!choice) return;
				try {
					return await checkSelection(choice, source, services, inherited);
				} catch (error) {
					if (!(error instanceof StudioError)) throw error;
				}
			};
			[active, candidate] = await Promise.all([valid(value.active), valid(value.candidate)]);
			if (active) state = "active";
			else if (candidate && tested(value.candidate)) state = "tested";
			else if (value.active || (value.candidate && !candidate)) state = "attention";
		}
		const mine = candidate && value.candidate.actor === ctx.user.id;
		return {
			revision,
			state,
			enabled,
			ready,
			inspection: report,
			full: !!legacy,
			switchedOff,
			provider: service?.name,
			processingNotice: service?.processingNotice,
			configRevision: service?.configRevision,
			gateway: service?.effectiveOptions.gatewayId ?? null,
			quota: !!services.quota,
			diagnostics: !!services.onRun,
			defaultModel: inherited ?? services.defaultModel ?? null,
			activeModel: active?.id ?? null,
			pausedModel: await paused(loaded),
			// Which saved AI settings all of this follows from. Anything newer may have changed it.
			settingsRevision: loaded.settingsRevision,
			candidate: candidate?.id ?? null,
			canActivate: !!mine && tested(value.candidate),
			lastTest: value.lastTest ?? null,
		};
	}

	// A late provider response can only revoke the exact grant used by its call.
	async function revoke(ctx, snapshot, choice) {
		// An administrator can promote a tested candidate in another tab while its retest
		// is in flight. Track the original grants across both slots, never by ID alone.
		const grants = new Set(
			[snapshot.value.active, snapshot.value.candidate]
				.filter((item) => item?.model.id === choice.model.id)
				.map((item) => item.grant),
		);
		for (let attempt = 0; attempt < 3; attempt++) {
			const { revision, value } = await record(ctx);
			if (value.source !== snapshot.source) return;
			const next = { ...value };
			let matched = false;
			for (const field of ["active", "candidate"]) {
				if (grants.has(next[field]?.grant)) {
					delete next[field];
					matched = true;
				}
			}
			if (!matched) return;
			if (
				next.lastTest?.model === choice.model.id &&
				![next.active, next.candidate].some(
					(item) => item?.model.id === choice.model.id && item.at === next.lastTest.at,
				)
			)
				delete next.lastTest;
			if ((await ctx.settings.compareAndSet(key, revision, next)).applied) return;
		}
		throw changed();
	}

	async function resolve(ctx, field = "active", snapshot, passive = false) {
		const state = snapshot ?? (await load(ctx));
		if (!state.enabled) throw state.value.enabled ? changed() : disabled();
		const choice = state.value[field];
		if (field === "candidate" && choice && choice.actor !== ctx.user.id)
			throw new StudioError("PERMISSION_DENIED", "Only the testing administrator can confirm this model.", 403);
		const invalidate = () => revoke(ctx, state, choice);
		async function checked() {
			try {
				return await checkSelection(choice, state.source, services, state.inherited);
			} catch (error) {
				if (!passive && error.code === "MODEL_RETIRED") await invalidate();
				throw error;
			}
		}
		const model = await checked();
		return {
			...state,
			model,
			choice,
			revoke: invalidate,
			async recheck() {
				const latest = await load(ctx);
				if (!latest.enabled || latest.source !== state.source || latest.revision !== state.revision)
					throw changed();
				await checked();
			},
		};
	}

	async function discover(ctx, state, id) {
		const { revision, source, inherited, value } = state;
		let catalog;
		try {
			const priorities = [
				id,
				value.active?.model.id,
				value.candidate?.model.id,
				inherited,
				services.defaultModel,
				...(services.allowedModels ?? []).slice(0, 8),
			].filter(Boolean);
			catalog = await bounded(ctx.request?.signal, 45000, (signal) =>
				readCatalog(services.provider, signal, priorities),
			);
		} catch (error) {
			throw providerError(error);
		}
		const fresh = await load(ctx);
		if (!fresh.enabled || fresh.source !== source || fresh.revision !== revision) throw changed();
		const { models, completeness } = catalog;
		const next = { ...value };
		if (completeness !== "stale") {
			for (const field of ["candidate", "active"]) {
				const current = value[field];
				if (!current) continue;
				const model = models.get(current.model.id);
				if (
					model
						? !eligible(model, services, inherited) || (await selection(model, source)).key !== current.key
						: completeness === "complete"
				)
					delete next[field];
			}
		}
		const changedSelection = next.active !== value.active || next.candidate !== value.candidate;
		if (id !== undefined) {
			const model = models.get(id);
			if (!model || !eligible(model, services, inherited) || completeness === "stale") {
				if (changedSelection) await save(ctx, revision, next);
				throw unavailable();
			}
			next.candidate = { ...(await selection(model, source)), actor: ctx.user.id, grant: crypto.randomUUID() };
			await save(ctx, revision, next);
			return status(ctx);
		}
		const updated = changedSelection ? await save(ctx, revision, next) : revision;
		return {
			revision: updated,
			completeness,
			models: [...models.values()].map((model) => ({
				...publicModel(model),
				eligible: completeness !== "stale" && eligible(model, services, inherited),
			})),
		};
	}

	async function change(ctx, op) {
		const state = await load(ctx);
		const { value, revision, source, ready, enabled } = state;
		if (revision !== ctx.input.revision) throw changed();
		if (op === "disconnect" || op === "disable") {
			await save(ctx, revision, { enabled: false, ...(op === "disable" && { lastTest: value.lastTest ?? null }) });
		} else if (op === "enable") {
			if (!ready) throw unavailable();
			if (!enabled) await save(ctx, revision, { enabled: true, source });
		} else {
			if (!enabled) throw disabled();
			if (op === "discover" || op === "select") return discover(ctx, state, ctx.input.model);
			const candidate = await resolve(ctx, "candidate", state);
			if (op === "review") return buildReview(ctx, testAbility, {}, candidate);
			if (op === "test") {
				let failure;
				const start = Date.now();
				const event = {
					runId: crypto.randomUUID(),
					mode: "test",
					ability: testAbility.name,
					extension: "studio",
					version: testAbility.info.extensionVersion,
					providerId: candidate.service.id,
					model: candidate.model.id,
				};
				try {
					const response = await dispatchModel(ctx, services, candidate, {
						runId: event.runId,
						ability: testAbility,
						input: {},
						surface: "settings",
						review: ctx.input,
					});
					if (response.usage) event.usage = response.usage;
					if (!testResult.safeParse(response.value).success) throw providerError({ code: "INVALID_OUTPUT" });
				} catch (error) {
					event.code = error instanceof StudioError ? error.code : "STUDIO_FAILED";
					if (error.code === "REVIEW_CHANGED" || error.code === "MODEL_RETIRED") throw error;
					failure = error;
				} finally {
					event.outcome = event.code ? "error" : "success";
					event.elapsed = Date.now() - start;
					try {
						await services.onRun?.(event);
					} catch {
						/* Never repeat or change a test because reporting failed. */
					}
				}
				const evidence = { at: Date.now(), passed: !failure };
				await save(ctx, revision, {
					...value,
					candidate: { ...candidate.choice, ...evidence },
					lastTest: { model: candidate.model.id, ...evidence },
				});
				if (failure) throw failure;
			} else if (op === "activate") {
				if (!tested(candidate.choice)) throw changed();
				const { candidate: active, ...rest } = value;
				await save(ctx, revision, { ...rest, active });
			}
		}
		return status(ctx);
	}

	function routes(wrap) {
		const secured = (handler) =>
			wrap(async (ctx) => {
				requireActor(ctx.user, admin);
				return handler(ctx);
			});
		const result = { connections: { permission: admin, methods: ["GET"], handler: secured(status) } };
		for (const op of ["enable", "disable", "disconnect", "discover", "select", "review", "test", "activate"]) {
			result["connections/" + op] = {
				permission: admin,
				methods: ["POST"],
				request: { body: "json", maxBytes: 4096 },
				input:
					op === "test"
						? testRequest
						: op === "select"
							? mutation.extend({ model: z.string().min(1).max(200) })
							: mutation,
				handler: secured((ctx) => change(ctx, op)),
			};
		}
		return result;
	}
	return { routes, resolve, status };
}
