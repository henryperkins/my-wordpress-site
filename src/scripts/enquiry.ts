// Enquiry forms post to /api/enquiry for the CMS inbox and email. Without JavaScript the browser
// submits normally and the endpoint redirects back with ?enquiry=sent. With it, the form validates
// inline, sends in the background and swaps in the thank-you message.
import type { projectIntroductions } from "../lib/enquiry-content";
import { projectTopic } from "../lib/enquiry-journey";
import { ENQUIRY_FAILURE, enquiryErrors } from "../lib/enquiry-data";

const OFFLINE = "We couldn't confirm that this was sent. Check your internet connection, then try again.";

/** Success copy supports {name} and {email}; mirrors fillTemplate in lib/text. */
const fill = (template: string, name: string, email: string) =>
	template.replace(/,?\s*\{name\}/g, name ? `, ${name}` : "").replace(/\{email\}/g, email || "you");

// Validation and confirmation change the layout. Settle the new target immediately so
// the next tap cannot miss a link or field still moving under a smooth scroll.
function focusAndReveal(target: HTMLElement) {
	const details = target.closest("details");
	if (details) details.open = true;
	target.focus({ preventScroll: true });
	target.scrollIntoView({ block: "center", behavior: "instant" });
}

for (const root of document.querySelectorAll<HTMLElement>("[data-enquiry]")) {
	const form = root.querySelector<HTMLFormElement>("form");
	const done = root.querySelector<HTMLElement>("[data-enquiry-done]");
	if (!form || !done) continue;
	const alertBox = root.querySelector<HTMLElement>("[data-enquiry-alert]");
	const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
	const submitLabel = submit?.querySelector<HTMLElement>(".lf-btn__label");
	const progress = form.querySelector<HTMLElement>("[data-enquiry-progress]");
	const idleLabel = submitLabel?.textContent ?? "";
	const enquiryToken = form.querySelector<HTMLInputElement>('input[name="enquiry_token"]');
	// Keep one idempotency key across retries; it does not authenticate a request.
	if (enquiryToken && !enquiryToken.value) enquiryToken.value = crypto.randomUUID();
	form.noValidate = true;

	// Only the real checkboxes contribute needs to either kind of POST.
	const details = form.querySelector("details");
	const selection = form.querySelector<HTMLElement>("[data-enquiry-selection]");
	const labels = selection?.querySelector<HTMLElement>("[data-enquiry-labels]");
	const context = selection?.querySelector<HTMLElement>("[data-enquiry-context]");
	const edit = selection?.querySelector<HTMLButtonElement>("[data-enquiry-edit]");
	const checkedNeeds = () => [...form.querySelectorAll<HTMLInputElement>('input[name="needs"]:checked')];
	const project: ReturnType<typeof projectIntroductions> | undefined = root.dataset.projectCopy && JSON.parse(root.dataset.projectCopy);
	const heading = root.querySelector<HTMLElement>(".lfw-contact__intro h2");
	const lead = root.querySelector<HTMLElement>(".lfw-contact__intro .lfw-lead");
	const syncSelection = () => {
		if (!selection || !labels || !context) return;
		const checked = checkedNeeds();
		if (project && heading && lead) {
			const topic = projectTopic(checked.map(input => input.dataset.serviceKey), root.dataset.projectHint);
			const [title, introduction] = project[topic];
			heading.textContent = title;
			lead.textContent = introduction;
		}
		selection.hidden = !checked.length;
		labels.textContent = checked.map((input) => input.dataset.topicLabel || input.value).join(", ");
		context.textContent = checked.some((input) => input.hasAttribute("data-enquiry-preset"))
			? context.dataset.enquiryContext ?? "" : "";
	};
	if (edit) {
		selection?.querySelector("[data-enquiry-initial]")?.remove();
		edit.hidden = false;
		edit.addEventListener("click", () => {
			const [first] = checkedNeeds();
			if (first) focusAndReveal(first);
		});
		syncSelection();
		window.addEventListener("pageshow", syncSelection);
	}

	const setError = (name: string, message: string): HTMLElement | null => {
		const inputs = form.querySelectorAll<HTMLElement>(`[name="${name}"]`);
		const error = root.querySelector<HTMLElement>(`[data-error-for="${name}"]`);
		for (const input of inputs) {
			if (message) input.setAttribute("aria-invalid", "true");
			else input.removeAttribute("aria-invalid");
		}
		if (message && details?.contains(inputs[0])) details.open = true;
		if (error) {
			error.hidden = !message;
			const text = error.querySelector<HTMLElement>("[data-error-text]");
			if (text) text.textContent = message;
		}
		return inputs[0] ?? null;
	};

	const applyErrors = (errors: Record<string, string>) => {
		let first: HTMLElement | null = null;
		for (const name of ["name", "email", "phone", "notes", "website", "timeline", "needs", "platform"]) {
			const input = setError(name, errors[name] ?? "");
			if (errors[name] && !first) first = input;
		}
		if (first) focusAndReveal(first);
	};

	const showAlert = (message: string, offerEmail = false) => {
		if (!alertBox) return;
		alertBox.hidden = !message;
		const text = alertBox.querySelector<HTMLElement>("[data-enquiry-alert-text]");
		// The email link, when the footer has an address, finishes the message's last sentence.
		const email = alertBox.querySelector<HTMLElement>("[data-enquiry-email]");
		if (email) email.hidden = !offerEmail;
		if (text) text.textContent = email && offerEmail ? message.replace(/\.$/, "") : message;
		if (message) focusAndReveal(alertBox);
	};

	const setBusy = (busy: boolean) => {
		if (busy) {
			// "Sending…" is shorter than the label it replaces. Hold the button's size so nothing moves until the send ends.
			if (submit) {
				const { width, height } = submit.getBoundingClientRect();
				submit.style.minWidth = `min(${width}px, 100%)`;
				submit.style.minHeight = `${height}px`;
			}
			submit?.setAttribute("aria-disabled", "true");
			submit?.setAttribute("aria-busy", "true");
		} else {
			submit?.removeAttribute("aria-disabled");
			submit?.removeAttribute("aria-busy");
			if (submit) submit.style.minWidth = submit.style.minHeight = "";
		}
		if (submitLabel) submitLabel.textContent = busy ? "Sending…" : idleLabel;
		if (progress) progress.textContent = busy ? progress.dataset.enquiryProgress ?? "" : "";
	};

	// The browser cuts text to fit maxlength without telling anyone.
	const notes = form.querySelector<HTMLTextAreaElement>('textarea[name="notes"]');
	const limit = form.querySelector<HTMLElement>("[data-enquiry-limit]");
	const limitHint = limit?.textContent ?? "";
	const syncLimit = () => {
		if (!notes || !limit) return;
		const message = notes.value.length < notes.maxLength ? limitHint : `You've reached the ${notes.maxLength.toLocaleString("en-US")}-character limit.`;
		// Writing the same words again would announce them again.
		if (limit.textContent !== message) limit.textContent = message;
	};
	// Runs after the browser puts back text from an earlier visit.
	window.addEventListener("pageshow", syncLimit);

	form.addEventListener("input", (event) => {
		const target = event.target as HTMLInputElement;
		if (target.name && target.getAttribute("aria-invalid") === "true") setError(target.name, "");
		if (target.name === "notes") syncLimit();
	});
	form.addEventListener("change", (event) => {
		if (event.target instanceof HTMLSelectElement) event.target.classList.toggle("is-placeholder", !event.target.value);
		if (event.target instanceof HTMLInputElement && event.target.name === "needs") syncSelection();
	});

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (submit?.getAttribute("aria-busy") === "true") return;
		showAlert("");
		const data = new FormData(form);
		const name = String(data.get("name") ?? "").trim();
		const email = String(data.get("email") ?? "").trim();
		const phone = String(data.get("phone") ?? "").trim();
		const errors = enquiryErrors({ name, email, phone });
		applyErrors(errors);
		if (Object.keys(errors).length) return;

		setBusy(true);
		try {
			const response = await fetch(form.action, { method: "POST", body: data, headers: { Accept: "application/json" } });
			const result = (await response.json().catch(() => ({}))) as { ok?: boolean; errors?: Record<string, string>; message?: string };
			if (response.ok && result.ok) {
				const first = name.split(/\s+/)[0] ?? "";
				for (const el of done.querySelectorAll<HTMLElement>("[data-template]")) el.textContent = fill(el.dataset.template ?? "", first, email);
				form.hidden = true;
				done.hidden = false;
				focusAndReveal(done);
				return;
			}
			if (result.errors && Object.keys(result.errors).length) {
				applyErrors(result.errors);
				return;
			}
			showAlert(result.message || ENQUIRY_FAILURE, true);
		} catch {
			showAlert(OFFLINE, true);
		} finally {
			setBusy(false);
		}
	});

	const again = done.querySelector<HTMLAnchorElement>("[data-enquiry-again]");
	again?.addEventListener("click", (event) => {
		event.preventDefault();
		form.reset();
		form.querySelector("[data-alex-review]")?.remove();
		if (details) details.open = false;
		for (const el of done.querySelectorAll<HTMLElement>("[data-template]")) el.textContent = fill(el.dataset.template ?? "", "", "");
		// A recovered server draft is also the browser's reset default. Start a
		// fresh request explicitly so those previous details cannot return here.
		for (const name of ["name", "email", "phone", "website", "notes"]) {
			const field = form.elements.namedItem(name);
			if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.value = field.defaultValue = "";
		}
		for (const choice of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"], input[type="radio"]')) {
			choice.checked = choice.defaultChecked = choice.hasAttribute("data-enquiry-preset");
		}
		syncSelection();
		for (const select of form.querySelectorAll("select")) {
			for (const option of select.options) option.defaultSelected = option.value === "";
			select.value = "";
		}
		applyErrors({});
		showAlert("");
		syncLimit();
		if (enquiryToken) enquiryToken.value = crypto.randomUUID();
		for (const select of form.querySelectorAll("select")) select.classList.toggle("is-placeholder", !select.value);
		done.hidden = true;
		form.hidden = false;
		if (new URLSearchParams(location.search).has("enquiry")) history.replaceState(null, "", again.href);
		const first = form.querySelector<HTMLInputElement>('input:not([type="hidden"]):not([tabindex="-1"])');
		if (first) focusAndReveal(first);
	});
}
