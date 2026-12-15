import { outcomeCounter } from "../../../lib/metric-runtime";
import type { APIRoute } from "astro";
import { PluginStorageRepository } from "emdash";
import { getDb } from "emdash/runtime";
import { handleAlexBooking, type Attempt } from "../../../lib/alex-booking";
import { verifier } from "../../../lib/alex-verifier";
import { ENQUIRY_PLUGIN_ID } from "../../../lib/enquiry-forms";

export const prerender = false;

export const POST: APIRoute = ({ request, locals }) =>
	handleAlexBooking(request, verifier, async () => new PluginStorageRepository<Attempt>(
		locals.emdash?.db ?? await getDb(), ENQUIRY_PLUGIN_ID, "alex_booking_attempts", [],
	), fetch, Date.now(), outcomeCounter(request, !!locals.user, true));

export const ALL: APIRoute = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
