import { z } from "zod";
import { discoverTools } from "./assistant-mcp.mjs";
import { AbilityError } from "./registry.mjs";

const description = z.string().max(2000).optional();
const string = z.strictObject({ type: z.literal("string"), description });
const object = z.strictObject({
	type: z.literal("object"),
	$schema: z.string().optional(),
	additionalProperties: z.boolean().optional(),
});
const schemas = {
	media_list: object.extend({
		properties: z.strictObject({
			mimeType: string,
			limit: z.strictObject({
				type: z.literal("integer"),
				minimum: z.literal(1),
				maximum: z.literal(100),
				description,
			}),
			cursor: string.extend({ minLength: z.literal(1), maxLength: z.literal(2048) }),
		}),
		required: z.tuple([]).optional(),
	}),
	media_get: object.extend({ properties: z.strictObject({ id: string }), required: z.tuple([z.literal("id")]) }),
};
const hints = z.object({ readOnlyHint: z.literal(true), destructiveHint: z.literal(false).optional() });
function compatible(tools, name) {
	const matches = tools.filter((tool) => tool.name === name);
	return (
		matches.length === 1 &&
		hints.safeParse(matches[0].annotations).success &&
		schemas[name].safeParse(matches[0].inputSchema).success
	);
}

export function mediaFailure(code) {
	if ([401, "UNAUTHORIZED"].includes(code)) return new AbilityError("Sign in again to browse images.", 401);
	if ([403, "FORBIDDEN", "INSUFFICIENT_SCOPE", "INSUFFICIENT_PERMISSIONS"].includes(code))
		return new AbilityError("Image access denied.", 403);
	if ([404, "NOT_FOUND"].includes(code)) return new AbilityError("This image is no longer available.", 404);
	if ([409, "INVALID_CURSOR"].includes(code)) return new AbilityError("Selection expired. Start a new search.", 409);
	if (code === 503) return new AbilityError("The example library isn’t connected.", 503);
	return new AbilityError("Couldn’t verify the image metadata. Try again.", 502);
}
const cursorSchema = z.string().min(1).max(2048);
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const image = z
	.object({
		id: identifier,
		status: z.literal("ready"),
		filename: z
			.string()
			.max(255)
			.refine((name) => !!name.trim() && !/^\.{1,2}$/.test(name.trim()) && !/[/\\\p{Cc}]/u.test(name)),
		mimeType: z.enum(["image/jpeg", "image/png", "image/avif", "image/webp", "image/gif", "image/bmp", "image/x-icon"]),
		width: z.int().positive().nullish(),
		height: z.int().positive().nullish(),
		size: z.int().nonnegative().nullish(),
		alt: z.unknown().optional(),
		caption: z.string().nullish(),
	})
	.transform(({ id, filename, mimeType, width, height, size, alt, caption }) => ({
		id,
		filename,
		mimeType,
		width: width ?? null,
		height: height ?? null,
		size: size ?? null,
		alt: typeof alt === "string" ? alt : null,
		altState: typeof alt === "string" ? (alt.trim() ? "present" : "blank") : alt === null ? "blank" : "unknown",
		caption: caption ?? null,
	}));
const pageSchema = z.object({ items: z.array(image).max(12), nextCursor: cursorSchema.optional() });
const detailSchema = z.object({ item: image });
const block = z.tuple([z.object({ type: z.literal("text"), text: z.string().max(1_000_000) })]);

async function invoke(client, request, schema) {
	const result = await client.callTool(request);
	if (result?.isError === true)
		throw mediaFailure(result._meta?.code ?? /^\[([A-Z_]+)\]/.exec(result.content?.[0]?.text)?.[1]);
	if (result?.isError !== undefined && result.isError !== false) throw mediaFailure();
	try {
		const [value] = block.parse(result.content);
		return schema.parse(JSON.parse(value.text));
	} catch {
		throw mediaFailure();
	}
}

export async function readImages(client, cursor) {
	const tools = await discoverTools(client);
	if (!compatible(tools, "media_list") || (cursor !== undefined && !cursorSchema.safeParse(cursor).success))
		throw mediaFailure();
	const page = await invoke(
		client,
		{ name: "media_list", arguments: { mimeType: "image/", limit: 12, ...(cursor ? { cursor } : {}) } },
		pageSchema,
	);
	return { ...page, canInspect: compatible(tools, "media_get") };
}

export async function readImage(client, id) {
	if (!identifier.safeParse(id).success || !compatible(await discoverTools(client), "media_get")) throw mediaFailure();
	const { item } = await invoke(client, { name: "media_get", arguments: { id } }, detailSchema);
	if (item.id !== id) throw mediaFailure();
	return item;
}
