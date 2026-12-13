export interface AlexFields {
	intent: "consultation" | "project" | "follow_up";
	name?: string;
	email?: string;
	phone?: string;
	preference?: "phone" | "email";
	website?: string;
	timeline?: string;
	notes?: string;
}

export function isAlexIntent(value: unknown): value is AlexFields["intent"] {
	return value === "consultation" || value === "project" || value === "follow_up";
}

// Keep volunteered details visible even when the destination has no dedicated field for them.
export function alexNotes(fields: AlexFields, separateTimeline = true): string {
	const consultation = fields.intent === "consultation";
	return [
		fields.intent === "follow_up" && "Personal follow-up requested.",
		fields.preference && `Preferred reply by ${fields.preference}.`,
		!consultation && fields.phone && `Phone: ${fields.phone}`,
		consultation && fields.website && `Website: ${fields.website}`,
		(consultation || !separateTimeline) && fields.timeline && `Timeline: ${fields.timeline}`,
		fields.notes,
	].filter(Boolean).join("\n");
}
