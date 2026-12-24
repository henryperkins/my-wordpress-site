import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkAgent } from "../scripts/journey/agent.mjs";
import release from "../scripts/journey/alex-release.json" with { type: "json" };
import { alexAgentId, alexCallMinutes } from "../src/lib/elevenlabs.ts";

const privateText = "synthetic-private-content";
const reviewed = { ...release, prompt_sha256: createHash("sha256").update(privateText).digest("hex") };
const script = fileURLToPath(new URL("../scripts/journey/agent.mjs", import.meta.url));

// Match the nested provider response with synthetic instructions. No export is needed in Git or CI.
function snapshot() {
	const steps = Object.entries(reviewed.steps).map(([label, names]) => ({
		type: "override_agent", label, additional_tool_ids: names.map((name) => reviewed.tools[name]).reverse(),
	}));
	return structuredClone({
		agent_id: alexAgentId, branch_id: reviewed.branch_id, main_branch_id: reviewed.branch_id, version_id: reviewed.version_id,
		conversation_config: {
			tts: reviewed.tts, conversation: reviewed.conversation,
			agent: {
				first_message: reviewed.first_message, language: reviewed.language,
				dynamic_variables: { dynamic_variable_placeholders: { visitor_topic: "general" } },
				prompt: {
					llm: reviewed.llm, prompt: privateText, tool_ids: [], mcp_server_ids: [], native_mcp_server_ids: [],
					tools: reviewed.system_tools.map((name) => ({ name, type: "system" })),
					rag: { enabled: true },
					knowledge_base: [
						{ id: reviewed.faq, type: "text", usage_mode: "prompt" },
						...reviewed.web_sources.map((id) => ({ id, type: "url", usage_mode: "auto" })),
					].reverse(),
				},
			},
		},
		platform_settings: {
			privacy: reviewed.privacy, widget: { ...reviewed.widget, start_call_text: "Talk with Alex" },
			auth: { enable_auth: false, allowlist: reviewed.allowed_hosts.map((hostname) => ({ hostname })) },
			overrides: { conversation_config_override: { agent: { first_message: false } } },
			testing: { attached_tests: reviewed.attached_tests.map((test_id) => ({ test_id })).reverse() },
		},
		procedures: Object.fromEntries(Object.entries(reviewed.procedures).map(([name, version_id], index) =>
			["procedure" + index, { name, version_id }])),
		workflow: { nodes: { start: { type: "start" }, explore: steps[0], optional: steps[1], verify: steps[2] } },
	});
}

test("the call limit visitors read is the one the agent enforces", () => {
	assert.equal(alexCallMinutes * 60, release.conversation.max_duration_seconds);
});

test("the release guide names the active agent, greeting, procedures and tools", () => {
	const guide = readFileSync(new URL("../docs/alex-intake.md", import.meta.url), "utf8");
	for (const field of [alexAgentId, release.branch_id, release.version_id, release.first_message, release.llm,
		release.tts.voice_id, release.tts.model_id, ...Object.keys(release.procedures), ...Object.keys(release.steps),
		...Object.keys(release.tools)]) {
		assert.ok(guide.includes(field), "Update docs/alex-intake.md for " + field);
	}
	assert.equal(Object.keys(release.procedures).length, 4);
	assert.equal(Object.keys(release.tools).length, 5);
	assert.equal(release.attached_tests.length, 19);
	assert.equal(release.web_sources.length, 9);
	for (const ids of [release.attached_tests, release.web_sources, Object.values(release.tools)]) {
		assert.equal(new Set(ids).size, ids.length);
	}
	for (const [step, tools] of Object.entries(release.steps)) {
		const allowed = step === "Schedule or send a verified request"
			? Object.keys(release.tools) : ["show_service_page", "show_enquiry_form"];
		assert.deepEqual(tools.toSorted(), allowed.sort());
	}
});

test("the checker accepts reordered lists without mutating the response or the reviewed settings", () => {
	const data = snapshot();
	const before = structuredClone({ data, reviewed });
	assert.deepEqual(checkAgent(data, reviewed), []);
	assert.deepEqual({ data, reviewed }, before);
	assert.deepEqual(checkAgent(data), ["prompt"]);
});

test("the checker identifies stale deployment, privacy, greeting and topic settings without returning values", () => {
	const data = snapshot();
	data.branch_id = "test-branch";
	data.version_id = "old";
	data.conversation_config.agent.first_message = privateText;
	data.conversation_config.agent.dynamic_variables.dynamic_variable_placeholders.visitor_topic = "hosting";
	data.platform_settings.widget.start_call_text = "Start voice call";
	data.platform_settings.privacy.record_voice = false;
	data.platform_settings.privacy.delete_audio = true;
	assert.deepEqual(checkAgent(data, reviewed), [
		"branch_id", "version_id", "first_message", "visitor_topic", "widget.start_call_text",
		"privacy.record_voice", "privacy.delete_audio",
	]);
});

test("the checker separates the provider widget, website allowlist, file uploads and persistent memory", () => {
	const data = snapshot();
	data.platform_settings.auth.allowlist.push({ hostname: "other.invalid" });
	data.platform_settings.widget.conversation_mode_toggle_enabled = true;
	data.platform_settings.privacy.user_memory.enabled = true;
	data.conversation_config.conversation.file_input.enabled = true;
	assert.deepEqual(checkAgent(data, reviewed), [
		"conversation.file_input.enabled", "widget.conversation_mode_toggle_enabled",
		"privacy.user_memory.enabled", "auth.allowlist",
	]);
});

test("the checker rejects obsolete procedures, source changes and replaced test IDs even at the same counts", () => {
	const data = snapshot();
	data.procedures.procedure1.version_id = "old";
	data.conversation_config.agent.prompt.knowledge_base[0].id = "stale";
	data.platform_settings.testing.attached_tests[0].test_id = "other";
	assert.deepEqual(checkAgent(data, reviewed), ["procedures", "knowledge_base", "attached_tests"]);
});

test("a write tool on an exploration step, a global grant or an extra step fails the release check", () => {
	const data = snapshot();
	const { nodes } = data.workflow;
	nodes.explore.additional_tool_ids.push(reviewed.tools.book_meeting);
	data.conversation_config.agent.prompt.tool_ids.push(reviewed.tools.submit_enquiry);
	assert.deepEqual(checkAgent(data, reviewed), ["global_tools", "workflow_tools"]);
	nodes.explore.additional_tool_ids.pop();
	data.conversation_config.agent.prompt.tool_ids.pop();
	nodes.extra = nodes.verify;
	assert.deepEqual(checkAgent(data, reviewed), ["workflow_tools"]);
	delete nodes.extra;
	nodes.optional.conversation_config = { agent: { prompt: { tool_ids: [reviewed.tools.submit_enquiry] } } };
	assert.deepEqual(checkAgent(data, reviewed), ["workflow_tools"]);
});

test("the CLI rejects old, malformed and private inputs safely and has no apply mode", () => {
	for (const [args, input, code] of [
		[["-"], JSON.stringify(snapshot()), 1],
		[["-"], JSON.stringify({ version: "old", prompt: privateText }), 1],
		[["-"], '{"prompt":"' + privateText + '"', 2],
		[["--apply"], "", 2],
		[[script + "-" + privateText], "", 2],
	]) {
		const result = spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8" });
		assert.equal(result.status, code);
		assert.equal(result.stdout, "");
		assert.ok(result.stderr && !result.stderr.includes(privateText));
	}
});
