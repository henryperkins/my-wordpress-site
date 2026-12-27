import * as React from "react";
import { providerCode, setupCode } from "./plugin-code.mjs";
import { useStudio } from "./studio-state.jsx";
import { CopyText, Failure, Fold, PageHead, To, Waiting } from "./studio-ui.jsx";

export function CodeFile({ file, code }) {
	return (
		<div className="sp-code-block">
			<div className="sp-between">
				<code>{file}</code>
				<CopyText value={code} label={"Copy " + file} />
			</div>
			<pre tabIndex={0}>{code}</pre>
		</div>
	);
}

function Step({ title, file, code, children }) {
	return (
		<li>
			<h3>{title}</h3>
			{children}
			{code && <CodeFile file={file} code={code} />}
		</li>
	);
}

// Read the site's registrations again, without disturbing anything typed elsewhere in Model Studio.
function CheckAgain({ registered, reload }) {
	const [state, setState] = React.useState({});
	async function check() {
		setState({ busy: true });
		try {
			await reload();
			setState({ checked: true });
		} catch (error) {
			setState({ error });
		}
	}
	return (
		<>
			<p role="status">
				{state.checked && "Checked. "}
				{registered ? registered + " registered now." : "Nothing is registered yet."}
			</p>
			{state.busy ? (
				<Waiting label="Checking" />
			) : (
				<div>
					<button type="button" onClick={check}>
						Check again
					</button>
				</div>
			)}
			<Failure error={state.error} />
		</>
	);
}

// Where the provider goes. An administrator tests and approves a model afterwards, in Settings.
export function ProviderSetup({ kind, only }) {
	const files = [
		["binding", "On Cloudflare Workers, add an AI binding to the Worker and deploy it."],
		["rest", "On any other host, set these two secrets on the server. The token needs Workers AI access."],
	].filter(([route]) => !only || only === route);
	return (
		<>
			{files.map(([route, text]) => (
				<React.Fragment key={route}>
					<p>{text}</p>
					{route === "binding" && <pre tabIndex={0}>{'"ai": { "binding": "AI" }'}</pre>}
					<CodeFile file="src/studio/ai.ts" code={providerCode[route]} />
				</React.Fragment>
			))}
			<p>
				Then import it in <code>src/studio/runtime.ts</code> and add it beside your extensions:{" "}
				<code>{providerCode.use(kind)}</code>
			</p>
			{kind !== "full" && (
				<p>
					Another provider needs an adapter in the site’s code. <code>examples/independent-provider.mjs</code>, in the
					package, is a small one to start from.
				</p>
			)}
		</>
	);
}

// The tests compile and run every file shown here, for both kinds of install.
export function BuildGuide({ back }) {
	const { extras, access, reload, items } = useStudio();
	const code = setupCode(extras.kind);
	const full = extras.kind === "full";
	const registered = items.filter((item) => item.extension).length;
	return (
		<div className="ms-platform sp-page sp-guide">
			<PageHead back={back} title="Build your own">
				<p>
					Write an ability once in TypeScript. It gets a page in Tools, a test bench here, the site’s shared AI, and
					any other plugin can use it. You don’t need AI connected to start.
				</p>
			</PageHead>
			<ol className="sp-steps">
				<Step title="Define an ability" file="src/studio/events.ts" code={code.ability}>
					<p>Say what goes in, what comes out and what it does. The example lets people see an answer first.</p>
				</Step>
				<Step title="Register it" file="src/studio/runtime.ts" code={code.register}>
					<p>
						{full && !access.sdk
							? "This also adds the SDK to Model Studio, which this site doesn’t have yet."
							: "If this file is already there, add your extension to its list and keep everything else."}
					</p>
				</Step>
				<Step title="Point the site at that file" file="astro.config.mjs" code={code.config}>
					<p>
						Add these lines, then put <code>studio</code> in your <code>plugins</code> list where{" "}
						<code>{full ? "modelStudio()" : "studioPlatform()"}</code> is now. Keep your other plugins and options. Skip
						this if Model Studio already has an entrypoint in this file.
					</p>
				</Step>
				<Step title="Restart the site, then check here">
					<p>
						Your ability appears under your extension’s name, in Tools and in the Playground. If the admin doesn’t
						open, look in the site’s terminal. It names what to change.
					</p>
					<CheckAgain registered={registered} reload={reload} />
				</Step>
				<Step title="Add one that uses AI" file="src/studio/events.ts" code={code.withAI}>
					<p>
						It uses the model an administrator has approved for this site, so there’s no provider code or key to
						write. Its saved example works before AI is connected.
					</p>
					<Fold title="This site has no AI provider yet">
						<ProviderSetup kind={extras.kind} />
					</Fold>
				</Step>
				<Step title="Run them in order as a workflow" file="src/studio/workflow.ts" code={code.workflow}>
					<p>
						Each step gets the answers before it. The words you add here are what people read before they run it. For a
						step that only runs sometimes, use <code>.when()</code> with an <code>if</code> function.{" "}
						<code>WORKFLOWS.md</code> has an example.
					</p>
					<p>
						Test runs work on any host. Real runs that use AI need background runs, which use Cloudflare Workflows.
					</p>
				</Step>
				<Step title="Register the workflow" file="src/studio/runtime.ts" code={code.registerAll}>
					<p>Keep anything else your file has, such as its AI provider.</p>
				</Step>
				<Step title="Use it in another plugin">
					<p>
						Open any ability or workflow in the <To place={{ view: "playground" }}>Playground</To> and copy{" "}
						<strong>Use it in your plugin</strong>.
					</p>
				</Step>
			</ol>
			<p>
				The package includes two longer guides: <code>PLATFORM.md</code> for abilities and AI providers, and{" "}
				<code>WORKFLOWS.md</code> for workflows and background runs.
			</p>
		</div>
	);
}
