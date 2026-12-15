// Offline, owner-review change set. Reads only a minimal JSON selection, never API credentials.
// The website cannot override this agent's greeting. Keep its procedures and permissions intact.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { alexAgentId } from "../../src/lib/elevenlabs.ts";

export const greeting = "Hi, I’m Alex, Lakefront Digital’s AI assistant. ElevenLabs records and transcribes this call. I can answer questions, help draft an enquiry for Henry or check consultation times. What would you like help with?";
export const guidance = [
	"Use the verified FAQ and website knowledge. A question needs no contact details. Show a requested service with show_service_page.",
	"If someone is unsure how to explain their project, ask one short question about what they want to change. Accept ordinary language and unknown budget, timing or technical requirements. Offer an editable draft for Henry. Do not require a complete brief.",
	"Ask whether they want a form to review. With permission, use show_enquiry_form with only the details they agreed to include. Only after link_shown, explain that the review link is beside the call controls. A link to a different page opens a new tab so the call can continue. The visitor chooses whether to open, edit and send it. Existing edits may remain. A draft has not been sent.",
	"If a link is unavailable, offer the written enquiry form or the consultation form. A request by email reserves no time. Never send a duplicate by voice. Follow the Consultation Scheduling and Verified Enquiries procedure for direct submissions and bookings. Checking slots, booking a time and sending a separate brief are distinct decisions.",
].join("\n");

const expectedPrompt = "241313fdc724e5313045803920cd257666a7130b4d0ec7366fbd6baeda9707a0";
const expectedGreeting = "Hi, I’m Alex, Lakefront Digital’s AI assistant. ElevenLabs records and transcribes this call. I can answer questions or help you book a free consultation with Henry. How can I help?";
export function prepareAgent(snapshot) {
	if (!snapshot.version || snapshot.first_message !== expectedGreeting || snapshot.widget?.start_call_text !== "Talk with Alex"
		|| typeof snapshot.prompt !== "string" || createHash("sha256").update(snapshot.prompt).digest("hex") !== expectedPrompt) {
		throw new Error("Alex has changed since the review. Compare the greeting, widget and instructions again.");
	}
	const prompt = snapshot.prompt.replace(/(?<=# Knowledge and tools\n)[\s\S]+?(?=\n\n# Guardrails)/, guidance);
	if (prompt === snapshot.prompt) throw new Error("Missing agent instruction section");
	return {
		status: "review_only",
		agent_id: alexAgentId,
		base_version: snapshot.version,
		changes: {
			"conversation_config.agent.first_message": greeting,
			"conversation_config.agent.prompt.prompt": prompt,
			"platform_settings.widget.start_call_text": "Start voice call",
		},
	};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (!process.argv[2]) throw new Error("Supply a local JSON snapshot. This command never contacts ElevenLabs.");
	console.log(JSON.stringify(prepareAgent(JSON.parse(readFileSync(process.argv[2], "utf8"))), null, 2));
}
