import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import type { CountOutcome } from "../src/lib/metric-store.ts";
import type { OutcomeCount } from "../src/lib/enquiry-metrics.ts";
import { handleAlexEnquiry } from "../src/lib/alex-enquiry.ts";
import { alexAgentId } from "../src/lib/elevenlabs.ts";
import type { FormDefinition } from "@emdash-cms/plugin-forms";
import type { ConditionalWriteResult, StorageCollection, VersionedValue } from "emdash";
import { parseEnquiry, type Enquiry } from "../src/lib/enquiry-data.ts";
import { ENQUIRY_FORM_IDS, initialEnquiryForms } from "../src/lib/enquiry-forms.ts";
import { ENQUIRY_GUARD_WINDOW_MS, enquiryGuardKey, type EnquiryGuard } from "../src/lib/enquiry-spam.ts";
import { deliverEnquiry, enquirySubmissionId, updateEnquiryTriage, type EnquiryInbox, type StoredEnquiry } from "../src/lib/enquiry-inbox.ts";

const token = "9d2c3b54-b94d-4fc8-b655-44df7aad5f9f";
const enquiry: Enquiry = {
	subject: "Project enquiry", name: "Jordan Reyes", email: "jordan@example.com", phone: "(312) 555-0142",
	website: "example.com", timeline: "This month", platform: "WordPress", needs: ["hosting", "seo"],
	notes: "Please help with an existing website.", page: "/contact",
};

/** Models only the real storage boundary: snapshots and atomic revision-fenced writes. */
class MemoryStorage<T> implements Pick<StorageCollection<T>, "getVersioned" | "compareAndSet" | "count"> {
	readonly rows = new Map<string, VersionedValue<T>>();
	private revision = 0;
	beforeWrite?: (id: string, expectedRevision: string | null, value: T) => void;
	onRead?: (id: string, value: T | undefined) => void;
	beforeReadReturn?: (id: string, value: T | undefined) => Promise<void>;

	seed(id: string, value: T) {
		this.rows.set(id, { value: structuredClone(value), revision: `revision-${++this.revision}` });
	}

	async getVersioned(id: string) {
		const record = this.rows.get(id);
		this.onRead?.(id, record?.value);
		await this.beforeReadReturn?.(id, record?.value);
		return record ? structuredClone(record) : null;
	}

	async compareAndSet(id: string, expectedRevision: string | null, value: T): Promise<ConditionalWriteResult> {
		this.beforeWrite?.(id, expectedRevision, value);
		const current = this.rows.get(id);
		if (expectedRevision === null ? current !== undefined : current?.revision !== expectedRevision) return { applied: false };
		this.seed(id, value);
		return { applied: true, revision: this.rows.get(id)!.revision };
	}

	async count(where: Parameters<StorageCollection<T>["count"]>[0] = {}) {
		return [...this.rows.values()].filter(({ value }) =>
			Object.entries(where ?? {}).every(([key, expected]) => (value as Record<string, unknown>)[key] === expected),
		).length;
	}
}

function fixture(send: EnquiryInbox["send"] = async () => {}) {
	const forms = new MemoryStorage<FormDefinition>();
	for (const { id, form } of initialEnquiryForms("2026-10-07T12:00:00Z")) forms.seed(id, form);
	const submissions = new MemoryStorage<StoredEnquiry>();
	const guards = new MemoryStorage<EnquiryGuard>();
	const clock = { now: Date.parse("2026-12-18T12:00:00Z") };
	const errors: string[] = [];
	const inbox: EnquiryInbox = {
		forms, submissions, guards, send, logError: (message) => errors.push(message), now: () => clock.now,
	};
	return { forms, submissions, guards, clock, errors, inbox };
}

function deferred() {
	let resolve!: () => void;
	const promise = new Promise<void>((done) => { resolve = done; });
	return { promise, resolve };
}

test("accepted enquiries are saved before email and finish as new inbox records with a sent notification", async () => {
	const state = fixture(async (sent) => {
		assert.deepEqual(sent, enquiry);
		assert.equal(state.submissions.rows.size, 1);
		const record = [...state.submissions.rows.values()][0]!.value;
		assert.equal(record.deliveryState, "sending");
		assert.equal(record.formId, ENQUIRY_FORM_IDS.project);
		assert.equal(record.data.name, enquiry.name);
		assert.equal(record.data.notes, enquiry.notes);
	});
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	const record = state.submissions.rows.get(id)!.value;
	assert.equal(record.deliveryState, "sent");
	assert.match(String(record.data.email_notification), /sent/i);
	assert.equal(record.status, "new");
	assert.equal(record.starred, false);
	assert.ok(Number.isFinite(Date.parse(record.createdAt)));
	assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value.submissionCount, 1);
});

test("short web requests reach the two configured Forms IDs without optional answers", async () => {
	const state = fixture();
	for (const [page, id] of [["/contact", "lakefront-project-enquiry"], ["/consultation", "lakefront-website-consultation"]]) {
		const form = new FormData();
		form.set("name", "Jordan Reyes");
		form.set("email", "jordan@example.com");
		const { enquiry: short, errors } = parseEnquiry(form, page);
		assert.deepEqual(errors, {});
		assert.ok(short);
		const saved = await deliverEnquiry(short, token, state.inbox);
		const record = state.submissions.rows.get(saved)!.value;
		assert.equal(record.formId, id);
		assert.deepEqual(record.data.needs, []);
		assert.equal(record.data.notes, "");
		assert.equal(record.deliveryState, "sent");
	}
});

test("provider failure confirms the saved web enquiry and flags the notification for review", async () => {
	const state = fixture(async () => { throw Object.assign(new Error("Private provider details"), { code: "E_RECIPIENT_SUPPRESSED" }); });
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	assert.equal(id, await enquirySubmissionId(token, enquiry));
	assert.equal(state.errors.length, 1);
	assert.ok(!state.errors[0]!.includes(id));
	assert.match(state.errors[0]!, /E_RECIPIENT_SUPPRESSED/);
	assert.doesNotMatch(state.errors[0]!, /Private provider details/);
	assert.equal(state.submissions.rows.size, 1);
	const record = [...state.submissions.rows.values()][0]!.value;
	assert.equal(record.deliveryState, "failed");
	assert.match(String(record.data.email_notification), /fail|not sent|unsent/i);
	assert.equal(record.data.email, enquiry.email);
	assert.equal(record.data.notes, enquiry.notes);
});

test("consultation stays confirmed if both email and the failure status update fail", async () => {
	const state = fixture(async () => { throw new Error("Mail unavailable"); });
	state.submissions.beforeWrite = (_id, _revision, value) => {
		if (value.deliveryState === "failed") throw new Error("Database unavailable");
	};
	const request = { ...enquiry, page: "/consultation" };
	const id = await deliverEnquiry(request, token, state.inbox);
	assert.equal(state.submissions.rows.get(id)!.value.deliveryState, "sending");
	assert.equal(state.errors.length, 2);
	assert.equal(await deliverEnquiry(request, token, state.inbox), id);
	assert.equal(state.errors.length, 2);
});

test("flagged requests are durably archived once in their own inbox without notification", async () => {
	const state = fixture(async () => assert.fail("a held enquiry must not send mail"));
	for (const [page, formId] of [["/contact", ENQUIRY_FORM_IDS.project], ["/consultation", ENQUIRY_FORM_IDS.consultation]] as const) {
		const request = { ...enquiry, page };
		const [id, retryId] = await Promise.all([deliverEnquiry(request, token, state.inbox, true), deliverEnquiry(request, token, state.inbox, true)]);
		assert.equal(retryId, id);
		const record = state.submissions.rows.get(id)!.value;
		assert.equal(record.formId, formId);
		assert.equal(record.status, "archived");
		assert.equal(record.deliveryState, "suppressed");
		assert.deepEqual(record.data, { ...request, email_notification: "Suppressed (spam check)" });
		assert.equal(state.forms.rows.get(formId)!.value.submissionCount, 1);
		assert.equal(await deliverEnquiry(request, token, state.inbox), id);
	}
	assert.equal(state.submissions.rows.size, 2);
});

test("a flagged request cannot succeed if its inbox write fails", async () => {
	const state = fixture(async () => assert.fail("no mail on storage failure"));
	state.submissions.beforeWrite = () => { throw new Error("Database unavailable"); };
	await assert.rejects(deliverEnquiry(enquiry, token, state.inbox, true), /Database unavailable/);
	assert.equal(state.submissions.rows.size, 0);
});

test("retrying a failed delivery reuses its inbox record and a subsequent sent retry sends nothing", async () => {
	let sends = 0;
	const state = fixture(async () => {
		if (++sends === 1) throw new Error("Provider unavailable");
	});
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	assert.equal(state.submissions.rows.get(id)!.value.deliveryState, "failed");
	assert.equal(await deliverEnquiry(enquiry, token, state.inbox), id);
	assert.equal(await deliverEnquiry(enquiry, token, state.inbox), id);
	assert.equal(sends, 2);
	assert.equal(state.submissions.rows.size, 1);
	assert.equal(state.submissions.rows.get(id)!.value.deliveryState, "sent");
	assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value.submissionCount, 1);
});

test("simultaneous retries cannot send the same enquiry twice", { timeout: 2000 }, async () => {
	const enteredSend = deferred();
	const releaseSend = deferred();
	const retryRead = deferred();
	let sends = 0;
	const state = fixture(async () => {
		sends++;
		enteredSend.resolve();
		await releaseSend.promise;
	});
	const first = deliverEnquiry(enquiry, token, state.inbox);
	void first.catch(() => enteredSend.resolve());
	await enteredSend.promise;
	assert.equal(sends, 1, "the first request reached the mail provider");
	state.submissions.onRead = (_id, value) => {
		if (value?.deliveryState === "sending") retryRead.resolve();
	};
	const second = deliverEnquiry(enquiry, token, state.inbox);
	const settled = Promise.allSettled([first, second]);
	// Observe the persisted in-flight record before allowing the provider to finish.
	await retryRead.promise;
	releaseSend.resolve();
	const results = await settled;
	assert.equal(results[0]!.status, "fulfilled");
	assert.deepEqual(results[1], results[0]);
	assert.equal(sends, 1);
	assert.equal(state.submissions.rows.size, 1);
	assert.equal([...state.submissions.rows.values()][0]!.value.deliveryState, "sent");
});

test("a storage failure prevents sending an email that has no saved enquiry", async () => {
	let sends = 0;
	const state = fixture(async () => { sends++; });
	state.submissions.beforeWrite = () => { throw new Error("Database unavailable"); };
	await assert.rejects(deliverEnquiry(enquiry, token, state.inbox), /Database unavailable/);
	assert.equal(sends, 0);
	assert.equal(state.submissions.rows.size, 0);
});

test("competing first submissions that both read an absent record use only one atomic insert and send", { timeout: 2000 }, async () => {
	const bothRead = deferred();
	let emptyReads = 0;
	let insertAttempts = 0;
	let sends = 0;
	const state = fixture(async () => { sends++; });
	state.submissions.beforeReadReturn = async (_id, value) => {
		if (value !== undefined) return;
		if (++emptyReads === 2) bothRead.resolve();
		await bothRead.promise;
	};
	state.submissions.beforeWrite = (_id, expectedRevision) => {
		if (expectedRevision === null) insertAttempts++;
	};
	const results = await Promise.allSettled([
		deliverEnquiry(enquiry, token, state.inbox),
		deliverEnquiry(enquiry, token, state.inbox),
	]);
	assert.equal(emptyReads, 2);
	assert.equal(insertAttempts, 2, "both requests attempted the insert-only persistence boundary");
	assert.ok(results.some((result) => result.status === "fulfilled"));
	assert.equal(sends, 1);
	assert.equal(state.submissions.rows.size, 1);
});

test("payload changes or a new token produce independent enquiry identities", async () => {
	const original = await enquirySubmissionId(token, enquiry);
	assert.equal(await enquirySubmissionId(token, structuredClone(enquiry)), original);
	for (const changed of [
		{ ...enquiry, notes: "A second project." },
		{ ...enquiry, page: "/consultation" },
		{ ...enquiry, needs: ["hosting"] },
	]) {
		assert.notEqual(await enquirySubmissionId(token, changed), original);
	}
	assert.notEqual(await enquirySubmissionId("acc8d981-3e21-41b8-8b56-e8685125329e", enquiry), original);
	assert.ok(!original.includes(enquiry.email), "stored identifiers do not expose the sender's email");
});

test("paused forms prevent saving and emailing enquiries", async () => {
	let sends = 0;
	const state = fixture(async () => { sends++; });
	const form = state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value;
	state.forms.seed(ENQUIRY_FORM_IDS.project, { ...form, status: "paused" });
	await assert.rejects(deliverEnquiry(enquiry, token, state.inbox), /paused/i);
	assert.equal(sends, 0);
	assert.equal(state.submissions.rows.size, 0);
});

test("an unacknowledged successful send returns success, logs the failure and is never automatically resent", async () => {
	let sends = 0;
	const state = fixture(async () => { sends++; });
	state.submissions.beforeWrite = (_id, _expectedRevision, value) => {
		if (value.deliveryState === "sent") throw new Error("Acknowledgement storage unavailable");
	};
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	assert.equal(sends, 1);
	assert.equal(state.submissions.rows.size, 1);
	assert.equal(state.submissions.rows.get(id)!.value.deliveryState, "sending");
	assert.equal(state.errors.length, 1);
	assert.match(state.errors[0]!, /sent.*status.*could not be saved/i);
	assert.equal(await deliverEnquiry(enquiry, token, state.inbox), id);
	assert.equal(sends, 1, "delivery was already accepted by the provider, so a retry must not send it again");
});

for (const page of ["/consultation", "/consultation/"]) {
	test(`enquiries from ${page} are saved in the consultation inbox`, async () => {
		const state = fixture();
		const id = await deliverEnquiry({ ...enquiry, page, subject: "Website Consultation" }, token, state.inbox);
		assert.equal(state.submissions.rows.get(id)!.value.formId, ENQUIRY_FORM_IDS.consultation);
		assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value.submissionCount, 0);
		assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.consultation)!.value.submissionCount, 1);
	});
}

test("counter updates preserve a form setting edited concurrently", async () => {
	const state = fixture();
	let changed = false;
	state.forms.beforeWrite = (id, expectedRevision) => {
		if (changed || expectedRevision === null) return;
		changed = true;
		const current = state.forms.rows.get(id)!.value;
		state.forms.seed(id, { ...current, settings: { ...current.settings, submitLabel: "Send project details" } });
	};
	await deliverEnquiry(enquiry, token, state.inbox);
	const updated = state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value;
	assert.equal(changed, true);
	assert.equal(updated.settings.submitLabel, "Send project details");
	assert.equal(updated.submissionCount, 1);
});

test("delivery finalization preserves inbox triage changes made while the provider was sending", async () => {
	const state = fixture(async () => {
		const [id, current] = [...state.submissions.rows.entries()][0]!;
		state.submissions.seed(id, { ...current.value, status: "read", starred: true, notes: "Owner follow-up note" });
	});
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	const saved = state.submissions.rows.get(id)!.value;
	assert.equal(saved.deliveryState, "sent");
	assert.equal(saved.status, "read");
	assert.equal(saved.starred, true);
	assert.equal(saved.notes, "Owner follow-up note");
});

test("an owner edit retries a conflicting write and preserves a completed delivery without enabling a resend", async () => {
	for (const initialState of ["failed", "sending"] as const) {
		let sends = 0;
		const state = fixture(async () => { sends++; });
		const id = await enquirySubmissionId(token, enquiry);
		state.submissions.seed(id, {
			formId: ENQUIRY_FORM_IDS.project,
			data: { ...enquiry, email_notification: initialState === "failed" ? "Failed" : "Sending" },
			status: "new", starred: false, createdAt: "2026-10-07T12:00:00Z", deliveryState: initialState,
			meta: { ip: null, userAgent: null, referer: null, country: null },
		});
		let writeAttempts = 0;
		state.submissions.beforeWrite = (submissionId, _expectedRevision, attempted) => {
			if (++writeAttempts !== 1) return;
			assert.equal(attempted.deliveryState, initialState, "the owner edit began from a stale delivery snapshot");
			const current = state.submissions.rows.get(submissionId)!.value;
			// The sender finishes after the admin read, but before its first compare-and-set.
			state.submissions.seed(submissionId, {
				...current, deliveryState: "sent", data: { ...current.data, email_notification: "Sent" },
			});
		};
		const updated = await updateEnquiryTriage(id, { status: "read", starred: true, notes: "Reply tomorrow" }, state.submissions);
		assert.equal(writeAttempts, 2, "the conflicting owner write must reload the completed delivery");
		assert.equal(updated.deliveryState, "sent");
		assert.equal(updated.data.email_notification, "Sent");
		assert.equal(updated.status, "read");
		assert.equal(updated.starred, true);
		assert.equal(updated.notes, "Reply tomorrow");
		assert.deepEqual(state.submissions.rows.get(id)!.value, updated);
		assert.equal(await deliverEnquiry(enquiry, token, state.inbox), id);
		assert.equal(sends, 0, "owner triage must not restore a failed delivery claim or resend accepted mail");
	}
});

test("a counter update failure is logged without rejecting a durably saved and mailed enquiry", async () => {
	let sends = 0;
	const state = fixture(async () => { sends++; });
	state.forms.beforeWrite = () => { throw new Error("Private database details"); };
	const id = await deliverEnquiry(enquiry, token, state.inbox);
	assert.equal(sends, 1);
	assert.equal(state.submissions.rows.get(id)!.value.deliveryState, "sent");
	assert.equal(state.errors.length, 1);
	assert.match(state.errors[0]!, /counter/i);
	assert.doesNotMatch(state.errors[0]!, /Private database details/);
});

test("initial inbox definitions do not enable additional mail or automatic deletion", () => {
	const forms = initialEnquiryForms("2026-10-07T12:00:00Z");
	assert.deepEqual(forms.map(({ id }) => id).sort(), Object.values(ENQUIRY_FORM_IDS).sort());
	for (const { form } of forms) {
		assert.equal(form.status, "active");
		assert.deepEqual(form.settings.notifyEmails, []);
		assert.equal(form.settings.digestEnabled, false);
		assert.equal(form.settings.autoresponder, undefined);
		assert.equal(form.settings.webhookUrl, undefined);
		assert.equal(form.settings.retentionDays, 0);
		assert.equal(form.settings.spamProtection, "honeypot");
		assert.deepEqual(form.pages.flatMap((page) => page.fields).filter((field) => field.required).map((field) => field.name).sort(), ["email", "name"]);
	}
});

const credential = randomBytes(32).toString("hex");
const verifier = createHash("sha256").update(credential).digest("hex");
const alex = {
	agent_id: alexAgentId, conversation_id: "conv_synthetic_01", confirmed: true,
	intent: "consultation", name: "Robin Lee", email: "robin+web@example.com",
};

// Simulate the old call sites, which supplied a trailing counter. An accepted
// request must remain unmeasured even if one of those callers is restored.
type ToolWithProbe<Args extends unknown[]> = (...args: [...Args, count?: CountOutcome]) => Promise<Response>;
const enquiryWithProbe: ToolWithProbe<Parameters<typeof handleAlexEnquiry>> = handleAlexEnquiry;

async function submit(inbox: EnquiryInbox, changes: Record<string, unknown> = {}, key = credential, count?: CountOutcome) {
	const request = new Request("https://lakefrontdigital.io/api/alex/enquiry", {
		method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
		body: JSON.stringify({ ...alex, ...changes }),
	});
	const response = await enquiryWithProbe(request, verifier, async () => inbox, count);
	assert.match(response.headers.get("cache-control")!, /no-store/);
	const body = await response.text();
	assert.doesNotMatch(body, /@|Robin|conv_synthetic/);
	return JSON.parse(body).status;
}

test("Alex rejects missing consent, interrupted intake, bad contact details and invalid authentication before persistence", async () => {
	const state = fixture();
	for (const key of ["", verifier, credential.slice(1)]) assert.equal(await submit(state.inbox, {}, key), "unauthorized");
	for (const changes of [{ agent_id: "another" }, { conversation_id: "" }]) {
		assert.equal(await submit(state.inbox, changes), "invalid_context");
	}
	for (const confirmed of [undefined, false, "true", null]) {
		assert.equal(await submit(state.inbox, { confirmed }), "permission_required");
	}
	for (const changes of [{ name: "" }, { email: "robin at example dot com" }, { email: "x@example.org\r\nBcc: x" },
		{ name: "a".repeat(121) }, { phone: "555" }, { preference: "phone" }, { intent: "book" }, { intent: "__proto__" }]) {
		assert.equal(await submit(state.inbox, changes), "invalid_fields");
	}
	assert.equal(state.submissions.rows.size, 0);
});

test("Alex saves the verified address in the consultation inbox and ignores caller-supplied routing", async () => {
	const sends: Enquiry[] = [];
	const state = fixture(async (enquiry) => { sends.push(enquiry); });
	assert.equal(await submit(state.inbox, { page: "/contact", subject: "fake", email: "robin.plus@example.com" }), "submitted");
	assert.equal(sends.length, 1);
	assert.equal(sends[0].email, "robin.plus@example.com");
	assert.equal(sends[0].phone, "");
	assert.equal(sends[0].page, "/consultation");
	assert.equal(sends[0].subject, "Website Consultation via Alex");
	const [saved] = state.submissions.rows.values();
	assert.equal(saved.value.formId, ENQUIRY_FORM_IDS.consultation);
	assert.equal(saved.value.deliveryState, "sent");
	assert.equal(JSON.stringify(saved).includes(alex.conversation_id), false);
});

test("an approved brief for an existing booking preserves the marker in the consultation inbox", async () => {
	const state = fixture();
	const notes = "Already booked via Cal.com. Discuss an online store.";
	assert.equal(await submit(state.inbox, { notes }), "submitted");
	const [saved] = state.submissions.rows.values();
	assert.equal(saved.value.formId, "lakefront-website-consultation");
	assert.equal(saved.value.data.notes, notes);
});

test("Alex saves a project or a personal reply in the project inbox with optional fields", async () => {
	const state = fixture();
	for (const intent of ["project", "follow_up"]) {
		const fields = { intent, conversation_id: "conv_synthetic_" + intent, preference: "phone", phone: "+13125550142",
			website: "example.org", timeline: "Spring", notes: "Blue Bakery needs hosting. Budget undecided." };
		assert.equal(await submit(state.inbox, fields), "submitted");
	}
	assert.equal(state.submissions.rows.size, 2);
	for (const { value } of state.submissions.rows.values()) {
		assert.equal(value.formId, ENQUIRY_FORM_IDS.project);
		assert.equal(value.data.timeline, "Spring");
		assert.equal(value.data.website, "example.org");
		assert.match(String(value.data.notes), /Preferred reply by phone.\nPhone: \+13125550142\nBlue Bakery/);
	}
});

test("a caller's confirmed number doesn't have to fit the web form's US format", async () => {
	const state = fixture();
	const fields = { intent: "follow_up", preference: "phone", phone: "+44 20 7946 0958" };
	assert.equal(await submit(state.inbox, fields), "submitted");
	const [saved] = state.submissions.rows.values();
	assert.match(String(saved.value.data.notes), /Phone: \+44 20 7946 0958/);
});

test("a repeated or rephrased Alex tool call never sends a second enquiry or overwrites confirmed fields", async () => {
	let sends = 0;
	const gate = deferred();
	const started = deferred();
	const state = fixture(async () => { sends++; started.resolve(); await gate.promise; });
	const first = submit(state.inbox);
	await started.promise;
	assert.equal(await submit(state.inbox), "saved_notification_unconfirmed");
	gate.resolve();
	assert.equal(await first, "submitted");
	assert.equal(await submit(state.inbox), "submitted");
	assert.equal(await submit(state.inbox, { notes: "Different brief" }), "previous_request_unchanged");
	assert.equal(await submit(state.inbox, { email: "someone@example.org" }), "previous_request_unchanged");
	assert.equal(sends, 1);
	assert.equal(state.submissions.rows.size, 1);
});

test("Alex distinguishes failed inbox storage from a persisted request with a failed email alert", async () => {
	const broken = fixture();
	broken.submissions.beforeWrite = () => { throw new Error("offline"); };
	assert.equal(await submit(broken.inbox), "unconfirmed");
	assert.equal(broken.submissions.rows.size, 0);
	const state = fixture(async () => { throw new Error("mail unavailable"); });
	assert.equal(await submit(state.inbox), "saved_notification_unconfirmed");
	const [saved] = state.submissions.rows.values();
	assert.equal(saved.value.deliveryState, "failed");
	let retries = 0;
	state.inbox.send = async () => { retries++; };
	assert.equal(await submit(state.inbox), "saved_notification_unconfirmed");
	assert.equal(retries, 0);
	assert.equal(state.submissions.rows.size, 1);
});

import { handleAlexBooking, consultationEvent, type Attempt } from "../src/lib/alex-booking.ts";

const bookingWithProbe: ToolWithProbe<Parameters<typeof handleAlexBooking>> = handleAlexBooking;

function bookingFixture(count?: CountOutcome) {
	const secret = randomBytes(32).toString("hex");
	const verifier = createHash("sha256").update(secret).digest("hex");
	const ledger = new MemoryStorage<Attempt>();
	const attendee = { name: "Synthetic Visitor", email: "test+site@example.invalid", timeZone: "America/Chicago" };
	const start = "2027-01-12T16:00:00.000Z";
	const body = { attendee, start, localTime: "2027-01-12T10:00", confirmed: true, conversation_id: "conv_synthetic_12345",
		agent_id: alexAgentId, eventTypeId: consultationEvent };
	const state = {
		reads: 0, writes: 0, slot: start as string | undefined, timeout: false, replyCode: 200,
		redirects: [] as (RequestRedirect | undefined)[], redirectAt: "" as "" | "slots" | "booking",
		data: { status: "accepted", eventTypeId: consultationEvent, attendees: [attendee], start, end: "2027-01-12T16:30:00.000Z" },
	};
	const send = async (url: string | URL | Request, init?: RequestInit) => {
		state.redirects.push(init?.redirect);
		if (init?.method !== "POST") {
			state.reads++;
			assert.match(String(url), /^https:\/\/api\.cal\.com\/v2\/slots\?/);
			assert.equal(JSON.stringify(init).includes(secret), false);
			if (state.redirectAt === "slots") return Response.redirect("https://example.invalid/slots", 302);
			return Response.json({ status: "success", data: state.slot ? { date: [{ start: state.slot }] } : {} });
		}
		state.writes++;
		assert.equal(String(url), "https://api.cal.com/v2/bookings");
		assert.deepEqual(Object.keys(JSON.parse(String(init.body))).sort(), ["attendee", "eventTypeId", "start"]);
		if (state.redirectAt === "booking") return Response.redirect("https://example.invalid/booking", 307);
		if (state.timeout) throw new Error("timeout");
		return Response.json({ status: "success", data: state.data }, { status: state.replyCode });
	};
	async function invoke(changes: Record<string, unknown> = {}, auth = secret) {
		const request = new Request("https://example.invalid/api/alex/booking", {
			method: "POST", headers: { Authorization: "Bearer " + auth, "Content-Type": "application/json" },
			body: JSON.stringify({ ...body, ...changes }),
		});
		const response = await bookingWithProbe(request, verifier, async () => ledger, send as typeof fetch, Date.parse("2026-12-01T12:00:00Z"), count);
		return await response.json() as { status: string; data?: { status: string } };
	}
	return { state, body, ledger, invoke };
}

test("booking rejects wrong context, missing consent, invalid attendee, past or ambiguous time before network access", async () => {
	const { state, body, invoke } = bookingFixture();
	assert.equal((await invoke({}, "bad")).status, "unauthorized");
	for (const change of [{ confirmed: false }, { agent_id: "other" }, { conversation_id: "bad" }, { eventTypeId: 0 },
		{ start: "2020-01-12T16:00:00Z" }, { localTime: "2027-01-12T16:00" },
		{ start: "2027-03-14T08:30:00Z", localTime: "2027-03-14T02:30" },
		{ attendee: { ...body.attendee, timeZone: "Central" } }, { attendee: { ...body.attendee, email: "missing" } }]) {
		assert.notEqual((await invoke(change)).status, "success");
	}
	assert.equal(state.reads + state.writes, 0);
});

test("a single accepted appointment is safe across concurrent retries and new sessions", async () => {
	const { state, ledger, invoke } = bookingFixture();
	await Promise.all([invoke(), invoke(), invoke()]);
	assert.equal((await invoke()).data?.status, "accepted");
	assert.equal((await invoke({ conversation_id: "conv_synthetic_second" })).status, "previous_attempt");
	assert.equal(state.writes, 1);
	assert.equal(JSON.stringify([...ledger.rows]).includes("example.invalid"), false);
});

test("the Worker returns calendar redirects for review without forwarding attendee data or retrying", async () => {
	for (const step of ["slots", "booking"] as const) {
		const { state, invoke } = bookingFixture();
		state.redirectAt = step;
		assert.equal((await invoke()).status, "unconfirmed");
		assert.equal((await invoke()).status, "unconfirmed");
		assert.deepEqual(state.redirects, step === "slots" ? ["manual"] : ["manual", "manual"]);
		assert.equal(state.reads, 1);
		assert.equal(state.writes, step === "slots" ? 0 : 1);
	}
});

test("provider uncertainty, pending decisions and mismatches never confirm or repeat a booking", async () => {
	for (const variation of ["timeout", "pending", "awaiting_host", "duration", "time", "attendee", "event", "http"]) {
		const { state, invoke } = bookingFixture();
		if (variation === "timeout") state.timeout = true;
		if (variation === "pending" || variation === "awaiting_host") state.data.status = variation;
		if (variation === "duration") state.data.end = "2027-01-12T17:00:00Z";
		if (variation === "time") state.data.start = "2027-01-12T16:30:00Z";
		if (variation === "attendee") state.data.attendees = [];
		if (variation === "event") state.data.eventTypeId++;
		if (variation === "http") state.replyCode = 500;
		for (let i = 0; i < 2; i++) {
			const result = await invoke();
			assert.notEqual(result.data?.status, "accepted");
			if (variation === "pending" || variation === "awaiting_host") assert.equal(result.data?.status, "pending");
		}
		assert.equal(state.writes, 1);
	}
});

test("no available slots makes zero writes and a newly selected offset is checked again", async () => {
	const { state, invoke } = bookingFixture();
	state.slot = undefined;
	assert.equal((await invoke()).status, "conflict");
	assert.equal(state.writes, 0);
	state.slot = "2027-07-12T10:00:00-05:00";
	state.data.start = "2027-07-12T15:00:00Z";
	state.data.end = "2027-07-12T15:30:00Z";
	assert.equal((await invoke({ start: state.data.start, localTime: "2027-07-12T10:00" })).data?.status, "accepted");
	assert.equal(state.writes, 1);
});

test("both daylight saving overlaps use the selected instant, never a guessed offset", async () => {
	for (const hour of ["06", "07"]) {
		const { state, invoke } = bookingFixture();
		state.slot = state.data.start = "2027-11-07T" + hour + ":30:00Z";
		state.data.end = new Date(Date.parse(state.data.start) + 1800000).toISOString();
		assert.equal((await invoke({ start: state.slot, localTime: "2027-11-07T01:30" })).data?.status, "accepted");
	}
});

test("only the first non-spam insert counts, even when an alert fails or changes are retried", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = row => totals.push(row);
	let first = true;
	const { inbox } = fixture(async () => {
		if (first) { first = false; throw new Error("mail unavailable"); }
	});
	await deliverEnquiry(enquiry, token, inbox, true, count);
	await deliverEnquiry(enquiry, token, inbox, false, count);
	assert.deepEqual(totals, []);
	const next = crypto.randomUUID();
	await deliverEnquiry(enquiry, next, inbox, false, count, true);
	await deliverEnquiry(enquiry, next, inbox, false, count, true);
	const consult = { ...enquiry, page: "/consultation/" };
	await Promise.all([1, 2, 3].map(() => deliverEnquiry(consult, token, inbox, false, count)));
	assert.deepEqual(totals, [
		["review_saved", "contact", "server", "write", "unknown"],
		["alert_failed", "contact", "server", "write", "unknown"],
		["form_saved", "consultation", "server", "meet", "unknown"],
	]);
});

test("direct Alex bookings and approved briefs deliver once without any conversion events", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = row => totals.push(row);
	const { invoke, body, state } = bookingFixture(count);
	const { inbox, submissions } = fixture();
	await Promise.all([invoke(), invoke(), invoke()]);
	assert.equal((await invoke()).data?.status, "accepted");
	assert.equal(state.writes, 1);
	const fields = { conversation_id: body.conversation_id, notes: "Already booked via Cal.com. Example project." };
	await submit(inbox, { ...fields, confirmed: false }, credential, count);
	assert.equal(await submit(inbox, fields, credential, count), "submitted");
	assert.equal(await submit(inbox, fields, credential, count), "submitted");
	await submit(inbox, { ...fields, notes: "Different" }, credential, count);
	assert.equal(submissions.rows.size, 1);
	assert.deepEqual(totals, []);
});

test("the shared inbox drops even a miswired counter for direct Alex saves and notification failures", async () => {
	for (const fails of [true, false]) {
		const totals: OutcomeCount[] = [];
		const { inbox, submissions } = fixture(async () => { if (fails) throw new Error("mail unavailable"); });
		const direct = deliverEnquiry(enquiry, { alexConversationId: alex.conversation_id }, inbox, false,
			row => totals.push(row), true);
		if (fails) await assert.rejects(direct, /mail unavailable/);
		else await direct;
		assert.equal([...submissions.rows.values()][0].value.deliveryState, fails ? "failed" : "sent");
		assert.deepEqual(totals, []);
	}
});

test("declined, pending, mismatched and uncertain Alex bookings never contribute attempts or confirmations", async () => {
	for (const scenario of ["pending", "timeout", "no_match", "conflict"]) {
		const totals: OutcomeCount[] = [];
		const { state, invoke } = bookingFixture(row => totals.push(row));
		await invoke({ confirmed: false });
		assert.equal(totals.length, 0);
		if (scenario === "pending") state.data.status = "pending";
		if (scenario === "timeout") state.timeout = true;
		if (scenario === "no_match") state.data.attendees = [];
		if (scenario === "conflict") state.slot = undefined;
		await invoke();
		await invoke();
		assert.deepEqual(totals, []);
	}
});

test("a counter failure cannot turn a saved request or a verified appointment into a retry", async () => {
	const unavailable = () => { throw new Error("count unavailable"); };
	const { inbox, submissions } = fixture();
	await deliverEnquiry(enquiry, token, inbox, false, unavailable);
	assert.equal([...submissions.rows.values()][0].value.deliveryState, "sent");
	assert.equal(await submit(inbox, {}, credential, unavailable), "submitted");
	const { invoke } = bookingFixture(unavailable);
	assert.equal((await invoke()).data?.status, "accepted");
});

const syntheticSpamNotes = "READ THE NEWS AND XPRESS CONFIDENCE IN $50,000,000 PER MONTH https://example.invalid/promo";

test("a second new public submission from the same normalized sender and form inside 10 minutes is held without mail or counts", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });

	const firstId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
	state.clock.now += 60_000;
	const repeatToken = crypto.randomUUID();
	const repeatEnquiry = { ...enquiry, email: "  JORDAN@Example.COM ", timeline: "Just exploring" };
	const secondId = await deliverEnquiry(repeatEnquiry, repeatToken, state.inbox, false, count, true);

	assert.notEqual(secondId, firstId);
	assert.equal(sends, 1);
	assert.deepEqual(totals, [["form_saved", "contact", "server", "write", "unknown"]]);

	const first = state.submissions.rows.get(firstId)!.value;
	const second = state.submissions.rows.get(secondId)!.value;
	assert.equal(first.status, "new");
	assert.equal(first.deliveryState, "sent");
	assert.equal(second.status, "archived");
	assert.equal(second.deliveryState, "suppressed");
	assert.equal(second.data.email_notification, "Suppressed (spam check)");
	assert.deepEqual(second.meta, { ip: null, userAgent: null, referer: null, country: null });
	assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value.submissionCount, 2);

	// Triage and retries of the held record never resend or restore delivery or emit counts.
	const triaged = await updateEnquiryTriage(secondId, { status: "read", starred: true, notes: "Checked" }, state.submissions);
	assert.equal(triaged.deliveryState, "suppressed");
	assert.equal(await deliverEnquiry(repeatEnquiry, repeatToken, state.inbox, false, count, true), secondId);
	assert.equal(sends, 1);
	assert.deepEqual(totals, [["form_saved", "contact", "server", "write", "unknown"]]);

	// Guard storage contains only opaque keys/submission ids and injected clock timestamps.
	const key = await enquiryGuardKey(enquiry.email, ENQUIRY_FORM_IDS.project);
	const guard = state.guards.rows.get(key)!.value;
	assert.deepEqual(guard.entries, [{ id: firstId, at: Date.parse("2026-12-18T12:00:00Z") }]);
	assert.equal(JSON.stringify([...state.guards.rows]).includes("@"), false);
});

test("burst quota isolates forms, distinct senders, plus/dot addresses and resets at the 10-minute boundary", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });

	await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
	// Same sender on the other form (/consultation) is allowed inside the window.
	await deliverEnquiry({ ...enquiry, page: "/consultation", subject: "Website Consultation" }, crypto.randomUUID(), state.inbox, false, count);
	// Distinct sender, plus alias and dot variant on /contact remain independent.
	for (const email of ["other@example.com", "jordan+sales@example.com", "j.ordan@example.com"]) {
		await deliverEnquiry({ ...enquiry, email }, crypto.randomUUID(), state.inbox, false, count);
	}
	assert.equal(sends, 5);

	// 1ms before window expiry is still held; at the exact boundary the sender is allowed again.
	state.clock.now += ENQUIRY_GUARD_WINDOW_MS - 1;
	const stillHeldId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
	assert.equal(state.submissions.rows.get(stillHeldId)!.value.deliveryState, "suppressed");
	assert.equal(sends, 5);

	state.clock.now += 1;
	const allowedAfterId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
	assert.equal(state.submissions.rows.get(allowedAfterId)!.value.deliveryState, "sent");
	assert.equal(sends, 6);
	const key = await enquiryGuardKey(enquiry.email, ENQUIRY_FORM_IDS.project);
	assert.deepEqual(state.guards.rows.get(key)!.value.entries, [{ id: allowedAfterId, at: state.clock.now }]);
	assert.equal(totals.length, 6);
});

test("same-id retries after insert or send failure pass the guard, while a changed payload with the same token is quota-checked", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	let failInsert = true;
	let failFirstSend = true;
	const state = fixture(async () => {
		sends++;
		if (failFirstSend) {
			failFirstSend = false;
			throw new Error("Transient provider failure");
		}
	});
	state.submissions.beforeWrite = (_id, expectedRevision) => {
		if (failInsert && expectedRevision === null) throw new Error("Transient insert failure");
	};

	// Insert fails after claiming the guard slot; same-id retry still succeeds.
	await assert.rejects(deliverEnquiry(enquiry, token, state.inbox, false, count), /Transient insert failure/);
	assert.equal(sends, 0);
	assert.deepEqual(totals, []);

	failInsert = false;
	const savedId = await deliverEnquiry(enquiry, token, state.inbox, false, count);
	assert.equal(state.submissions.rows.get(savedId)!.value.deliveryState, "failed");
	assert.deepEqual(totals, [
		["form_saved", "contact", "server", "write", "unknown"],
		["alert_failed", "contact", "server", "write", "unknown"],
	]);

	// Retry of the failed notification succeeds without touching the quota or counting again.
	assert.equal(await deliverEnquiry(enquiry, token, state.inbox, false, count), savedId);
	assert.equal(state.submissions.rows.get(savedId)!.value.deliveryState, "sent");
	assert.equal(sends, 2);

	// Duplicate POST after sent returns the saved id without sending or counting.
	assert.equal(await deliverEnquiry(enquiry, token, state.inbox, false, count), savedId);
	assert.equal(sends, 2);

	// Changing the payload (e.g. rotating timeline) with the same token creates a new id and is held by the quota.
	const rotated = { ...enquiry, timeline: "In 3–6 months" };
	const rotatedId = await deliverEnquiry(rotated, token, state.inbox, false, count);
	assert.notEqual(rotatedId, savedId);
	assert.equal(state.submissions.rows.get(rotatedId)!.value.deliveryState, "suppressed");
	assert.equal(state.submissions.rows.get(rotatedId)!.value.status, "archived");
	assert.equal(sends, 2);
	assert.equal(totals.length, 2);
});

test("a content-held spam burst consumes the sender quota so follow-up clean messages are also held without mail or counts", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });

	const burst: Array<[string, string]> = [
		["In 3–6 months", syntheticSpamNotes],
		["Just exploring", ""],
		["In 1–3 months", ""],
		["In 1–3 months", syntheticSpamNotes],
		["In 3–6 months", ""],
	];
	for (const [timeline, notes] of burst) {
		const id = await deliverEnquiry(
			{ ...enquiry, name: "Synthetic Sender", email: "burst@example.invalid", timeline, notes },
			crypto.randomUUID(),
			state.inbox,
			false,
			count,
		);
		const saved = state.submissions.rows.get(id)!.value;
		assert.equal(saved.status, "archived");
		assert.equal(saved.deliveryState, "suppressed");
		assert.equal(saved.data.email_notification, "Suppressed (spam check)");
	}
	assert.equal(sends, 0);
	assert.deepEqual(totals, []);
	assert.equal(state.submissions.rows.size, 5);
	assert.equal(state.forms.rows.get(ENQUIRY_FORM_IDS.project)!.value.submissionCount, 5);
});

test("a honeypot hit does not consume the sender quota for a later genuine submission", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });

	const trapId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, true, count);
	assert.equal(state.submissions.rows.get(trapId)!.value.deliveryState, "suppressed");
	assert.equal(state.guards.rows.size, 0);

	const genuineId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
	assert.equal(state.submissions.rows.get(genuineId)!.value.deliveryState, "sent");
	assert.equal(state.submissions.rows.get(genuineId)!.value.status, "new");
	assert.equal(sends, 1);
	assert.deepEqual(totals, [["form_saved", "contact", "server", "write", "unknown"]]);
});

test("concurrent different-token submissions for the same sender allow one and hold the other under guard CAS conflicts", { timeout: 2000 }, async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });
	const bothRead = deferred();
	let emptyReads = 0;
	state.guards.beforeReadReturn = async (_id, value) => {
		if (value !== undefined) return;
		if (++emptyReads === 2) bothRead.resolve();
		await bothRead.promise;
	};

	const [idA, idB] = await Promise.all([
		deliverEnquiry({ ...enquiry, timeline: "This month" }, crypto.randomUUID(), state.inbox, false, count),
		deliverEnquiry({ ...enquiry, timeline: "Just exploring" }, crypto.randomUUID(), state.inbox, false, count),
	]);
	assert.equal(emptyReads, 2);
	const states = [
		state.submissions.rows.get(idA)!.value.deliveryState,
		state.submissions.rows.get(idB)!.value.deliveryState,
	].sort();
	assert.deepEqual(states, ["sent", "suppressed"]);
	assert.equal(sends, 1);
	assert.deepEqual(totals, [["form_saved", "contact", "server", "write", "unknown"]]);
});

test("missing, throwing or conflicted guard storage fails open for genuine leads, still holds content spam, and logs sanitized text", async () => {
	const scenarios: Array<[string, EnquiryInbox["guards"]]> = [
		["missing", undefined],
		["throwing", {
			getVersioned: async () => { throw new Error("PRIVATE_DB_DETAIL jordan@example.com"); },
			compareAndSet: async () => { throw new Error("PRIVATE_DB_DETAIL"); },
		}],
		["conflicted", {
			getVersioned: async () => null,
			compareAndSet: async () => ({ applied: false }),
		}],
	];

	for (const [label, guards] of scenarios) {
		const totals: OutcomeCount[] = [];
		const count: CountOutcome = (row) => totals.push(row);
		let sends = 0;
		const state = fixture(async () => { sends++; });
		state.inbox.guards = guards;

		const genuineId = await deliverEnquiry(enquiry, crypto.randomUUID(), state.inbox, false, count);
		assert.equal(state.submissions.rows.get(genuineId)!.value.deliveryState, "sent", label);
		assert.equal(sends, 1, label);
		assert.deepEqual(totals, [["form_saved", "contact", "server", "write", "unknown"]], label);

		const spamId = await deliverEnquiry({ ...enquiry, notes: syntheticSpamNotes }, crypto.randomUUID(), state.inbox, false, count);
		assert.equal(state.submissions.rows.get(spamId)!.value.deliveryState, "suppressed", label);
		assert.equal(state.submissions.rows.get(spamId)!.value.status, "archived", label);
		assert.equal(sends, 1, label);
		assert.equal(totals.length, 1, label);

		assert.deepEqual(state.errors, ["spam guard unavailable", "spam guard unavailable"], label);
		for (const message of state.errors) {
			assert.doesNotMatch(message, /PRIVATE_DB_DETAIL|jordan@example\.com|example\.invalid/);
		}
	}
});

test("direct Alex bypasses content screening and burst quota without counts, while reviewed web saves screen normally", async () => {
	const totals: OutcomeCount[] = [];
	const count: CountOutcome = (row) => totals.push(row);
	let sends = 0;
	const state = fixture(async () => { sends++; });

	// Two rapid direct Alex conversations from the same email with spam-shaped notes both deliver normally.
	assert.equal(await submit(state.inbox, {
		intent: "project",
		conversation_id: "conv_synthetic_spam_01",
		notes: syntheticSpamNotes,
	}, credential, count), "submitted");
	assert.equal(await submit(state.inbox, {
		intent: "project",
		conversation_id: "conv_synthetic_spam_02",
		notes: "Check https://one.example.invalid and https://two.example.invalid",
	}, credential, count), "submitted");
	assert.equal(sends, 2);
	assert.equal(state.guards.rows.size, 0);
	assert.deepEqual(totals, []);
	for (const { value } of state.submissions.rows.values()) {
		assert.equal(value.status, "new");
		assert.equal(value.deliveryState, "sent");
	}

	// Alex-reviewed web submission with genuine content counts once as review_saved; held content emits nothing.
	const reviewedSpamId = await deliverEnquiry(
		{ ...enquiry, email: "reviewed-spam@example.invalid", notes: syntheticSpamNotes },
		crypto.randomUUID(),
		state.inbox,
		false,
		count,
		true,
	);
	assert.equal(state.submissions.rows.get(reviewedSpamId)!.value.deliveryState, "suppressed");
	assert.deepEqual(totals, []);

	const reviewedOkId = await deliverEnquiry(
		{ ...enquiry, email: "reviewed-ok@example.invalid", notes: "Discussed hosting for https://example.invalid/site." },
		crypto.randomUUID(),
		state.inbox,
		false,
		count,
		true,
	);
	assert.equal(state.submissions.rows.get(reviewedOkId)!.value.deliveryState, "sent");
	assert.deepEqual(totals, [["review_saved", "contact", "server", "write", "unknown"]]);
});
