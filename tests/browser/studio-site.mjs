// A small published site, held in memory, that the site checks can read through the same read-only tools
// EmDash offers. Change an entry with `edit` to see what a check says about it afterwards.
const field = (key, label, detailLabel = label) => ({ key, slug: key, label, detailLabel });
const scope = {
	collection: "pages",
	locale: "en",
	fields: [field("title", "Title"), field("summary", "Summary"), field("keywords", "Keywords", "Search keywords")],
	description: "pages in English",
	noun: "pages",
	excludes: "Excludes legal pages",
	compareWith: "Title, summary and search keywords",
	exampleCount: 2,
};
const reference = {
	label: "Owner reference",
	version: "v1",
	approvedText: "Only the first consultation is free.",
	rules: [
		{
			id: "first",
			label: "Only the first consultation is free",
			kind: "claim",
			approved: "Only the first consultation is free.",
			detect: ["free consultation"],
			requires: ["first"],
			contradictions: ["all consultations are free"],
		},
	],
	prohibited: [{ id: "team", label: "No team language", patterns: ["our team"], note: "One founder does the work." }],
};
const text = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const string = { type: "string" };
const tool = (name, properties, required) => ({
	name,
	description: name,
	annotations: { readOnlyHint: true },
	inputSchema: { type: "object", properties, required },
});
const tools = [
	tool(
		"content_list",
		{
			collection: string,
			status: { ...string, enum: ["draft", "published"] },
			limit: { type: "integer" },
			cursor: string,
			locale: string,
		},
		["collection"],
	),
	tool("content_get", { collection: string, id: string, locale: string }, ["collection", "id"]),
];
const readEntry = ({ passages = [], links = [] }) => ({
	passages: passages.map((value, i) => ({ location: "Block " + (i + 1), field: "text", text: value })),
	links: links.map((href) => ({ href, location: "Block 1", field: "link_url" })),
});

export function publishedSite({ example = true } = {}) {
	const entry = (id, title, passages) => ({
		id,
		slug: id,
		locale: "en",
		status: "published",
		liveRevisionId: "live-1",
		publishedAt: "2026-12-01T00:00:00.000Z",
		data: { title, summary: "", keywords: "", passages },
	});
	const content = {
		pages: [
			entry("hosting", "Hosting", ["Managed hosting for small businesses."]),
			entry("about", "About", ["We run managed hosting ourselves. Book a free consultation, or ask our team."]),
		],
		posts: [entry("backups", "Why backups matter", ["Managed hosting helps with backups."])],
	};
	const reads = [];
	// Set `missing` to leave entries out of the list, or `held` to a promise that every read waits for.
	const control = { missing: 0, held: null };
	const samples = Object.entries(content).flatMap(([collection, entries]) =>
		entries.map(({ id, slug, data }) => ({ collection, id, slug, label: data.title, version: "v1", fields: data })),
	);
	const adapter = {
		scope,
		reference,
		readEntry,
		exampleLabel: "Sample content",
		liveLabel: "Published content",
		...(example && { example: async () => samples.filter(({ collection }) => collection === "pages") }),
		links: {
			description: "pages and articles in English",
			noun: "pages and articles",
			excludes: "Excludes legal pages",
			exampleLabel: "Sample content",
			collections: [
				{ collection: "pages", noun: "pages", label: "Pages", readEntry, paths: ({ slug }) => ({ path: "/" + slug, aliases: [] }) },
				{ collection: "posts", noun: "articles", label: "Articles", readEntry, paths: ({ slug }) => ({ path: "/blog/" + slug, aliases: [] }) },
			],
			...(example && { example: async () => samples }),
		},
		connect: async (userId) => ({
			userId,
			client: {
				listTools: async () => ({ tools }),
				async callTool({ name, arguments: input }) {
					reads.push(name);
					await control.held;
					const entries = content[input.collection] ?? [];
					if (name === "content_get") return text({ item: entries.find(({ id }) => id === input.id) ?? null });
					return text({ items: entries.map(({ id, slug }) => ({ id, slug })), total: entries.length + control.missing });
				},
				close: async () => {},
			},
		}),
	};
	function edit(collection, id, data) {
		content[collection] = content[collection].map((item) =>
			item.id === id ? { ...item, liveRevisionId: item.liveRevisionId + "+", data: { ...item.data, ...data } } : item,
		);
	}
	return { adapter, reads, control, edit };
}
