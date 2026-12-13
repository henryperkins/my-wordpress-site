// Development only. Exercise MCP negotiation, discovery and calls without a site token.
import type { ExampleMedia, MediaContext, MediaTarget } from "emdash-studio";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import seed from "../../seed/seed.json" with { type: "json" };

export async function connectExample(userId: string) {
	const server = new McpServer({ name: "studio-example", version: "1" });
	registerMedia(server);
	server.registerTool(
		"schema_get_collection",
		{
			description: "Get detailed info about a collection including all field definitions.",
			inputSchema: z.object({ slug: z.string().describe("Collection slug (e.g. 'posts').") }),
			annotations: { readOnlyHint: true },
		},
		({ slug }) => {
			const collection = seed.collections.find((item) => item.slug === slug);
			if (!collection) return { isError: true, content: [{ type: "text", text: "[NOT_FOUND]" }] };
			const fields = collection.fields.map((field) => ({
				...field,
				required: "required" in field && field.required === true,
			}));
			return { content: [{ type: "text", text: JSON.stringify({ slug, fields }) }] };
		},
	);
	const client = new Client({ name: "model-studio", version: "1" });
	const [local, remote] = InMemoryTransport.createLinkedPair();
	await server.connect(remote);
	await client.connect(local);
	return { userId, client };
}
function image(
	id: string,
	filename: string,
	width: number | null,
	height: number | null,
	alt?: string | null,
	caption = "",
) {
	const format = filename.split(".").pop();
	return {
		id,
		filename,
		width,
		height,
		alt,
		caption,
		size: 245760,
		status: "ready",
		mimeType: format === "jpg" ? "image/jpeg" : "image/" + format,
	};
}

const records = [
	image("s01", "shore.jpg", 2100, 900, null, "Early light on the lake"),
	image("s02", "steps.png", 800, 1200, "Steps up a hill"),
	image("s03", "lake-walk.webp", 1600, 1200, "A path beside the water", "An evening walk"),
	image("s04", "studio.jpg", 900, 900, ""),
	image("s05", "steps.png", 1200, 800, "Stone steps in a garden"),
	image("s06", "sky.png", null, null),
	image("s07", "trail.jpg", 900, 1400, "   "),
	image("s08", "path.jpg", 1600, 900, "A forest path"),
	image("s09", "arch.webp", 820, 960, "Brick arch"),
	image("s10", "sunset.png", 1800, 1200, "Sunset above the hills"),
	image("s11", "park.jpg", 900, 900, "An empty bench", "In the park"),
	image("s12", "map.png", 1280, 720, "Map of the park"),
	image("s13", "island.jpg", 1440, 900, "Island at sea"),
	image("s14", "dunes.webp", 1280, 800, "Two sand dunes"),
	image("s15", "garden.jpg", 1000, 1000, "Greenhouse door"),
	{ ...image("pending", "future.png", 500, 500), status: "pending" },
	{ ...image("doc", "brief.pdf", null, null), mimeType: "application/pdf" },
];
const ready = records.filter((item) => item.status === "ready");
const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const error = (code: string) => ({
	isError: true,
	_meta: { code },
	content: [{ type: "text" as const, text: "[" + code + "]" }],
});
function registerMedia(server: McpServer) {
	server.registerTool(
		"media_list",
		{
			description: "List ready example files.",
			inputSchema: z.object({
				mimeType: z.string().optional(),
				limit: z.number().int().min(1).max(100).optional(),
				cursor: z.string().min(1).max(2048).optional(),
			}),
			annotations: { readOnlyHint: true },
		},
		({ mimeType, limit = 50, cursor }) => {
			const matches = ready.filter(
				(item) =>
					!mimeType || (mimeType.endsWith("/") ? item.mimeType.startsWith(mimeType) : item.mimeType === mimeType),
			);
			const offset = cursor === undefined ? 0 : matches.findIndex((item) => item.id === cursor);
			if (offset < 0) return error("INVALID_CURSOR");
			return text({ items: matches.slice(offset, offset + limit), nextCursor: matches[offset + limit]?.id });
		},
	);
	server.registerTool(
		"media_get",
		{
			description: "Inspect an example file.",
			inputSchema: z.object({ id: z.string() }),
			annotations: { readOnlyHint: true },
		},
		({ id }) => {
			const item = ready.find((item) => item.id === id);
			return item ? text({ item }) : error("NOT_FOUND");
		},
	);
}

// Fictional data only. These deterministic lookups are NOT grants and cannot
// be reused as authorization for a real library. No Worker-local session map.
const images = ready.filter((item) => item.mimeType.startsWith("image/"));
const targets: MediaTarget[] = images.map(({ id }) => ({ kind: "item", id }));
targets.push({ kind: "page", page: 2, cursor: images[12].id });

const selectionLifetime = 5 * 60 * 1000;

async function lookup(context: MediaContext, position: number, issuedAt = context.now) {
	const { site, userId, source } = context;
	const key = JSON.stringify([site, userId, source, issuedAt, targets[position].kind, position]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
	const hash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
	return `${issuedAt}_${hash}`;
}

export const exampleMedia: ExampleMedia = {
	async issue(context, target) {
		const position = targets.findIndex((candidate) =>
			candidate.kind === "item"
				? target.kind === "item" && target.id === candidate.id
				: target.kind === "page" && target.page === candidate.page && target.cursor === candidate.cursor,
		);
		if (position < 0 || context.source !== "example") throw new Error("Invalid example selection");
		return lookup(context, position);
	},
	async resolve(context, ref, kind) {
		if (context.source !== "example") return null;
		// A list opened just before the clock rolls over still gets its full five minutes.
		const match = /^(\d{1,16})_[a-f0-9]{64}$/.exec(ref);
		if (!match) return null;
		const issuedAt = Number(match[1]);
		const age = context.now - issuedAt;
		if (!Number.isSafeInteger(issuedAt) || age < 0 || age >= selectionLifetime) return null;
		for (const [index, target] of targets.entries()) {
			if (target.kind === kind && ref === (await lookup(context, index, issuedAt))) return { ...target };
		}
		return null;
	},
};
