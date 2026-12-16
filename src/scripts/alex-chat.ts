import type { TextConversation } from "@elevenlabs/client";
import { textHandoffs } from "./alex";
import { projectHref, type ProjectOrigin } from "../lib/enquiry-journey";

// Disabled unless a separately reviewed public text agent is supplied. No API key,
// audio capture, persistent session, HTML rendering or direct submit/booking tools.
export function installChat(section: HTMLElement, chat: HTMLElement, origin: () => ProjectOrigin, closeVoice: () => void) {
	const start = chat.querySelector<HTMLButtonElement>("[data-text-start]")!;
	const panel = chat.querySelector<HTMLElement>("#alex-chat")!;
	const status = chat.querySelector<HTMLElement>("[data-text-status]")!;
	const messages = chat.querySelector<HTMLElement>("[data-text-log]")!;
	const actions = chat.querySelector<HTMLElement>("[data-text-action]")!;
	const form = chat.querySelector<HTMLFormElement>("[data-text-form-entry]")!;
	const input = form.querySelector<HTMLTextAreaElement>("textarea")!;
	const submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;
	const written = chat.querySelector<HTMLAnchorElement>("[data-text-form]")!;
	const links = textHandoffs(actions, origin);
	const unavailable = "Text chat is unavailable. You can still use the written form.";
	let token: symbol | undefined;
	let conversation: TextConversation | undefined;
	let timeout = 0;

	function sync() {
		const voice = section.hasAttribute("data-alex-active");
		start.disabled = voice;
		const formLink = section.querySelector<HTMLAnchorElement>("#lfw-alex-notice a");
		const { service, context } = origin();
		written.href = formLink?.getAttribute("href") ?? projectHref(service, context);
	}
	const observer = new MutationObserver(sync);
	observer.observe(section, { attributes: true, attributeFilter: ["data-alex-active"] });
	const fallback = section.querySelector("#lfw-alex-notice a");
	if (fallback) observer.observe(fallback, { attributes: true, attributeFilter: ["href"] });
	sync();

	function add(who: string, message: string) {
		const row = document.createElement("p");
		const speaker = document.createElement("strong");
		speaker.textContent = who + " ";
		row.appendChild(speaker);
		row.appendChild(document.createTextNode(message));
		messages.appendChild(row);
		messages.scrollTop = messages.scrollHeight;
	}

	function close(message = "", returnFocus = false) {
		token = undefined;
		window.clearTimeout(timeout);
		const current = conversation;
		conversation = undefined;
		void current?.endSession().catch(() => {});
		links.close();
		input.value = "";
		input.disabled = submit.disabled = true;
		panel.hidden = true;
		start.hidden = false;
		section.removeAttribute("data-text-active");
		messages.replaceChildren();
		status.textContent = message;
		if (returnFocus) start.focus();
	}

	start.addEventListener("click", async () => {
		if (token || section.hasAttribute("data-alex-active")) return;
		const attempt = token = Symbol();
		closeVoice();
		start.hidden = true;
		panel.hidden = false;
		section.setAttribute("data-text-active", "");
		status.textContent = "Connecting to Alex…";
		const fail = () => { if (token === attempt) close(unavailable); };
		timeout = window.setTimeout(fail, 15000);
		try {
			const { TextConversation } = await import("@elevenlabs/client");
			if (token !== attempt) return;
			const session = await TextConversation.startSession({
				agentId: chat.dataset.textAgent!,
				connectionType: "websocket",
				textOnly: true,
				overrides: { conversation: { textOnly: true } },
				clientTools: links.begin(),
				onMessage({ role, message }) {
					if (token === attempt && role === "agent") add("Alex", message);
				},
				onDisconnect(reason) {
					if (token === attempt) close(reason.reason === "error" ? unavailable : "Chat ended.");
				},
				onError: fail,
			});
			if (token !== attempt) return void session.endSession().catch(() => {});
			window.clearTimeout(timeout);
			conversation = session;
			input.disabled = submit.disabled = false;
			status.textContent = "Connected to Alex. You can ask for an editable draft.";
			if (document.activeElement === document.body || document.activeElement === start) input.focus();
		} catch { fail(); }
	});

	form.addEventListener("submit", event => {
		event.preventDefault();
		const message = input.value.trim();
		if (!conversation || !message) return;
		try {
			conversation.sendUserMessage(message);
			add("You", message);
			input.value = "";
			input.focus();
		} catch { close(unavailable); }
	});
	chat.querySelector("[data-text-end]")?.addEventListener("click", () => close("Chat ended.", true));
	window.addEventListener("pagehide", () => close());
}
