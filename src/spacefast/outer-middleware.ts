import { defineMiddleware } from "astro:middleware";
import { prepareSpacefast } from "./prepare";

function onSpacefast() {
	return (globalThis as { __SPACEFAST__?: boolean }).__SPACEFAST__ === true;
}

export const onRequest = defineMiddleware(async (_context, next) => {
	if (!onSpacefast()) return next();
	try {
		await prepareSpacefast();
	} catch (error) {
		console.error("[spacefast] setup failed", error);
		return new Response("The site is still starting. Retry in a moment.", {
			status: 503,
			headers: {
				"cache-control": "no-store",
				"cloudflare-cdn-cache-control": "no-store",
				"retry-after": "1",
			},
		});
	}
	return next();
});
