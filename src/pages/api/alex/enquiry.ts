import { outcomeCounter } from "../../../lib/metric-runtime";
import type { APIRoute } from "astro";
import { handleAlexEnquiry } from "../../../lib/alex-enquiry";
import { openEnquiryInbox } from "../../../lib/open-enquiry-inbox";

import { verifier } from "../../../lib/alex-verifier";

export const prerender = false;

export const POST: APIRoute = ({ request, locals, url }) =>
	handleAlexEnquiry(request, verifier, () => openEnquiryInbox(locals, url.origin), outcomeCounter(request, !!locals.user, true));

export const ALL: APIRoute = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
