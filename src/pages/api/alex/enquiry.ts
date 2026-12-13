import type { APIRoute } from "astro";
import { handleAlexEnquiry } from "../../../lib/alex-enquiry";
import { openEnquiryInbox } from "../../../lib/open-enquiry-inbox";

export const prerender = false;

// Only a SHA-256 verifier lives here. The random bearer token stays in ElevenLabs workspace secrets.
const verifier = "583fe0a7531fd9594dd9b8e6ee1954b35334bb9de4e27f371994ad85fbb7a4c4";

export const POST: APIRoute = ({ request, locals, url }) =>
	handleAlexEnquiry(request, verifier, () => openEnquiryInbox(locals, url.origin));

export const ALL: APIRoute = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
