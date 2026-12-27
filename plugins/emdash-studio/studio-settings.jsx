import * as React from "react";
import { ClockCounterClockwise, CloudCheck, PlugsConnected, ShieldCheck } from "@phosphor-icons/react";
import { ConnectionPanel } from "./connection-panel.jsx";
import { SharedAI } from "./shared-ai.jsx";
import { aiState, aiText, backgroundState, backgroundText, hasRuns, plural } from "./status-words.mjs";
import { useStatus, useStudio } from "./studio-state.jsx";
import { AdminsOnly, CopyText, Failure, Fold, PageHead, Properties, Row, Rows, To, Waiting } from "./studio-ui.jsx";
import { BackgroundConnection } from "./workflow-connection.jsx";

const back = { place: { view: "settings" }, label: "Settings" };
const place = (page) => ({ view: "settings", page });

function Connection() {
	const { ai, errors, refresh } = useStatus("ai");
	if (!ai)
		return errors.ai ? (
			<div className="sp-stack">
				<Failure error={errors.ai} />
				<div>
					<button type="button" onClick={() => refresh("ai")}>
						Try again
					</button>
				</div>
			</div>
		) : (
			<Waiting label="Checking the connection" />
		);
	return (
		<section className="sp-panel sp-stack" aria-label="Connection">
			<div className="sp-between">
				<h3>{ai.provider ?? "No AI provider yet"}</h3>
				<span className="sp-tag">{!ai.provider ? "Not connected" : ai.ready ? "Connected" : "Needs attention"}</span>
			</div>
			{ai.processingNotice && <p>{ai.processingNotice}</p>}
			{!ai.provider && (
				<p>A developer or whoever hosts the site adds one in its code. Tools that don’t use AI work without it.</p>
			)}
		</section>
	);
}

function AIPage() {
	const { access, extras } = useStudio();
	const { ai } = useStatus();
	const Own = extras.settings?.AI;
	// Open the detailed controls only when setup is what's missing, and decide that once. Closing them
	// again while someone works through the steps inside would lose their place.
	const first = React.useRef();
	if (ai) first.current ??= ["missing", "attention"].includes(aiState(ai));
	const shared = ({ waiting } = {}) => access.sdk ? (
		<SharedAI home waiting={waiting} />
	) : (
		<section className="sp-panel sp-stack" aria-label="Shared AI">
			<h3>Shared AI</h3>
			<p>
				Sharing this connection with other plugins needs the SDK, which a developer adds to the site’s setup.{" "}
				<To place={{ view: "playground", page: "build" }}>Show me how</To>
			</p>
		</section>
	);
	return (
		<div className="sp-page">
			<div className="ms-platform">
				<PageHead back={back} title="Connection and models">
					<p>Connect AI once. Every registered plugin shares the model you approve here.</p>
				</PageHead>
			</div>
			{Own ? (
				<Own shared={(state) => <div className="ms-platform">{shared(state)}</div>} />
			) : (
				<div className="ms-platform sp-stack">
					<Connection />
					{shared()}
				</div>
			)}
			{access.sdk && (
				<div className="ms-platform">
					<Fold title="Advanced connection controls" key={String(!!ai)} open={first.current}>
						<ConnectionPanel />
					</Fold>
				</div>
			)}
		</div>
	);
}

function BackgroundPage() {
	const { access } = useStudio();
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title="Background runs">
				<p>Let workflows use AI and carry on after you close the page.</p>
			</PageHead>
			{access.sdk ? (
				<BackgroundConnection />
			) : (
				<p>
					Workflows need the SDK, which a developer adds to the site’s setup.{" "}
					<To place={{ view: "playground", page: "build" }}>Show me how</To>
				</p>
			)}
		</div>
	);
}

// Only true of Cloudflare's own provider. Any other names its route itself.
const routes = {
	binding: "A direct connection from this site’s own Cloudflare Worker",
	rest: "Cloudflare’s REST API, with a key kept on the server",
};
// Facts Studio already has, in one place. Roles belong to EmDash, so nothing here changes them.
function DataPage() {
	const { access, extras } = useStudio();
	const { ai, background, errors } = useStatus("ai", hasRuns(access) ? "background" : "");
	const { transport, services = [] } = ai?.inspection ?? {};
	const cloudflare = services.some(({ id }) => id === "workers-ai");
	const route =
		ai?.provider &&
		((cloudflare && routes[transport]) || "From your site’s server (" + transport + ")") +
			(ai.gateway ? ", through the gateway " + ai.gateway : "");
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title="Data, limits and access" />
			<section className="sp-section">
				<h3>Where text goes</h3>
				<Properties
					rows={[
						[
							"AI provider",
							access.canManage && access.sdk
								? ai
									? (ai.provider ?? "None connected")
									: errors.ai
										? "Couldn’t check"
										: "Checking…"
								: extras.provider,
						],
						["Route", route],
						["Processing", ai?.processingNotice],
						[
							"Registered tools and workflows",
							access.sdk ? "You see the text and approve it, each time or within limits you set." : undefined,
						],
						["Built-in tools", extras.sending],
						[
							"In other plugins",
							"An administrator’s action can send text straight away. Their developers decide how to ask first.",
						],
					]}
				/>
			</section>
			<section className="sp-section">
				<h3>What’s kept</h3>
				<Properties
					rows={[
						["This visit", "Your last 20 runs and what you’ve typed, in this browser tab only, until you leave Model Studio."],
						[
							"Background runs",
							access.workflows
								? "Text and results for 24 hours, on this site’s hosting."
								: access.runs
									? "No workflows are registered now. Earlier runs keep their text and results for 24 hours, on this site’s hosting."
									: "None. No workflows are registered.",
						],
						["Storage", background?.storageNotice],
						[
							"Run records",
							ai &&
								(ai.diagnostics
									? "Your host receives a record of each tool run, without its text."
									: "Your host doesn’t receive records of tool runs.") +
									(access.workflows ? " It may keep its own for workflows." : ""),
						],
					]}
				/>
			</section>
			{access.canManage && access.sdk && (
				<section className="sp-section">
					<h3>Limits</h3>
					<Properties
						rows={[
							[
								"Quota",
								ai &&
									(ai.quota
										? "Your host has set one for shared AI."
										: "Your host hasn’t set one. Your AI provider’s own limits and prices apply."),
							],
							[
								"Runs that don’t ask each time",
								background?.policy?.eligible
									? (background.unattended ? "On" : "Off") +
										". Allowed for " +
										plural(background.policy.grants.length, "workflow") +
										", within limits your host set."
									: access.workflows
										? "Not allowed on this site."
										: undefined,
							],
						]}
					/>
				</section>
			)}
			<section className="sp-section">
				<h3>Who can do what</h3>
				<Properties
					rows={[
						[
							"Editors",
							"Open Model Studio and run tools that don’t use AI, unless a tool’s developer asks for a higher role." +
								(extras.editors ? " " + extras.editors : ""),
						],
						["Administrators", "Also run anything that uses AI, see and run workflows, and change these settings."],
					]}
				/>
				<p>EmDash roles decide this. Change someone’s role in EmDash, under Users.</p>
			</section>
		</div>
	);
}

function AssistantPage() {
	const { extras, items } = useStudio();
	const address = window.location.origin + "/_emdash/api/mcp";
	const tools = items.filter((item) => item.tool);
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title="Connect an AI assistant">
				<p>Let an assistant you already use, such as Claude or ChatGPT, work with this site.</p>
			</PageHead>
			<ol className="sp-steps">
				<li>
					<h3>Give your assistant this address</h3>
					<p>It signs in with OAuth or a personal access token.</p>
					<div className="sp-row">
						<code>{address}</code>
						<CopyText value={address} label="Copy the address" />
					</div>
				</li>
				<li>
					<h3>Allow Model Studio’s tools</h3>
					<p>
						Review them in EmDash, under Plugins, and grant the <code>mcp:tools:model-studio</code> scope. Your
						EmDash role still limits what each one can do.
					</p>
					{tools.length > 0 && (
						<Fold title={plural(tools.length, "tool") + " available to assistants"}>
							<ul className="sp-bullets">
								{tools.map((item) => (
									<li key={item.name}>
										{item.label} · <code>model-studio__{item.tool}</code>
									</li>
								))}
							</ul>
						</Fold>
					)}
				</li>
				<li>
					<h3>Use EmDash’s own tools for content</h3>
					<p>
						{extras.kind === "full" && "Model Studio suggests text and previews themes. "}EmDash’s built-in tools
						handle content, media and revisions. To save a reviewed post, use <code>content_create</code> with draft
						status and separate <code>content:write</code> access.
					</p>
				</li>
			</ol>
			<p>
				<a href="https://docs.emdashcms.com/guides/ai-tools/" target="_blank" rel="noreferrer">
					Connection guide
				</a>
			</p>
		</div>
	);
}

function Hub() {
	const { access } = useStudio();
	const { ai, background, errors } = useStatus("ai", hasRuns(access) ? "background" : "");
	return (
		<div className="ms-platform sp-page">
			<PageHead title="Settings" />
			{!access.canManage && (
				<AdminsOnly>Only administrators can change AI connections, models and background runs.</AdminsOnly>
			)}
			<section className="sp-section">
				<h3>Shared AI</h3>
				<Rows label="Shared AI">
					{access.canManage && (
						<>
							<Row
								icon={CloudCheck}
								place={place("ai")}
								title="Connection and models"
								text="Connect AI, choose the model and turn it on for your plugins."
								tag={access.sdk ? aiText[aiState(ai, errors.ai)] : undefined}
							/>
							<Row
								icon={ClockCounterClockwise}
								place={place("background")}
								title="Background runs"
								text="Let workflows use AI and carry on without this page."
								tag={
									!access.sdk
										? "Needs the SDK"
										: hasRuns(access)
											? backgroundText[backgroundState(background, errors.background)]
											: "No workflows yet"
								}
							/>
						</>
					)}
					<Row
						icon={ShieldCheck}
						place={place("data")}
						title="Data, limits and access"
						text="Where text goes, what’s kept, what’s limited and who can do what."
					/>
				</Rows>
			</section>
			<section className="sp-section">
				<h3>Outside this site</h3>
				<Rows label="Outside this site">
					<Row
						icon={PlugsConnected}
						place={place("assistant")}
						title="Connect an AI assistant"
						text="Let an assistant you already use work with this site."
					/>
				</Rows>
			</section>
		</div>
	);
}

const pages = { ai: AIPage, background: BackgroundPage };
const open = { data: DataPage, assistant: AssistantPage };

export function StudioSettings() {
	const { place: here, access } = useStudio();
	const Page = open[here.page] ?? (access.canManage ? pages[here.page] : undefined) ?? Hub;
	return <Page />;
}
