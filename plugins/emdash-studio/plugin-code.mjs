import { sample, unsure } from "./form.mjs";
import { originOf, owned, usesAI } from "./catalog-view.mjs";

// Code to copy, written only from a registration. It never contains anything a person typed.
const api = "/_emdash/api/plugins/model-studio/";
const plainKey = /^[A-Za-z_$][\w$]*$/;
const pascal = (name) =>
	name
		.split("/")[1]
		.split("-")
		.map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
		.join("");

export function schemaType(schema, depth = 0) {
	if (!schema || depth > 12) return "unknown";
	const inner = (item) => schemaType(item, depth + 1);
	const union = (types) => [...new Set(types)].join(" | ");
	if (Object.hasOwn(schema, "const")) return JSON.stringify(schema.const);
	if (schema.enum) return union(schema.enum.map((value) => JSON.stringify(value)));
	const branches = schema.anyOf ?? schema.oneOf;
	if (branches) return union(branches.map(inner));
	if (Array.isArray(schema.type)) return union(schema.type.map((type) => inner({ ...schema, type })));
	switch (schema.type) {
		case "object": {
			const fields = Object.entries(schema.properties ?? {}).map(
				([key, item]) =>
					(plainKey.test(key) ? key : JSON.stringify(key)) +
					(schema.required?.includes(key) ? ": " : "?: ") +
					inner(item),
			);
			if (fields.length) return "{ " + fields.join("; ") + " }";
			// A map has no named fields. Its rule for the rest says what each value is.
			const rest = schema.additionalProperties;
			return "Record<string, " + (rest === false || rest === undefined ? "never" : rest === true ? "unknown" : inner(rest)) + ">";
		}
		case "array":
			return "Array<" + inner(schema.items) + ">";
		case "integer":
			return "number";
		case "string":
		case "number":
		case "boolean":
		case "null":
			return schema.type;
		default:
			return "unknown";
	}
}

// The SDK's client prepares a review first, and that route exists only with the Playground option on.
export function callKind(item) {
	if (item.extension && item.kind === "model" && item.playground) return "reviewed";
	return usesAI(item) ? "direct-ai" : "direct";
}

const types = (item) =>
	"type Input = " + schemaType(item.input_schema) + "\ntype Result = " + schemaType(item.output_schema) + "\n";

function reviewed(item) {
	const name = pascal(item.name);
	const versions = `{ protocolVersion: ${item.protocolVersion}, contractVersion: ${item.contractVersion} }`;
	return `import { bindAbility } from "emdash-studio/client"

${types(item)}
const ability = bindAbility("${item.name}", ${versions})
type Review = Awaited<ReturnType<typeof ability.review>>

// 1. Prepare. Show the person the input, model, provider and processing notice
//    in this review. Nothing has gone to AI yet. If the input is refused, this
//    throws an error whose code says why and whose details.path names the field.
export function review${name}(input: Input) {
  return ability.review(input)
}

// 2. Send, once they approve it. Pass the same input. A review lasts five minutes.
export async function send${name}(review: Review, input: Input) {
  const { result } = await ability.runReviewed(review, input)
  return result as Result
}

// Call this when the input changes, the form closes or the account changes.
export const cancel${name} = () => ability.invalidate()
`;
}

function direct(item, warning) {
	return `import { apiFetch, parseApiResponse } from "emdash/plugin-utils"

${types(item)}
${warning.map((line) => "// " + line).join("\n")}
export async function run${pascal(item.name)}(input: Input) {
  const response = await apiFetch("${api}${item.route}", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  const { result } = await parseApiResponse<{ result: Result }>(response)
  return result
}
`;
}

export function abilityCode(item) {
	const kind = callKind(item);
	const raw = (effect) => ({ code: httpExample(item), note: effect + " " + httpNote(item) });
	if (kind === "reviewed")
		return {
			code: reviewed(item),
			note:
				"Show the review to the person before you send. This client waits for their approval. A direct call to the address doesn’t.",
			http: raw("This skips the review. It sends the input to AI as soon as it arrives, and may be billed."),
		};
	const changes = !item.extension && item.annotations?.destructive;
	if (kind === "direct-ai")
		return {
			code: direct(item, [
				"This runs at once, sends the input to AI and may be billed.",
				"Ask the person first, in your own interface.",
			]),
			note:
				"This runs at once and may be billed." +
				(item.extension
					? " For a call the person reviews first, its developer can set playground: { enabled: true }."
					: ""),
			http: raw("This sends the input to AI as soon as it arrives, and may be billed."),
		};
	const here = "This runs " + owned(originOf(item).name) + " code on your site";
	// Registered without the SDK. Not knowing isn't the same as no.
	const unknown = usesAI(item) === null;
	const check = "Its registration doesn’t say whether it uses AI. Check the plugin that registers it before you send any data.";
	const also = unknown ? " " + check : "";
	return {
		code: direct(item, [
			changes
				? "This changes the site. Ask the person first, in your own interface."
				: unknown
					? "This runs at once."
					: here + ".",
			...(unknown ? [check] : []),
		]),
		note:
			(changes ? "This changes your site as soon as it runs. Ask the person first." : unknown ? "This runs at once." : here + ".") + also,
		http: raw(
			changes
				? "This changes your site as soon as it arrives." + also
				: unknown
					? "This runs as soon as it arrives." + also
					: here + " as soon as it arrives. It uses no AI.",
		),
	};
}

export const abilityAddress = (item) => api + item.route;

const httpNote = (item) =>
	"The input is made up" +
	(unsure(item.input_schema) ? ", and some of it has to follow a pattern, so replace it before you send." : ".");

export function httpExample(item) {
	return [
		"POST " + abilityAddress(item),
		"Authorization: Bearer <your-token>",
		"Content-Type: application/json",
		"",
		JSON.stringify(sample(item.input_schema), null, 2),
	].join("\n");
}

export function workflowCode(manifest) {
	const name = pascal(manifest.name);
	const ai = manifest.maxCalls > 0;
	const missing = manifest.missingFixtures;
	const parts = [
		`import { bindWorkflow } from "emdash-studio/workflows/client"

${types(manifest)}
const workflow = bindWorkflow("${manifest.name}", { workflowProtocol: 1, version: "${manifest.version}" })
`,
	];
	if (!missing.length)
		parts.push(`// ${ai ? "A test run. No AI: each AI step returns its saved example." : "Runs now, on your site. No AI."}
export async function ${ai ? "test" : "run"}${name}(input: Input) {
  const run = await workflow.preview(input, { mode: "${ai ? "mock" : "local"}" })
  if (!run.ok) throw new Error(run.error.code)
  return run.result as Result
}
`);
	if (ai)
		parts.push(`// A real run. Show the person everything in this approval first.
type Approval = Awaited<ReturnType<typeof workflow.reviewStart>>
export function review${name}(input: Input) {
  return workflow.reviewStart({ mode: "reviewed", input }, crypto.randomUUID())
}

// Start it, once they approve. Pass the same input. The run pauses before each AI step
// until someone approves that step in Model Studio, under Runs.
export function start${name}(approval: Approval, input: Input) {
  return workflow.start(approval, { mode: "reviewed", input })
}
`);
	parts.push(`// Call this when the input changes, the form closes or the account changes.
export const cancel${name} = () => workflow.invalidate()
`);
	return {
		code: parts.join("\n"),
		note: missing.length
			? "There’s no test run, because " +
				(missing.length > 1 ? "steps " : "step ") +
				missing.join(", ") +
				(missing.length > 1 ? " have" : " has") +
				" no saved example. Real runs need background runs and shared AI."
			: ai
				? "Real runs need background runs and shared AI. A test run needs neither."
				: "This runs on your site and uses no AI.",
	};
}

const shorten = `export const shortenTitle = defineAbility({
  name: "events/shorten-title", // Your extension's id, a slash, then its own name.
  contractVersion: 1, // Raise it when the input or output changes.
  label: "Shorten a title",
  description: "Cuts a title to fit a calendar.",
  permission: "plugins:read", // Editors and administrators.
  input: z.strictObject({ title: z.string().min(1).max(300) }),
  output: z.strictObject({ title: z.string() }),
  playground: {
    enabled: true, // A page in Tools, and a test bench in the Playground.
    examples: [
      {
        id: "talk",
        label: "A long title",
        input: { title: "An evening of short talks about caring for old buildings" },
        output: { title: "An evening of short talks about caring…" },
      },
    ],
  },
  execute: ({ input }) => ({
    title: input.title.length > 40 ? input.title.slice(0, 39).trimEnd() + "…" : input.title,
  }),
})
`;
const find = `export const findTitle = defineModelAbility({
  name: "events/find-title",
  contractVersion: 1,
  label: "Find the event title",
  description: "Reads your notes and suggests one title.",
  permission: "plugins:manage", // Anything that uses AI is for administrators.
  model: "default", // The one an administrator approved for this site.
  instructions: "Return the event title these notes support. Use only facts in the notes.",
  input: z.strictObject({ notes: z.string().min(1).max(2000) }),
  output: z.strictObject({ title: z.string().min(1).max(150) }),
  playground: {
    enabled: true, // Also lets other plugins show a review before they send.
    examples: [
      {
        id: "talk",
        label: "Talk notes",
        input: { notes: "Thursday, 7 pm. Short talks about caring for old buildings. Free entry." },
        output: { title: "Short talks about caring for old buildings" },
      },
    ],
  },
})
`;
const extension = (abilities) => `export default defineExtension({
  id: "events",
  name: "Events",
  version: "1.0.0",
  abilities: [${abilities}],
})
`;
const workflow = `import { z } from "zod"
import { defineWorkflow } from "emdash-studio/workflows"
import { findTitle, shortenTitle } from "./events"

export const calendarTitle = defineWorkflow({
  name: "events/calendar-title",
  version: "1.0.0",
  label: "Write a calendar title",
  description: "Finds a title in your notes and shortens it to fit a calendar.",
  whenToUse: "You have rough notes about an event.",
  outcome: "One title of 40 characters or fewer.",
  input: z.strictObject({ notes: z.string().min(1).max(2000) }),
  output: z.strictObject({ title: z.string() }),
  examples: [
    { id: "talk", label: "Talk notes", input: { notes: "Thursday, 7 pm. Short talks about old buildings." } },
  ],
})
  .step("find", findTitle, {
    summary: "Find the title in your notes.",
    map: ({ input }) => ({ notes: input.notes }),
    fixture: "talk",
  })
  .step("shorten", shortenTitle, {
    summary: "Shorten it to fit a calendar.",
    map: ({ steps }) => ({ title: steps.find.title }),
  })
  .finish(({ steps }) => ({ title: steps.shorten.title }))
`;
const services = `workflows: { definitions: [calendarTitle], pure: [shortenTitle], models: [findTitle] },`;

const connection = (secrets) => `import { createWorkersAI } from "emdash-studio/cloudflare"

export const ai = createWorkersAI({
${secrets}
  configRevision: "1", // Change it when the account, Gateway or notice changes.
  processingNotice: "Cloudflare processes this text and may bill it.", // People read this before they send.
})
`;
// Where a site's AI provider goes, for a Worker and for any other host.
export const providerCode = {
	binding:
		`import { env } from "cloudflare:workers"\n` +
		connection(`  binding: () => env.AI,\n  destinationId: "workers-ai", // Your own name for this account.`),
	rest: connection(
		`  accountId: process.env.STUDIO_ACCOUNT_ID ?? "",\n  apiToken: process.env.STUDIO_AI_TOKEN ?? "",`,
	),
	use: (kind) =>
		kind === "full" ? "sdk: { ...ai, extensions: [events] }" : "createStudio(options, { ...ai, extensions: [events] })",
};

// Whole files for the kind of install that's open. The tests compile and run each one as copied.
export function setupCode(kind) {
	const full = kind === "full";
	const head = full
		? `import { createPlugin as studio } from "emdash-studio"\n`
		: `import { createStudio, type PlatformOptions } from "emdash-studio/platform"\n`;
	const start = full
		? `\nexport function createPlugin(options = {}) {\n  return studio(options, {`
		: `\nexport function createPlugin(options: PlatformOptions) {\n  return createStudio(options, {`;
	return {
		ability: `import { z } from "zod"\nimport { defineAbility, defineExtension } from "emdash-studio/sdk"\n\n${shorten}\n${extension("shortenTitle")}`,
		withAI: `import { z } from "zod"\nimport { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk"\n\n${shorten}\n${find}\n${extension("shortenTitle, findTitle")}`,
		workflow,
		register:
			head +
			`import events from "./events"\n` +
			start +
			(full ? `\n    sdk: { extensions: [events] },\n  })\n}\n` : `\n    extensions: [events],\n  })\n}\n`),
		registerAll:
			head +
			`import events, { findTitle, shortenTitle } from "./events"\nimport { calendarTitle } from "./workflow"\n` +
			start +
			(full
				? `\n    sdk: {\n      extensions: [events],\n      ${services}\n    },\n  })\n}\n`
				: `\n    extensions: [events],\n    ${services}\n  })\n}\n`),
		config: `import { fileURLToPath } from "node:url"
import { ${full ? "modelStudio" : "studioPlatform"} } from "emdash-studio${full ? "" : "/platform"}"

const entrypoint = fileURLToPath(new URL("./src/studio/runtime.ts", import.meta.url)).replaceAll("\\\\", "/")
const studio = ${full ? "{ ...modelStudio(), entrypoint }" : "studioPlatform({ entrypoint })"}
`,
	};
}
