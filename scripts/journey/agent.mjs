// Offline verification only. The private Get Agent response must never be logged or committed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { alexAgentId } from "../../src/lib/elevenlabs.ts";
import release from "./alex-release.json" with { type: "json" };

function matchesWorkflow(nodes, expected) {
	const all = Object.values(nodes ?? {});
	const steps = all.filter((node) => node.type === "override_agent");
	const start = all.filter((node) => node.type === "start");
	if (start.length !== 1 || steps.length + 1 !== all.length || start[0].additional_tool_ids?.length) return false;
	for (const node of all) {
		const override = node.conversation_config?.agent?.prompt;
		if (override?.tool_ids?.length || override?.tools?.length || override?.mcp_server_ids?.length
			|| override?.native_mcp_server_ids?.length) return false;
	}
	const reviewed = Object.entries(expected.steps);
	return steps.length === reviewed.length && reviewed.every(([label, names]) => {
		const node = steps.find((step) => step.label === label);
		const ids = names.map((name) => expected.tools[name]);
		return ids.every(Boolean) && isDeepStrictEqual(node?.additional_tool_ids?.toSorted(), ids.sort());
	});
}

// Only fixed labels leave this function, including on incomplete and unfamiliar exports.
export function checkAgent(snapshot, expected = release) {
	const config = snapshot?.conversation_config;
	const agent = config?.agent;
	const prompt = agent?.prompt;
	const settings = snapshot?.platform_settings;
	const differences = [];
	function check(label, actual, reviewed) {
		if (!isDeepStrictEqual(actual, reviewed)) differences.push(label);
	}
	// Only inspect the fields named in the reviewed file. Ignore unrelated provider metadata.
	function settingsGroup(prefix, actual, reviewed) {
		for (const [key, value] of Object.entries(reviewed)) {
			const field = prefix + "." + key;
			if (value && typeof value === "object" && !Array.isArray(value)) settingsGroup(field, actual?.[key], value);
			else check(field, actual?.[key], value);
		}
	}
	check("agent_id", snapshot?.agent_id, alexAgentId);
	check("branch_id", snapshot?.branch_id, expected.branch_id);
	check("main_branch_id", snapshot?.main_branch_id, expected.branch_id);
	check("version_id", snapshot?.version_id, expected.version_id);
	check("language", agent?.language, expected.language);
	check("first_message", agent?.first_message, expected.first_message);
	check("first_message_override", settings?.overrides?.conversation_config_override?.agent?.first_message, expected.first_message_override);
	check("visitor_topic", agent?.dynamic_variables?.dynamic_variable_placeholders?.visitor_topic, expected.visitor_topic);
	check("llm", prompt?.llm, expected.llm);
	const hash = typeof prompt?.prompt === "string" ? createHash("sha256").update(prompt.prompt).digest("hex") : null;
	check("prompt", hash, expected.prompt_sha256);
	settingsGroup("tts", config?.tts, expected.tts);
	settingsGroup("conversation", config?.conversation, expected.conversation);
	settingsGroup("widget", settings?.widget, expected.widget);
	settingsGroup("privacy", settings?.privacy, expected.privacy);
	check("auth.enable_auth", settings?.auth?.enable_auth, false);
	check("auth.allowlist", settings?.auth?.allowlist?.map((entry) => entry.hostname).sort(), expected.allowed_hosts);

	const procedures = Object.values(snapshot?.procedures ?? {});
	check("procedures", procedures.map((p) => [p.name, p.version_id]).sort(), Object.entries(expected.procedures).sort());
	check("global_tools", prompt?.tool_ids, []);
	check("mcp_servers", [prompt?.mcp_server_ids, prompt?.native_mcp_server_ids], [[], []]);
	check("system_tools", prompt?.tools?.map((tool) => tool.type === "system" ? tool.name : null).sort(), expected.system_tools);
	check("workflow_tools", matchesWorkflow(snapshot?.workflow?.nodes, expected), true);
	check("retrieval", prompt?.rag?.enabled, true);
	const sources = prompt?.knowledge_base ?? [];
	const reviewedSources = [[expected.faq, "text", "prompt"], ...expected.web_sources.map((id) => [id, "url", "auto"])];
	check("knowledge_base", sources.map((s) => [s.id, s.type, s.usage_mode]).sort(), reviewedSources.sort());
	check("attached_tests", settings?.testing?.attached_tests?.map((test) => test.test_id).sort(), expected.attached_tests);
	return differences;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [, , file, ...extra] = process.argv;
	if (!file || extra.length || (file !== "-" && file.startsWith("-"))) {
		console.error("Usage: node scripts/journey/agent.mjs <private-agent.json | ->");
		process.exitCode = 2;
	} else {
		try {
			const input = readFileSync(file === "-" ? 0 : file, "utf8");
			const differences = checkAgent(JSON.parse(input));
			if (differences.length) {
				console.error("Alex settings differ or are missing: " + differences.join(", "));
				process.exitCode = 1;
			} else {
				console.log("Alex matches the reviewed Main settings. Verify live traffic and test results separately.");
			}
		} catch {
			// Parser and filesystem errors can include private data.
			console.error("Could not read a Get Agent JSON object. Check the input path and format.");
			process.exitCode = 2;
		}
	}
}
