import { recordOutcome, type CountOutcome } from "./metric-store.ts";
import type { FormDefinition, Submission } from "@emdash-cms/plugin-forms";
import type { StorageCollection } from "emdash";
import type { Enquiry } from "./enquiry-data.ts";
import { ENQUIRY_FORM_IDS } from "./enquiry-forms.ts";
import {
	assessPublicEnquiryContent,
	claimPublicEnquirySlot,
	enquiryGuardKey,
	type EnquiryGuard,
	type EnquiryGuardEntry,
	type EnquiryGuardStorage,
} from "./enquiry-spam.ts";

export type { EnquiryGuard, EnquiryGuardEntry, EnquiryGuardStorage };

export interface StoredEnquiry extends Submission {
	deliveryState: "sending" | "failed" | "sent" | "suppressed";
}

export interface EnquiryInbox {
	forms: Pick<StorageCollection<FormDefinition>, "getVersioned" | "compareAndSet">;
	submissions: Pick<StorageCollection<StoredEnquiry>, "getVersioned" | "compareAndSet" | "count">;
	guards?: EnquiryGuardStorage;
	send: (enquiry: Enquiry) => Promise<void>;
	logError?: (message: string) => void;
	now?: () => number;
}

/** Owner triage must not write an old delivery state over a newly acknowledged send. */
export async function updateEnquiryTriage(
	id: string,
	changes: { status?: StoredEnquiry["status"]; starred?: boolean; notes?: string },
	submissions: EnquiryInbox["submissions"],
): Promise<StoredEnquiry> {
	for (let attempt = 0; attempt < 5; attempt++) {
		const current = await submissions.getVersioned(id);
		if (!current) throw new Error("The saved enquiry is missing");
		const updated: StoredEnquiry = {
			...current.value,
			status: changes.status ?? current.value.status,
			starred: changes.starred ?? current.value.starred,
			notes: changes.notes !== undefined ? changes.notes : current.value.notes,
		};
		const result = await submissions.compareAndSet(id, current.revision, updated);
		if (result.applied) return updated;
	}
	throw new Error("The saved enquiry changed concurrently");
}

export class AlexRequestChanged extends Error {}

type SubmissionKey = string | { alexConversationId: string };

export async function enquirySubmissionId(token: SubmissionKey, enquiry: Enquiry): Promise<string> {
	// Scope the retry token to its normalized payload. A reused or cached token cannot overwrite another enquiry.
	// Alex accepts one confirmed brief per call. A rephrased summary on retry must not send a second email.
	const payload = typeof token === "object"
		? JSON.stringify(["alex", token.alexConversationId])
		: JSON.stringify([token, enquiry.subject, enquiry.name, enquiry.email, enquiry.phone, enquiry.website, enquiry.timeline, enquiry.platform, enquiry.needs, enquiry.notes, enquiry.page]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
	return `enquiry-${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** Persist before mailing; successful sends are never repeated by a retry of the same request. */
export async function deliverEnquiry(
	enquiry: Enquiry, token: SubmissionKey, inbox: EnquiryInbox, suspectedSpam = false,
	count?: CountOutcome, reviewed = false,
): Promise<string> {
	// Astro serves either spelling. Preserve the original path for the saved enquiry and retries.
	const formId = /^\/consultation\/?$/.test(enquiry.page) ? ENQUIRY_FORM_IDS.consultation : ENQUIRY_FORM_IDS.project;
	const form = await inbox.forms.getVersioned(formId);
	if (!form) throw new Error("The enquiry form is unavailable");
	if (form.value.status !== "active") throw new Error("The enquiry form is paused");
	const id = await enquirySubmissionId(token, enquiry);
	const isPublic = typeof token === "string";
	let claimed = false;
	let inserted = false;
	let held: boolean | undefined;
	for (let attempt = 0; attempt < 5; attempt++) {
		const existing = await inbox.submissions.getVersioned(id);
		if (existing && typeof token === "object") {
			const saved = existing.value.data as unknown as Enquiry;
			if (await enquirySubmissionId(id, saved) !== await enquirySubmissionId(id, enquiry)) {
				throw new AlexRequestChanged();
			}
			// A failed transport can still have accepted the message. Never resend from voice.
			if (existing.value.deliveryState !== "sent") throw new Error("Owner notification needs review");
		}
		// A saved web request is confirmed even if its notification is still in flight.
		// Only a known failure can be retried, and never on a flagged request.
		if (existing && (suspectedSpam || existing.value.deliveryState !== "failed")) return id;
		if (!existing && held === undefined) {
			if (!isPublic || suspectedSpam) {
				held = suspectedSpam;
			} else {
				const contentHeld = assessPublicEnquiryContent(enquiry).held;
				let slot: "allow" | "hold" | "unavailable" = "unavailable";
				try {
					const key = await enquiryGuardKey(enquiry.email, formId);
					slot = await claimPublicEnquirySlot(inbox.guards, { id, key, now: inbox.now?.() });
				} catch {
					slot = "unavailable";
				}
				if (slot === "unavailable") inbox.logError?.("spam guard unavailable");
				held = contentHeld || slot === "hold";
			}
		}
		const suppress = !existing && Boolean(held);
		const submission: StoredEnquiry = existing ? {
			...existing.value,
			data: { ...existing.value.data, email_notification: "Sending" },
			deliveryState: "sending",
		} : {
			formId, data: { ...enquiry, email_notification: suppress ? "Suppressed (spam check)" : "Sending" },
			status: suppress ? "archived" : "new", starred: false, createdAt: new Date().toISOString(),
			deliveryState: suppress ? "suppressed" : "sending",
			// Enquiries do not need additional visitor tracking metadata.
			meta: { ip: null, userAgent: null, referer: null, country: null },
		};
		const result = await inbox.submissions.compareAndSet(id, existing?.revision ?? null, submission);
		if (result.applied) {
			claimed = true;
			inserted = !existing;
			break;
		}
	}
	if (!claimed) throw new Error("The enquiry could not be claimed for delivery");

	const suppress = inserted && Boolean(held);
	const destination = formId === ENQUIRY_FORM_IDS.consultation ? "consultation" : "contact";
	// A direct Alex tool call has no browser privacy signals. Only a new written
	// submission can count, including one the visitor reviewed in their browser.
	const route = destination === "consultation" ? "meet" : "write";
	const measure = inserted && !suppress && isPublic ? count : undefined;
	if (measure) {
		recordOutcome(measure, [reviewed ? "review_saved" : "form_saved", destination, "server", route, "unknown"]);
	}
	if (inserted) {
		try {
			for (let attempt = 0; attempt < 5; attempt++) {
				const current = await inbox.forms.getVersioned(formId);
				if (!current) break;
				const submissionCount = await inbox.submissions.count({ formId });
				const update = await inbox.forms.compareAndSet(formId, current.revision, {
					...current.value, submissionCount, lastSubmissionAt: new Date().toISOString(),
				});
				if (update.applied) break;
				if (attempt === 4) throw new Error("The enquiry counter changed concurrently");
			}
		} catch {
			inbox.logError?.("Form counter update failed");
		}
	}

	if (suppress) return id;
	try {
		await inbox.send(enquiry);
	} catch (error) {
		if (measure) recordOutcome(measure, ["alert_failed", destination, "server", route, "unknown"]);
		try { await markDelivery(id, "failed", inbox); }
		catch { inbox.logError?.("Failed delivery status could not be saved"); }
		// Voice intake distinguishes an unconfirmed notification from a completed send.
		if (typeof token === "object") throw error;
		// Keep provider messages (which can contain contact details) out of logs.
		const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
		const reason = typeof code === "string" && /^E_[A-Z0-9_]{1,60}$/.test(code) ? code : "unknown";
		inbox.logError?.(`Notification failed for saved enquiry (${reason})`);
		return id;
	}
	try { await markDelivery(id, "sent", inbox); }
	catch {
		// Mail was accepted. Do not invite a second send because its acknowledgement write failed.
		inbox.logError?.("Sent delivery status could not be saved");
	}
	return id;
}

async function markDelivery(id: string, state: "sent" | "failed", inbox: EnquiryInbox): Promise<void> {
	for (let attempt = 0; attempt < 5; attempt++) {
		const current = await inbox.submissions.getVersioned(id);
		if (!current) throw new Error("The saved enquiry is missing");
		if (current.value.deliveryState === state) return;
		const update = await inbox.submissions.compareAndSet(id, current.revision, {
			...current.value, deliveryState: state,
			data: { ...current.value.data, email_notification: state === "sent" ? "Sent" : "Failed" },
		});
		if (update.applied) return;
	}
	throw new Error("The saved enquiry changed concurrently");
}
