// Monitor durable outcomes independently of the conversational evaluation.
// Only aggregate counts leave the database. A warning must never trigger a resend.
export const reviewQuery = `
	SELECT count(*) AS unresolved
	FROM _plugin_storage
	WHERE plugin_id = 'emdash-forms' AND collection = 'submissions'
		AND json_extract(data, '$.data.subject') IN
			('Website Consultation via Alex', 'Project enquiry via Alex', 'Follow-up requested via Alex')
		AND json_extract(data, '$.status') = 'new'
		AND json_extract(data, '$.deliveryState') IN ('failed', 'sending')
		AND json_extract(data, '$.createdAt') <= ?`;

export async function checkAlexNotifications(db: D1Database, now: number) {
	try {
		const cutoff = new Date(now - 5 * 60_000).toISOString();
		const count = await db.prepare(reviewQuery).bind(cutoff).first<number>("unresolved");
		if (count) console.warn("[alex] pending owner review", { count });
	} catch {
		console.error("[alex] notification monitor unavailable");
	}
}
