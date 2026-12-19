import type { StorageCollection } from "emdash";
import type { Enquiry } from "./enquiry-data.ts";
import { ENQUIRY_PLUGIN_ID } from "./enquiry-forms.ts";

export const ENQUIRY_GUARD_WINDOW_MS = 10 * 60_000;
export const ENQUIRY_GUARD_MAX_PER_SENDER = 1;
export const ENQUIRY_GUARD_COLLECTION = "enquiry_guards";
export const ENQUIRY_CONTENT_HOLD_SCORE = 3;
export const ENQUIRY_GUARD_RETENTION_MS = 24 * 60 * 60_000;

const ENQUIRY_GUARD_MAX_STORED_ENTRIES = 20;

const URL_PATTERN = /(?:https?:\/\/[^\s"'<>“”‘’]+|(?<![\p{L}\p{N}._-])www\.[\p{L}\p{N}][^\s"'<>“”‘’]*)/giu;
const WORD_PATTERN = /\p{L}+(?:['’]\p{L}+)*/gu;
const ALL_CAPS_WORD = /^\p{Lu}+$/u;
const MONEY_AMOUNT_PATTERN =
	/(?:(?:US)?\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|b|thousand|million|billion))?\b|\bUSD\s?\$?\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|b|thousand|million|billion))?\b|\b\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|b|thousand|million|billion))?\s?(?:USD|dollars?)\b)/i;
const RECURRING_MONEY_PATTERN =
	/\b(?:per\s+(?:month|week|day|year)|million|billion)\b|\/\s*(?:month|week|day|year|mo|wk|yr)\b/i;
const PROMO_MONEY_PATTERN =
	/\b(?:earn|earnings|income|profit|profits|guaranteed|act\s+now|limited\s+time|work\s+from\s+home)\b/i;

export interface EnquiryContentAssessment {
	held: boolean;
	score: number;
	signals: string[];
}

export interface EnquiryGuardEntry {
	id: string;
	at: number;
}

export interface EnquiryGuard {
	entries: EnquiryGuardEntry[];
}

export type EnquiryGuardStorage = Pick<StorageCollection<EnquiryGuard>, "getVersioned" | "compareAndSet">;

/** Deterministic, side-effect-free content screen over normalized public enquiry notes. */
export function assessPublicEnquiryContent(enquiry: Pick<Enquiry, "notes">): EnquiryContentAssessment {
	const notes = enquiry.notes ?? "";
	if (!notes) return { held: false, score: 0, signals: [] };

	let score = 0;
	const signals: string[] = [];

	const links = notes.match(URL_PATTERN)?.length ?? 0;
	if (links >= 2) {
		score += 3;
		signals.push("multiple_links");
	} else if (links === 1) {
		score += 1;
		signals.push("link");
	}

	const prose = notes.replace(URL_PATTERN, " ");
	const words = (prose.match(WORD_PATTERN) ?? [])
		.map((word) => word.replace(/[^\p{L}]/gu, ""))
		.filter((letters) => letters.length >= 2);
	if (words.length >= 5) {
		const allCapsWords = words.filter((letters) => letters.length >= 3 && ALL_CAPS_WORD.test(letters)).length;
		const upperLetters = prose.match(/\p{Lu}/gu)?.length ?? 0;
		const allLetters = prose.match(/\p{L}/gu)?.length ?? 0;
		if (allCapsWords / words.length >= 0.6 || (allLetters > 0 && upperLetters / allLetters >= 0.6)) {
			score += 2;
			signals.push("shouting");
		}
	}

	if (MONEY_AMOUNT_PATTERN.test(prose) && (RECURRING_MONEY_PATTERN.test(prose) || PROMO_MONEY_PATTERN.test(prose))) {
		score += 1;
		signals.push("money_promise");
	}

	return { held: score >= ENQUIRY_CONTENT_HOLD_SCORE, score, signals };
}

/** Hash normalized sender email and destination form ID without storing raw contact details. */
export async function enquiryGuardKey(email: string, formId: string): Promise<string> {
	const payload = JSON.stringify(["enquiry-guard-v1", email.trim().toLowerCase(), formId]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
	return `enquiry-guard:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** Atomically claim one burst-quota slot for a new public submission; callers fail open on "unavailable". */
export async function claimPublicEnquirySlot(
	guards: EnquiryGuardStorage | undefined,
	input: {
		id: string;
		key: string;
		now?: number;
		windowMs?: number;
		maxPerSender?: number;
	},
): Promise<"allow" | "hold" | "unavailable"> {
	if (!guards) return "unavailable";
	const now = input.now ?? Date.now();
	const windowMs = input.windowMs ?? ENQUIRY_GUARD_WINDOW_MS;
	const maxPerSender = input.maxPerSender ?? ENQUIRY_GUARD_MAX_PER_SENDER;
	const cutoff = now - windowMs;
	try {
		for (let attempt = 0; attempt < 5; attempt++) {
			const current = await guards.getVersioned(input.key);
			const rawEntries = Array.isArray(current?.value?.entries) ? current.value.entries : [];
			const entries = rawEntries.filter(
				(entry): entry is EnquiryGuardEntry =>
					Boolean(entry) &&
					typeof entry.id === "string" &&
					typeof entry.at === "number" &&
					Number.isFinite(entry.at) &&
					entry.at > cutoff,
			);
			if (entries.some((entry) => entry.id === input.id)) return "allow";
			if (entries.length >= maxPerSender) return "hold";
			const next = [...entries, { id: input.id, at: now }].slice(-ENQUIRY_GUARD_MAX_STORED_ENTRIES);
			const result = await guards.compareAndSet(input.key, current?.revision ?? null, { entries: next });
			if (result.applied) return "allow";
		}
		return "unavailable";
	} catch {
		return "unavailable";
	}
}

/** Remove short-lived sender guard rows older than ENQUIRY_GUARD_RETENTION_MS during hourly maintenance. */
export async function expireEnquiryGuards(db: D1Database, scheduledTime: number): Promise<void> {
	try {
		const present = await db
			.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_plugin_storage'")
			.first();
		if (!present) return;
		const cutoff = new Date(scheduledTime - ENQUIRY_GUARD_RETENTION_MS).toISOString();
		await db
			.prepare(
				"DELETE FROM _plugin_storage WHERE plugin_id = ? AND collection = ? AND replace(COALESCE(updated_at, created_at), ' ', 'T') <= ?",
			)
			.bind(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, cutoff)
			.run();
	} catch {
		console.error("[enquiry] guard cleanup unavailable");
	}
}
