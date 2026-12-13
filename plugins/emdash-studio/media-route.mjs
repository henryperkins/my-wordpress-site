import { hasPermission } from "@emdash-cms/auth";
import { z } from "zod";
import { mediaFailure, readImage, readImages } from "./media-reader.mjs";

const ref = z.string().regex(/^[a-zA-Z0-9_-]{1,256}$/);
const input = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("recent") }),
	z.strictObject({ action: z.literal("more"), ref }),
	z.strictObject({ action: z.literal("details"), ref }),
]);
const cursor = z.string().min(1).max(2048);
const pageTarget = z.object({
	kind: z.literal("page"),
	page: z.int().min(2).max(5),
	cursor,
	// Only the adapter sees the history. The fixed two-page demo doesn't need it.
	seen: z.array(cursor).max(4).optional(),
});
const itemTarget = z.object({ kind: z.literal("item"), id: z.string().min(1).max(128) });

export function mediaSource(assistant) {
	return assistant?.source === "example" && typeof assistant.media === "function" ? "example" : null;
}

async function display({ id, ...fields }, adapter, context) {
	const bytes = new TextEncoder().encode(JSON.stringify([context.source, id]));
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	const key = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
	const selection = await adapter.issue(context, { kind: "item", id });
	return { ...fields, key, ref: ref.parse(selection) };
}

async function load(assistant, context, command, signal, track) {
	const adapter = await assistant.media();
	let target;
	if (command.action !== "recent") {
		const schema = command.action === "more" ? pageTarget : itemTarget;
		const resolved = await adapter.resolve(context, command.ref, command.action === "more" ? "page" : "item");
		const checked = schema.safeParse(resolved);
		if (!checked.success) throw mediaFailure(409);
		target = checked.data;
	}
	signal.throwIfAborted();
	const session = await assistant.connect(context.userId);
	track(session?.client);
	signal.throwIfAborted();
	if (!session || session.userId !== context.userId) throw mediaFailure(401);
	const client = {
		listTools(params) {
			signal.throwIfAborted();
			return session.client.listTools(params);
		},
		callTool(params) {
			signal.throwIfAborted();
			return session.client.callTool(params);
		},
	};
	const source = context.source;
	if (target?.kind === "item") {
		const image = await readImage(client, target.id);
		return { source, item: await display(image, adapter, context) };
	}
	const { items, nextCursor, canInspect } = await readImages(client, target?.cursor);
	const page = target?.page ?? 1;
	const seen = target ? [...(target.seen ?? []), target.cursor] : [];
	const moreAvailable = nextCursor !== undefined;
	const nextRef =
		moreAvailable && page < 5 && !seen.includes(nextCursor)
			? ref.parse(
					await adapter.issue(context, {
						kind: "page",
						page: page + 1,
						cursor: nextCursor,
						...(seen.length ? { seen } : {}),
					}),
				)
			: null;
	return {
		source,
		items: await Promise.all(items.map((item) => display(item, adapter, context))),
		canInspect,
		nextRef,
		moreAvailable,
	};
}

export function mediaRoute(assistant) {
	return {
		methods: ["POST"],
		permission: "plugins:read",
		request: { body: "json", maxBytes: 1024 },
		input,
		async handler(ctx) {
			const userId = ctx.user?.id;
			if (!userId) throw mediaFailure(401);
			if (!hasPermission(ctx.user, "plugins:read") || !hasPermission(ctx.user, "media:read")) throw mediaFailure(403);
			const source = mediaSource(assistant);
			if (!source) throw mediaFailure(503);
			const context = { source, userId, site: new URL(ctx.request.url).origin, now: Date.now() };
			const controller = new AbortController();
			let client, timer;
			async function close() {
				const active = client;
				client = undefined;
				try {
					await active?.close();
				} catch {
					/* Never expose transport errors. */
				}
			}
			const deadline = new Promise((_, reject) => {
				timer = setTimeout(
					() => {
						controller.abort();
						reject(mediaFailure(503));
					},
					Math.min(10000, assistant.mediaTimeoutMs ?? 10000),
				);
			});
			// A transport may ignore cancellation or even finish connecting after
			// the caller has timed out. Close that client without starting discovery.
			const operation = load(assistant, context, ctx.input, controller.signal, (connected) => {
				client = connected;
				if (controller.signal.aborted) void close();
			}).finally(close);
			try {
				return await Promise.race([operation, deadline]);
			} catch (error) {
				throw mediaFailure(error?.status ?? error?.code);
			} finally {
				clearTimeout(timer);
				void close();
			}
		},
	};
}
