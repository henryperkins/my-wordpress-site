// Feasibility code only. Re-resolve EmDash state at every protected boundary.
import { createKyselyAdapter } from "@emdash-cms/auth/adapters/kysely";
import { createSettingsAccess, OptionsRepository } from "emdash";
import { connectionManager } from "../../plugins/emdash-studio/connections.mjs";
import { fingerprint } from "../../plugins/emdash-studio/model-policy.mjs";
import { targetOf } from "./provider.mjs";
import { requireActor } from "../../plugins/emdash-studio/sdk-runtime.mjs";

export async function resolveAuthority(db, ownerId, services) {
	const { actor, source, grantKey, model } = await readExecution(db, ownerId, services);
	return { actor, source, grantKey, modelId: model.id };
}

// This object stays in the executor. In particular, revoke is never serialized.
export async function readExecution(db, ownerId, services) {
	const user = await createKyselyAdapter(db).getUserById(ownerId);
	const plugin = await db
		.selectFrom("_plugin_state")
		.select("status")
		.where("plugin_id", "=", "model-studio")
		.executeTakeFirst();
	const actor = requireActor(
		user && !user.disabled && plugin?.status === "active" ? user : null,
		"plugins:manage",
	);
	const settings = createSettingsAccess(new OptionsRepository(db), "model-studio");
	const { source, choice, model, service, revoke } = await connectionManager(services).resolve({
		user,
		settings,
	});
	const grantKey = await fingerprint({ source, grant: choice.grant, selection: choice.key });
	return { actor, source, grantKey, model, service, revoke, target: targetOf(services.provider) };
}

export function inspectInfrastructure(services) {
	try {
		const result = services.inspectWorkflows?.();
		if (typeof result?.then === "function") {
			// Match R1 synchronous inspection. Consume errors without recording their text.
			void Promise.resolve(result).catch(() => {});
			return { status: "unknown" };
		}
		const status = result?.status;
		return {
			status: ["detected", "missing", "incomplete", "unsupported"].includes(status) ? status : "unknown",
		};
	} catch {
		return { status: "unknown" };
	}
}
