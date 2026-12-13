import { AbilityError } from "./registry.mjs";

// A partial inventory cannot establish that an allowlisted name is unique.
export async function discoverTools(client) {
	const inventory = [];
	const seen = new Set();
	let cursor;
	for (let page = 0; page < 8; page++) {
		const result = await client.listTools(cursor ? { cursor } : {});
		if (
			!Array.isArray(result?.tools) ||
			result.tools.length > 512 ||
			result.tools.some((tool) => typeof tool?.name !== "string" || !tool.name)
		)
			break;
		inventory.push(...result.tools);
		cursor = result.nextCursor;
		if (cursor === undefined) return inventory;
		if (typeof cursor !== "string" || !cursor || cursor.length > 2048 || seen.has(cursor)) break;
		seen.add(cursor);
	}
	throw new AbilityError("Couldn’t verify all available EmDash tools.", 502);
}
