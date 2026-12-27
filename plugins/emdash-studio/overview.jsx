import * as React from "react";
import {
	BracketsCurly,
	ClockCounterClockwise,
	CloudCheck,
	Code,
	Cpu,
	HourglassMedium,
	ListBullets,
	PuzzlePiece,
	TreeStructure,
	Wrench,
} from "@phosphor-icons/react";
import { groupCatalog } from "./catalog-view.mjs";
import { aiState, aiText, backgroundState, backgroundText, canListRuns, hasRuns, plural, readRuns } from "./status-words.mjs";
import { useStatus, useStudio } from "./studio-state.jsx";
import { PageHead, Row, Rows, To } from "./studio-ui.jsx";
import { useToolEntries, withoutPage } from "./tools.jsx";

const settings = { view: "settings", page: "ai" };

// The first thing to do, and only while there is one.
const steps = {
	missing: ["Shared AI isn’t connected yet.", "See what’s needed"],
	attention: ["Shared AI needs attention before your plugins can use it.", "See what changed"],
	choose: ["Shared AI needs a model. Choose one to test.", "Choose a model"],
	untested: ["Shared AI isn’t set up yet.", "Set up shared AI"],
	tested: ["The model passed its test. One step left.", "Turn on shared AI"],
	theirs: ["Another administrator tested the model. They can turn it on for this site.", "See shared AI"],
};

function NextStep({ state }) {
	const { access, extras } = useStudio();
	if (!access.canManage)
		return (
			<p className="sp-notice">An administrator manages shared AI, workflows and background runs for this site.</p>
		);
	const [text, action] = access.sdk
		? (steps[state] ?? [])
		: ["Sharing AI with other plugins needs the SDK, which a developer adds to this site’s setup.", "Show me how"];
	if (!text) return null;
	return (
		<div className="sp-notice sp-between">
			<div className="sp-field">
				<strong>{text}</strong>
				<span>
					{extras.kind === "full" && !access.sdk
						? "The built-in tools don’t need it."
						: "Until then, tools that don’t use AI still work, and so do saved examples."}
				</span>
			</div>
			<To className="sp-button sp-primary" place={access.sdk ? settings : { view: "playground", page: "build" }}>
				{action}
			</To>
		</div>
	);
}

function useWaiting(ready) {
	const [waiting, setWaiting] = React.useState();
	React.useEffect(() => {
		if (!ready) return;
		const controller = new AbortController();
		readRuns(controller.signal)
			.then(({ items, cursor }) => {
				if (controller.signal.aborted) return;
				setWaiting({ count: items.filter((run) => run.state === "waiting_review").length, more: !!cursor });
			})
			.catch(() => {
				if (!controller.signal.aborted) setWaiting({ failed: true });
			});
		return () => controller.abort();
	}, [ready]);
	return waiting;
}

function Status() {
	const { ai, background, errors } = useStatus("ai", "background");
	const { access } = useStudio();
	const shared = aiState(ai, errors.ai);
	const runner = backgroundState(background, errors.background);
	const listable = canListRuns(background);
	const waiting = useWaiting(listable);
	const model = ai?.activeModel ?? ai?.candidate ?? ai?.defaultModel;
	const connection =
		!ai?.provider
			? aiText[shared]
			: ai.provider + (ai.switchedOff ? ", turned off for this site" : ai.ready ? ", connected" : ", needs attention");
	const count = waiting?.failed
		? "Couldn’t check"
		: waiting
			? (waiting.count ? plural(waiting.count, "run") : "Nothing") + (waiting.more ? " in your latest 100 runs" : "")
			: listable || runner === "checking"
				? "Checking…"
				: "Nothing";
	return (
		<section className="sp-section">
			<h3>Status</h3>
			<Rows label="Status">
				<Row icon={CloudCheck} place={settings} title="AI connection" text={connection} />
				<Row
					icon={Cpu}
					place={settings}
					title="Shared model"
					text={
						model && shared !== "off"
							? model + (shared === "on" ? ", on for your plugins" : ", " + lower(aiText[shared]))
							: aiText[shared]
					}
				/>
				{hasRuns(access) && (
					<>
						<Row
							icon={ClockCounterClockwise}
							place={{ view: "settings", page: "background" }}
							title="Background runs"
							text={backgroundText[runner]}
						/>
						<Row icon={HourglassMedium} place={{ view: "runs" }} title="Waiting for you" text={count} />
					</>
				)}
			</Rows>
		</section>
	);
}
const lower = (text) => text.slice(0, 1).toLowerCase() + text.slice(1);

export function Overview() {
	const { access, items, extras } = useStudio();
	const { ai, errors } = useStatus();
	const { tools, registered } = useToolEntries();
	const extensions = groupCatalog(registered.map(({ item }) => item)).length;
	const shortcuts = extras.shortcuts.length
		? extras.shortcuts
		: registered
				.slice(0, 3)
				.map(({ place, item, tag }) => ({ place, title: item.label, text: item.description, icon: PuzzlePiece, tag }));
	const total = tools.length + registered.length;
	const hidden = withoutPage(items);
	return (
		<div className="ms-platform sp-page">
			<PageHead title="Connect AI once. Build capabilities anywhere in EmDash.">
				<p>
					Your plugins can share one AI connection, one approved model and the abilities developers register here.
				</p>
			</PageHead>
			<NextStep state={aiState(ai, errors.ai)} />
			<section className="sp-section">
				<h3>Use it</h3>
				<Rows label="Use it">
					{shortcuts.map((item) => (
						<Row
							key={item.title}
							icon={item.icon}
							place={item.place}
							title={item.title}
							text={item.text}
							tag={item.tag}
						/>
					))}
					<Row
						icon={Wrench}
						place={{ view: "tools" }}
						title="All tools"
						text={
							total
								? plural(total, "tool") +
									(extras.tools.length
										? extensions
											? ", from Model Studio and " + plural(extensions, "extension")
											: ", all from Model Studio"
										: " from " + plural(extensions, "extension"))
								: hidden
									? plural(hidden, "ability", "abilities") + " registered, without a page in Tools"
									: "Nothing registered yet"
						}
					/>
					<Row
						icon={TreeStructure}
						place={{ view: "workflows" }}
						title="Workflows"
						text={
							access.workflows
								? "Run several tools in order, each passing its answer on."
								: access.sdk
									? "Nothing registered yet"
									: "Needs the SDK"
						}
					/>
				</Rows>
			</section>
			<section className="sp-section">
				<h3>Build with it</h3>
				<Rows label="Build with it">
					<Row
						icon={Code}
						place={{ view: "playground" }}
						title="Open the Playground"
						text="Try any ability with your own input. Works without AI."
					/>
					<Row
						icon={ListBullets}
						place={{ view: "playground", page: "abilities" }}
						title="Browse abilities"
						text={plural(items.length, "ability", "abilities") + " registered, with who provides each one and its contract."}
					/>
					<Row
						icon={BracketsCurly}
						place={{ view: "playground", page: "build" }}
						title="Build your own"
						text="Define an ability in TypeScript and use it in any plugin."
					/>
				</Rows>
			</section>
			{access.canManage && access.sdk && <Status />}
		</div>
	);
}
