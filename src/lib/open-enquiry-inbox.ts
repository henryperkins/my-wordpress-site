import { PluginStorageRepository } from "emdash";
import { getDb } from "emdash/runtime";
import type { FormDefinition } from "@emdash-cms/plugin-forms";
import { sendEnquiry } from "./enquiry";
import { ENQUIRY_PLUGIN_ID, ENQUIRY_SUBMISSION_INDEXES } from "./enquiry-forms";
import type { EnquiryInbox, StoredEnquiry } from "./enquiry-inbox";
import { ENQUIRY_GUARD_COLLECTION, type EnquiryGuard } from "./enquiry-spam";

/** Both web forms and authenticated voice intake use the same request-scoped inbox. */
export async function openEnquiryInbox(locals: App.Locals, origin: string): Promise<EnquiryInbox> {
	// Anonymous site routes use EmDash's lightweight middleware and do not receive locals.emdash.
	// getDb() reads the same request-scoped D1 session, including primary routing for this POST.
	const db = locals.emdash?.db ?? await getDb();
	const plugin = await db.selectFrom("_plugin_state").select("status").where("plugin_id", "=", ENQUIRY_PLUGIN_ID).executeTakeFirst();
	if (plugin?.status !== "active") throw new Error("The enquiry inbox plugin is inactive");
	return {
		forms: new PluginStorageRepository<FormDefinition>(db, ENQUIRY_PLUGIN_ID, "forms", ["status", "createdAt", "slug"]),
		submissions: new PluginStorageRepository<StoredEnquiry>(db, ENQUIRY_PLUGIN_ID, "submissions", ENQUIRY_SUBMISSION_INDEXES),
		guards: new PluginStorageRepository<EnquiryGuard>(db, ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, []),
		send: (enquiry) => sendEnquiry(enquiry, origin),
		logError: (message) => console.error("[enquiry]", message),
	};
}
