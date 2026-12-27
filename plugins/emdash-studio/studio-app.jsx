import * as React from "react";
import { holdFor, studioRequest } from "./studio-request.mjs";
import { placeSearch, readPlace, views } from "./studio-location.mjs";
import { StatusProvider, StudioProvider, VisitProvider } from "./studio-state.jsx";
import { Confirm, Failure, Hidden, To, titleCase, useKeptFocus, Waiting } from "./studio-ui.jsx";
import { Overview } from "./overview.jsx";
import { Playground } from "./playground.jsx";
import { StudioSettings } from "./studio-settings.jsx";
import { Tools } from "./tools.jsx";
import { Runs } from "./workflow-runs.jsx";
import { Workflows } from "./workflows-page.jsx";
import "./platform-admin.css";

export async function readAccess(signal) {
	const access = await studioRequest("playground", undefined, signal);
	return { ...access, sdk: true };
}

// What an install without extras has. The full install adds its own tools to the same screens.
export const platform = {
	kind: "platform",
	tools: [],
	shortcuts: [],
	async load(signal) {
		const [access, items] = await Promise.all([
			readAccess(signal),
			studioRequest("abilities", undefined, signal),
		]);
		return { access, items };
	},
	check: readAccess,
};

// These refuse only an account that has lost its access. Any other refusal can be about one request,
// because an ability may turn down what it was given.
const accessRoutes = ["playground", "site-intelligence", "ai/status"];

const screens = {
	overview: Overview,
	tools: Tools,
	workflows: Workflows,
	playground: Playground,
	runs: Runs,
	settings: StudioSettings,
};

// Which run a history entry had open. It's a random label, never the run's own ID, and means nothing
// once the page reloads.
const openedKey = "modelStudioRun";
const entry = ({ opened }) => ({ ...window.history.state, [openedKey]: opened });

function Shell({ extras, data, reload }) {
	const [place, setPlace] = React.useState(() => readPlace(window.location.search));
	const [leaving, setLeaving] = React.useState(null);
	const arrived = React.useRef(false);
	const guard = React.useRef(null);
	const current = React.useRef(place);
	const path = React.useRef(window.location.pathname);

	const { go, href } = React.useMemo(() => {
		const href = (next) => window.location.pathname + placeSearch(window.location.search, next);
		return {
			href,
			go(next, { focus = true, force = false } = {}) {
				if (guard.current && !force) return setLeaving({ next, focus, question: guard.current });
				guard.current = null;
				arrived.current = focus;
				const search = placeSearch(window.location.search, next);
				current.current = { ...readPlace(search), opened: next.opened };
				window.history.pushState(entry(next), "", window.location.pathname + search);
				setPlace(current.current);
			},
		};
	}, []);
	React.useEffect(() => {
		// Back, Forward and EmDash's own menu change the address without asking Model Studio.
		function look() {
			// EmDash owns every other address, including the way out of here.
			if (window.location.pathname !== path.current) return;
			const next = { ...readPlace(window.location.search), opened: window.history.state?.[openedKey] };
			if (href(next) === href(current.current) && next.opened === current.current.opened) return;
			if (guard.current) {
				window.history.pushState(entry(current.current), "", href(current.current));
				setLeaving({ next, focus: true, question: guard.current });
				return;
			}
			arrived.current = true;
			current.current = next;
			setPlace(next);
		}
		// A browser that doesn't report every change of address gets checked after each click instead.
		const { navigation } = window;
		const [target, event, listen] = navigation
			? [navigation, "currententrychange", look]
			: [document, "click", () => setTimeout(look)];
		target.addEventListener(event, listen);
		window.addEventListener("popstate", look);
		return () => {
			target.removeEventListener(event, listen);
			window.removeEventListener("popstate", look);
		};
	}, [href]);

	const value = React.useMemo(
		() => ({ ...data, extras, place, go, href, guard, arrived, reload }),
		[data, extras, place, go, href, reload],
	);
	const Screen = screens[place.view];
	const Extras = extras.Provider ?? React.Fragment;
	return (
		<StudioProvider value={value}>
			<VisitProvider>
				<StatusProvider>
					<Extras>
						<header className="ms-platform sp-top">
							<h1>Model Studio</h1>
							<nav aria-label="Model Studio">
								{views.map((view) => (
									<Tab key={view} view={view} current={place.view === view} />
								))}
							</nav>
						</header>
						<Screen key={place.view} />
					</Extras>
				</StatusProvider>
			</VisitProvider>
			{leaving && (
				<div className="ms-platform">
					<Confirm
						title={leaving.question.title}
						label={leaving.question.label}
						cancel={leaving.question.cancel}
						onCancel={() => setLeaving(null)}
						onConfirm={() => {
							setLeaving(null);
							go(leaving.next, { focus: leaving.focus, force: true });
						}}
					>
						{leaving.question.text}
					</Confirm>
				</div>
			)}
		</StudioProvider>
	);
}

function Tab({ view, current }) {
	return (
		<To place={{ view }} aria-current={current ? "page" : undefined}>
			{titleCase(view)}
		</To>
	);
}

// Nothing shows until the server says who this is. A different person starts from nothing.
export function StudioApp({ extras = platform }) {
	const [data, setData] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [paused, setPaused] = React.useState(null);
	const [generation, restart] = React.useReducer((n) => n + 1, 0);
	const verify = React.useRef(() => {});
	const update = React.useRef(async () => {});
	const reload = React.useCallback(() => update.current(), []);
	const root = useKeptFocus();
	React.useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		let ready = false,
			check = 0,
			identity;
		holdFor(null);
		setData(null);
		setError(null);
		setPaused(null);
		extras
			.load(signal)
			.then((next) => {
				if (signal.aborted) return;
				ready = true;
				identity = next.access.identity;
				setData(next);
			})
			.catch((e) => {
				if (!signal.aborted) setError(e);
			});
		verify.current = () => {
			if (signal.aborted || !ready) return;
			const id = ++check;
			holdFor(
				extras.check(signal).then(
					(access) => {
						if (signal.aborted) return false;
						// A newer check has taken over, and holds everything until it's done.
						if (id !== check) return true;
						setPaused(null);
						if (access.identity === identity) return true;
						// Replacing the keyed subtree destroys every review, draft and run in this visit.
						setData(null);
						restart();
						return false;
					},
					(e) => {
						if (signal.aborted) return false;
						if (id !== check) return true;
						// Hide the work without discarding it. This may only be a dropped connection.
						setPaused(e);
						return false;
					},
				),
			);
		};
		// Read what's registered again and leave everything else as it is. The same account keeps its key,
		// so nothing typed is lost.
		update.current = async () => {
			const next = await extras.load(signal);
			if (signal.aborted) return;
			identity = next.access.identity;
			setData(next);
		};
		const onFocus = () => verify.current();
		function onAccessLost({ detail }) {
			if (ready && detail?.status === 403 && !accessRoutes.includes(detail.path)) return verify.current();
			controller.abort();
			setData(null);
			setPaused(null);
			setError(
				new Error(
					ready
						? "Access changed. Sign in again or ask an administrator to check access."
						: "Model Studio is for editors and administrators. Sign in with one of those accounts, or ask an administrator for access.",
				),
			);
		}
		// A page in the browser's back/forward cache can outlive its session.
		function onPageHide() {
			controller.abort();
			setData(null);
			setError(null);
			setPaused(null);
		}
		function onPageShow(event) {
			if (event.persisted) restart();
		}
		window.addEventListener("pagehide", onPageHide);
		window.addEventListener("pageshow", onPageShow);
		window.addEventListener("model-studio:access-lost", onAccessLost);
		window.addEventListener("focus", onFocus);
		return () => {
			controller.abort();
			holdFor(null);
			window.removeEventListener("pagehide", onPageHide);
			window.removeEventListener("pageshow", onPageShow);
			window.removeEventListener("model-studio:access-lost", onAccessLost);
			window.removeEventListener("focus", onFocus);
		};
	}, [extras, generation]);
	return (
		<div className="sp-shell" ref={root}>
			{(error || paused || !data) && (
				<div className="ms-platform sp-stack">
					{!data && <h1>Model Studio</h1>}
					{error || paused ? (
						<>
							<Failure error={error ?? paused}>
								{paused && " Your work is hidden until your access is checked. It’s still here."}
							</Failure>
							<div>
								<button type="button" onClick={() => (paused ? verify.current() : restart())}>
									Try again
								</button>
							</div>
						</>
					) : (
						<Waiting label="Opening Model Studio" />
					)}
				</div>
			)}
			{data && (
				<div hidden={!!paused}>
					<Hidden.Provider value={!!paused}>
						<Shell key={data.access.identity} extras={extras} data={data} reload={reload} />
					</Hidden.Provider>
				</div>
			)}
		</div>
	);
}
